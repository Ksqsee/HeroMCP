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

async function signIn() {
  const login = await openLogin();
  const res = await submit(login, CODE);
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

const lastQuery = () => hero.calls.filter((c) => !c.query.includes("__schema")).at(-1)!;

describe("sign-in", () => {
  it("full OAuth flow gives a token that works, and nothing works without one", async () => {
    const { access_token } = await signIn();
    expect((await mcp(null, "tools/list")).status).toBe(401);
    const list = await mcp(access_token, "tools/list");
    const tools = list.body.result.tools;
    expect(tools.map((t: any) => t.name).sort()).toEqual([
      "describe_schema",
      "get_contact",
      "get_project",
      "graphql_query",
      "list_calendar_events",
      "list_contacts",
      "list_documents",
      "list_products",
      "list_projects",
      "list_services",
      "status",
    ]);
    expect(tools.every((t: any) => t.annotations?.readOnlyHint === true)).toBe(true);
  });

  it("wrong access code shows the form again and the same form still works afterwards", async () => {
    const login = await openLogin();
    const bad = await submit(login, "falsch");
    expect(bad.status).toBe(401);
    expect(await bad.text()).toContain("Zugangscode ungültig");
    expect((await submit(login, CODE)).status).toBe(302);
  });

  it("refuses to register apps that are not Claude", async () => {
    expect((await register("https://evil.example/cb")).status).toBe(400);
    expect((await register("https://claude.ai.evil.example/api/mcp/auth_callback")).status).toBe(400);
  });

  it("login page cannot be framed", async () => {
    const login = await openLogin();
    const frame = `${login.headers.get("X-Frame-Options")} ${login.headers.get("Content-Security-Policy")}`;
    expect(frame).toMatch(/DENY|frame-ancestors 'none'/);
  });

  it("form handle without the browser cookie is rejected (no CSRF)", async () => {
    const login = await openLogin();
    expect((await submit({ ...login, cookie: "" }, CODE)).status).toBe(400);
  });

  it("removing a person ends their access and their refreshes", async () => {
    const { access_token, refresh_token, client_id } = await signIn();
    expect((await mcp(access_token, "tools/list")).status).toBe(200);
    await kv.delete(`user:${await hashCode(CODE)}`);
    expect((await mcp(access_token, "tools/list")).status).toBe(401);
    const refresh = await call("/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token, client_id }),
    });
    expect(refresh.status).not.toBe(200);
  });

  it("rate-limits code guessing per IP", { timeout: 30_000 }, async () => {
    const login = await openLogin();
    // In parallel, so the attempts cannot straddle the limiter's one-minute window.
    const statuses = await Promise.all(Array.from({ length: 12 }, async () => (await submit(login, "falsch", "9.9.9.9")).status));
    expect(statuses).toContain(429);
  });
});

describe("abuse", () => {
  it("anonymous client registration is rate-limited per IP", async () => {
    const statuses = [];
    for (let i = 0; i < 25; i++)
      statuses.push(
        (
          await call("/register", {
            method: "POST",
            headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.9" },
            body: JSON.stringify({ redirect_uris: [CALLBACK], token_endpoint_auth_method: "none" }),
          })
        ).status,
      );
    expect(statuses).toContain(429);
  });

  it("the API key is never sent along a redirect, and HERO error bodies stay out of the logs", async () => {
    const { access_token } = await signIn();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    hero.respond = () => new Response("Kunde Müller, Rechnung R-1 fehlgeschlagen", { status: 500 });
    const r = await tool(access_token, "graphql_query", { query: "{ contacts { id } }" });
    expect(r.isError).toBe(true);
    expect(hero.calls.every((c) => c.redirect === "manual")).toBe(true);
    expect(JSON.stringify(logged.mock.calls)).not.toContain("Müller");
  });
});

