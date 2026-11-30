// The change log (list_changes) when a domain tool fails: an attempt that sent a write to HERO is on record
// as failed, a refusal before any write leaves no entry. Runs through the whole Worker like worker.test.ts
// (sign-in, MCP call, KV); the helpers up to tool() are the ones of worker.test.ts.
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashCode } from "../src/index";
import { type FakeState, fakeHero, newState } from "./fake-hero";

const ORIGIN = "https://hero-mcp.test";
const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const CODE = "anna-secret-code";
const kv = (env as any).OAUTH_KV as KVNamespace;
let hero: FakeState;

beforeEach(async () => {
  hero = newState();
  vi.spyOn(globalThis, "fetch").mockImplementation(fakeHero(hero));
  await kv.put(`user:${await hashCode(CODE)}`, "Anna Muster");
});
afterEach(() => vi.restoreAllMocks());

const call = (path: string, init?: RequestInit) => (exports as any).default.fetch(new Request(`${ORIGIN}${path}`, init));

async function register(redirect = CALLBACK) {
  return call("/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": crypto.randomUUID() },
    body: JSON.stringify({ redirect_uris: [redirect], token_endpoint_auth_method: "none", client_name: "Claude" }),
  });
}

async function pkce() {
  const verifier = "v".repeat(64);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return { verifier, challenge };
}

/** Open the login page like a browser would: returns the form handle and cookie. */
async function openLogin() {
  const { client_id } = (await (await register()).json()) as { client_id: string };
  const { verifier, challenge } = await pkce();
  const qs = new URLSearchParams({
    response_type: "code",
    client_id,
    redirect_uri: CALLBACK,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: "xyz",
    resource: `${ORIGIN}/mcp`,
  });
  const page = await call(`/authorize?${qs}`, { headers: { "CF-Connecting-IP": crypto.randomUUID() } });
  expect(page.status).toBe(200);
  const html = await page.text();
  const handle = /name="handle" value="([^"]+)"/.exec(html)![1];
  const cookie = page.headers.getSetCookie().map((c: string) => c.split(";")[0]).join("; ");
  return { client_id, verifier, handle, cookie, html, headers: page.headers };
}

function submit(login: { handle: string; cookie: string }, code: string, ip = crypto.randomUUID()) {
  return call("/authorize", {
    method: "POST",
    headers: { Cookie: login.cookie, "Content-Type": "application/x-www-form-urlencoded", "CF-Connecting-IP": ip },
    body: new URLSearchParams({ handle: login.handle, code }),
    redirect: "manual",
  });
}

async function signIn(code = CODE) {
  const login = await openLogin();
  const res = await submit(login, code);
  expect(res.status).toBe(302);
  const loc = new URL(res.headers.get("Location")!);
  expect(loc.origin + loc.pathname).toBe(CALLBACK);
  expect(loc.searchParams.get("state")).toBe("xyz");
  const token = await call("/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: loc.searchParams.get("code")!,
      redirect_uri: CALLBACK,
      client_id: login.client_id,
      code_verifier: login.verifier,
      resource: `${ORIGIN}/mcp`,
    }),
  });
  expect(token.status).toBe(200);
  return { ...((await token.json()) as { access_token: string; refresh_token: string }), client_id: login.client_id };
}