describe("tools", () => {
  it("status uses the API key and reports the person", async () => {
    const { access_token } = await signIn();
    const { data } = await tool(access_token, "status", {});
    expect(data).toEqual({ connected: true, company: "Muster Bau GmbH", user: "Anna Muster", role: "read", can: "read only" });
    expect(hero.calls.every((c) => c.auth === "Bearer hero-key")).toBe(true);
  });

  it("list_projects pages on the server, searches via variables, and includes nested data", async () => {
    const { access_token } = await signIn();
    const { data } = await tool(access_token, "list_projects", { search: 'x") { id } }', limit: 2, offset: 1 });
    const q = lastQuery();
    expect(q.variables).toEqual({ search: 'x") { id } }', first: 3, offset: 1 });
    expect(q.query).not.toContain("x\")");
    expect(q.query).not.toContain("secret");
    expect(data.items.map((p: any) => p.project_nr)).toEqual(["P-2", "P-3"]);
    expect(data).toMatchObject({ returned: 2, offset: 1, has_more: false });
    expect(data.items[0]).toMatchObject({
      id: 2,
      customer: { last_name: "Muster" },
      address: { city: "Köln" },
      current_project_match_status: { status_code: 100, name: "Angebot" },
    });
  });

  it("pages say whether more exist and where to continue", async () => {
    const { access_token } = await signIn();
    const { data } = await tool(access_token, "list_projects", { limit: 2 });
    expect(data).toMatchObject({ returned: 2, has_more: true, next_offset: 2 });
    const next = await tool(access_token, "list_projects", { limit: 2, offset: data.next_offset });
    expect(next.data.items.map((p: any) => p.id)).toEqual([3]);
    expect(next.data.has_more).toBe(false);
  });

  it("answers drop empty fields, public file links and HTML", async () => {
    const { access_token } = await signIn();
    const c = await tool(access_token, "get_contact", { id: 7 });
    expect(Object.keys(c.data)[0]).toBe("id");
    expect(c.data).not.toHaveProperty("company_name");
    expect(c.data).not.toHaveProperty("phone_home");
    const d = await tool(access_token, "list_documents", { project_id: 3 });
    expect(lastQuery().variables).toMatchObject({ project_match_ids: [3] });
    expect(d.data.items[0].file_upload).toEqual({ url: "https://files.test/r1.pdf", filename: "r1.pdf" });
    const s = await tool(access_token, "list_services", { limit: 1 });
    expect(s.data.items[0].description).toMatch(/^Montage inkl\.\nx+$/);
  });

  it("an answer that is too long loses whole items and stays valid JSON", async () => {
    const { access_token } = await signIn();
    const { text, data } = await tool(access_token, "list_services", { limit: 200 });
    expect(text.length).toBeLessThanOrEqual(60_000);
    expect(data.returned).toBeLessThan(200);
    expect(data).toMatchObject({ has_more: true, next_offset: data.returned });
    expect(data.note).toContain("next_offset");
  });

  it("products come with their name", async () => {
    const { access_token } = await signIn();
    const { data } = await tool(access_token, "list_products", { search: "Rohr" });
    expect(data.items[0]).toMatchObject({ nr: "303", base_data: { name: "Rohr" } });
  });

  it("a plain from-date becomes a full-day timestamp and a 12-month window", async () => {
    const { access_token } = await signIn();
    await tool(access_token, "list_calendar_events", { from: "2026-02-01" });
    expect(lastQuery().variables).toMatchObject({ start: "2026-02-01T00:00:00+02:00", end: "2027-02-01T23:59:59+01:00" });
    const bad = await tool(access_token, "list_calendar_events", { from: "morgen" });
    expect(bad.isError).toBe(true);
  });

  it("get_project brings documents with file links and logbook entries", async () => {
    const { access_token } = await signIn();
    const { data } = await tool(access_token, "get_project", { id: "2" });
    expect(lastQuery().variables).toEqual({ ids: [2] });
    expect(data.project_nr).toBe("P-2");
    expect(data.customer_documents[0]).toMatchObject({ nr: "R-1", file_upload: { url: "https://files.test/r1.pdf" } });
    expect(data.histories[0].custom_title).toBe("Anruf");
  });

  it("lists with a page size but no offset argument fetch only what the page needs", async () => {
    const { access_token } = await signIn();
    const { data } = await tool(access_token, "list_calendar_events", { limit: 2, offset: 1, arguments: { start: "2026-02-01" } });
    expect(data.items.map((e: any) => e.id)).toEqual([2, 3]);
    expect(data).toMatchObject({ has_more: true, next_offset: 3 });
    expect(lastQuery().variables).toEqual({ start: "2026-02-01", first: 4 });
  });

  it("unknown arguments and missing search fail with a helpful message", async () => {
    const { access_token } = await signIn();
    const bad = await tool(access_token, "list_documents", { arguments: { drop_table: 1 } });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain("Available: ids: [Int], project_match_ids: [Int]");
    const noSearch = await tool(access_token, "list_documents", { search: "R-1" });
    expect(noSearch.isError).toBe(true);
    expect(noSearch.text).toContain("no free-text search");
  });

  it("numbers sent as strings are coerced to the schema's types", async () => {
    const { access_token } = await signIn();
    await tool(access_token, "list_documents", { arguments: '{"project_match_ids": "3"}', limit: "5" });
    expect(lastQuery().variables).toMatchObject({ project_match_ids: [3], first: 6 });
  });

  it("describe_schema shows queries but never mutations", async () => {
    const { access_token } = await signIn();
    const { data } = await tool(access_token, "describe_schema", {});
    const names = data.queries.map((q: any) => q.name);
    expect(names).toContain("project_matches");
    expect(names).not.toContain("delete_contact");
    const t = await tool(access_token, "describe_schema", { type: "Status" });
    expect(t.data.fields.map((f: any) => f.name)).toEqual(["status_code", "name"]);
  });

  it("graphql_query reads but cannot change or delete anything", async () => {
    const { access_token } = await signIn();
    const read = await tool(access_token, "graphql_query", { query: "query($id: [Int]) { contacts(ids: $id) { last_name } }", variables: { id: [7] } });
    expect(read.data).toEqual({ contacts: [{ last_name: "Muster" }] });
    const before = hero.calls.length;
    for (const query of [
      "mutation { delete_contact(id: 7) }",
      'mutation M { create_contact(first_name: "x") { id } }',
      "query { contacts { id } } mutation { delete_contact(id: 7) }",
      "subscription { contacts { id } }",
      "{ contacts { id } ",
    ]) {
      const r = await tool(access_token, "graphql_query", { query });
      expect(r.isError).toBe(true);
    }
    expect(hero.calls.length).toBe(before);
    expect(hero.mutated).toBe(false);
  });

  it("ids cannot smuggle GraphQL into the query", async () => {
    const { access_token } = await signIn();
    const r = await tool(access_token, "get_contact", { id: "7) { id } } mutation { delete_contact(id: 7" });
    expect(r.isError).toBe(true);
    expect(hero.mutated).toBe(false);
  });
});

describe("writes", () => {
  const asRole = async (role: string) => kv.put(`user:${await hashCode(CODE)}`, "Anna Muster", { metadata: { name: "Anna Muster", role } });
  const toolNames = async (token: string) => (await mcp(token, "tools/list")).body.result.tools.map((t: any) => t.name);

  it("people without a role only read; roles add write tools, and a changed role applies at once", async () => {
    const { access_token } = await signIn();
    expect(await toolNames(access_token)).not.toContain("hero_write");
    await asRole("write");
    expect(await toolNames(access_token)).toEqual(expect.arrayContaining(["hero_write", "add_logbook_entry"]));
    expect(await toolNames(access_token)).not.toContain("hero_delete");
    await asRole("admin");
    const tools = (await mcp(access_token, "tools/list")).body.result.tools;
    expect(tools.find((t: any) => t.name === "hero_delete").annotations.destructiveHint).toBe(true);
    expect(tools.find((t: any) => t.name === "hero_write").annotations.readOnlyHint).toBe(false);
  });

  it("write creates and changes, with nested input checked and coerced", async () => {
    await asRole("write");
    const { access_token } = await signIn();
    const r = await tool(access_token, "hero_write", { write: "create_contact", arguments: { contact: { last_name: "Neu", address: { city: "Hamburg" } } } });
    expect(r.data).toMatchObject({ done: true, result: { id: 99, last_name: "Neu" } });
    expect(lastQuery().query).toMatch(/^mutation\(\$contact: ContactInput\)/);
    expect(lastQuery().variables).toEqual({ contact: { last_name: "Neu", address: { city: "Hamburg" } } });
    await tool(access_token, "hero_write", { write: "update_contact", arguments: '{"contact": {"id": "7", "last_name": "Neu"}}' });
    expect(lastQuery().variables).toEqual({ contact: { id: 7, last_name: "Neu" } });
    const typo = await tool(access_token, "hero_write", { write: "create_contact", arguments: { contact: { lastname: "x" } } });
    expect(typo.text).toContain('ContactInput has no field "lastname"');
    const missing = await tool(access_token, "hero_write", { write: "delete_company_account" });
    expect(missing.isError).toBe(true);
  });

  it("add_logbook_entry writes on the project", async () => {
    await asRole("write");
    const { access_token } = await signIn();
    const r = await tool(access_token, "add_logbook_entry", { project_id: 3, text: "Kunde angerufen" });
    expect(r.data.result.custom_text).toBe("Kunde angerufen");
    expect(lastQuery().variables).toEqual({ logbook_entry: { target: "project_match", target_id: 3, custom_text: "Kunde angerufen" } });
  });

  it("deleting needs admin and hero_delete, including soft deletes inside an update", async () => {
    await asRole("write");
    const { access_token } = await signIn();
    for (const args of [
      { write: "delete_contact", arguments: { id: 7 } },
      { write: "update_contact", arguments: { contact: { id: 7, is_deleted: true } } },
    ]) {
      const r = await tool(access_token, "hero_write", args);
      expect(r.text).toContain("needs the admin role");
    }
    expect(hero.mutated).toBe(false);
    await asRole("admin");
    expect((await tool(access_token, "hero_write", { write: "delete_contact", arguments: { id: 7 } })).text).toContain("use hero_delete");
    expect((await tool(access_token, "hero_delete", { write: "create_contact", arguments: {} })).text).toContain("use hero_write");
    const del = await tool(access_token, "hero_delete", { write: "delete_contact", arguments: { id: 7 } });
    expect(del.data).toMatchObject({ done: true, result: true });
  });

  it("a delete HERO ignores is reported as not done", async () => {
    await asRole("admin");
    const { access_token } = await signIn();
    const r = await tool(access_token, "hero_delete", { write: "update_project", arguments: { id: 2, is_deleted: true } });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("HERO did not delete it");
  });

  it("deleting the HERO account is blocked for everyone, and writes cannot be smuggled", async () => {
    await asRole("admin");
    const { access_token } = await signIn();
    const r = await tool(access_token, "hero_delete", { write: "delete_company_account", arguments: { password: "x" } });
    expect(r.text).toContain("blocked");
    const writes = (await tool(access_token, "describe_schema", {})).data.writes.map((w: any) => w.name);
    expect(writes).toContain("delete_contact");
    expect(writes).not.toContain("delete_company_account");
    const smuggle = await tool(access_token, "hero_write", { write: "create_contact) { id } delete_company_account(password: \"x\"", arguments: {} });
    expect(smuggle.isError).toBe(true);
    expect(hero.mutated).toBe(false);
  });

  it("describe_schema spells out a write's input fields", async () => {
    await asRole("write");
    const { access_token } = await signIn();
    const { data } = await tool(access_token, "describe_schema", { type: "add_logbook_entry" });
    expect(data).toMatchObject({
      tool: "hero_write",
      arguments: { logbook_entry: { custom_text: "String!", target: "HistoryTargetEnum (one of: project_match, field_service_job)" } },
    });
  });
});