async function mcp(token: string | null, method: string, params: object = {}) {
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await call("/mcp", { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  if (res.status !== 200) return { status: res.status, body: null as any };
  const text = await res.text();
  const json = text.startsWith("{") ? JSON.parse(text) : JSON.parse(/^data: (.*)$/m.exec(text)![1]);
  return { status: 200, body: json };
}

async function tool(token: string, name: string, args: object) {
  const { body } = await mcp(token, "tools/call", { name, arguments: args });
  const text = body.result.content[0].text as string;
  return { isError: !!body.result.isError, text, data: body.result.isError ? null : JSON.parse(text) };
}

const asRole = async (role: string) => kv.put(`user:${await hashCode(CODE)}`, "Anna Muster", { metadata: { name: "Anna Muster", role } });
/** Signs in as a colleague with the write role, runs `work`, and returns what an admin then reads in the log about these tools. */
async function logAfter(names: string[], work: (token: string) => Promise<void>) {
  await asRole("write");
  await work((await signIn()).access_token);
  await asRole("admin");
  const log = (await tool((await signIn()).access_token, "list_changes", {})).data.aenderungen as Record<string, string>[];
  return log.filter((x) => names.includes(x.tool));
}
const mutationsSent = () => hero.calls.filter((c) => /^\s*mutation\b/.test(c.query));
/** What the company's settings are read from (the fake's schema has no such query). */
const DISCOVERY = {
  company: { id: 1, name: "Muster Bau", measures: [{ id: 1, name: "Projekt", short: "PRJ" }], partners: [{ id: 10, user_id: 100, full_name: "Chef Inhaber" }, { id: 11, user_id: 101, full_name: "Max Meister" }] },
  user: { id: 100, email: "chef@example.com", partner: { id: 10, full_name: "Chef Inhaber" } },
  project_types: [{ id: 1, name: "Standard", is_default: true, is_active: true, project_status_steps: [{ id: 80, name: "Angebot", status_code: 100, sort_order: 1, is_active: true, is_archiving: false }] }],
  document_types: [{ id: 2, name: "Rechnung", base_type: "invoice", is_active: true }],
  all_document_types: [{ id: 2, base_type: "invoice" }],
  calendar_event_categories: [{ id: 1, name: "Baustelle" }],
  resources: [],
};
/** HERO as the domain tools need it here: the settings, and `answer` for everything else (undefined = the fake's own answer). */
const heroAnswers = (answer: (query: string) => Response | undefined) => {
  hero.respond = ({ query }) => (query.includes("all_document_types") ? Response.json({ data: DISCOVERY }) : answer(query));
};

describe("the change log when a domain tool fails", () => {
  // The tests of this file share one KV: each starts with an empty log.
  beforeEach(async () => {
    for (const k of (await kv.list({ prefix: "log:" })).keys) await kv.delete(k.name);
  });

  it("a write that was sent and got no answer is logged as failed, with the person and the project", async () => {
    heroAnswers((q) => (q.includes("add_logbook_entry") ? new Response("bad gateway", { status: 502 }) : undefined));
    const log = await logAfter(["add_logbook_note"], async (token) => {
      const r = await tool(token, "add_logbook_note", { project_match_id: 3, text: "Kunde will Eiche statt Buche" });
      expect(r.isError).toBe(true);
      expect(r.text).toContain("unclear whether the change was made");
    });
    expect(mutationsSent()).toHaveLength(1);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ user: "Anna Muster", role: "write", tool: "add_logbook_note", what: "project_match_id 3", ergebnis: "mit Fehler beendet; evtl. teilweise ausgeführt" });
    expect(JSON.stringify(log)).not.toContain("Eiche"); // numbers, never content
  });

  it("a refusal, or a read that fails, before any write leaves no entry", async () => {
    heroAnswers((q) => (/\btasks\(/.test(q) ? Response.json({ errors: [{ message: "Internal server error" }] }) : undefined));
    const log = await logAfter(["log_time", "add_task"], async (token) => {
      const refused = await tool(token, "log_time", { project_match_id: 3, start: "2026-12-01", hours: 8 });
      expect(refused.isError).toBe(true);
      expect(refused.text).toContain("start braucht eine Uhrzeit");
      const unread = await tool(token, "add_task", { project_match_id: 3, title: "Material bestellen", due: "2026-12-05" });
      expect(unread.isError).toBe(true);
      expect(unread.text).toContain("HERO: Internal server error");
    });
    expect(mutationsSent()).toHaveLength(0);
    expect(log).toEqual([]);
  });

  it("the same write when it works is logged without the failure mark", async () => {
    heroAnswers((q) => (q.includes("add_logbook_entry") ? Response.json({ data: { add_logbook_entry: { id: 55, created: "2026-11-30", custom_title: "Kommentar", custom_text: "x" } } }) : undefined));
    const log = await logAfter(["add_logbook_note"], async (token) => {
      expect((await tool(token, "add_logbook_note", { project_match_id: 3, text: "Kunde will Eiche statt Buche" })).isError).toBe(false);
    });
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ user: "Anna Muster", tool: "add_logbook_note", what: "id 55, project_match_id 3" });
    expect(log[0]).not.toHaveProperty("ergebnis");
  });
});
