import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashCode } from "../src/index";
import { type FakeState, fakeHero, FOREIGN_KEY, newState, OWN_KEY, SECOND_KEY } from "./fake-hero";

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

const lastQuery = () => hero.calls.filter((c) => !c.query.includes("__schema")).at(-1)!;

describe("sign-in", () => {
  it("full OAuth flow gives a token that works, and nothing works without one", async () => {
    const { access_token } = await signIn();
    expect((await mcp(null, "tools/list")).status).toBe(401);
    const list = await mcp(access_token, "tools/list");
    const tools = list.body.result.tools;
    const names = tools.map((t: any) => t.name);
    expect(names).toEqual(expect.arrayContaining(["status", "list_projects", "list_services", "describe_schema", "graphql_query"]));
    // The domain tools taken over from the earlier hero-mcp: their reads for everyone, their writes not.
    expect(names).toEqual(expect.arrayContaining(["dashboard", "search", "get_project", "list_customers", "list_open_invoices", "download_document"]));
    expect(names).not.toContain("create_offer");
    expect(tools.every((t: any) => t.annotations?.readOnlyHint === true)).toBe(true);
  });

  it("an id of 0 or a limit of 0 is refused before HERO is asked: it must never mean 'no filter'", async () => {
    const { access_token } = await signIn();
    const before = hero.calls.length;
    for (const [name, args] of [["list_open_invoices", { customer_id: 0 }], ["list_payments", { customer_id: 0 }], ["list_documents", { project_match_id: -1 }], ["list_customers", { limit: 0 }]] as const) {
      const r = await tool(access_token, name, args);
      expect(r.isError, name).toBe(true);
      expect(r.text, name).toMatch(/keine gültige ID|limit muss mindestens 1/);
    }
    expect(hero.calls.filter((c, i) => i >= before && !c.query.includes("__schema") && /customer_documents|contacts\(/.test(c.query))).toEqual([]);
  });

  it("has an icon: served as a file, named in the server info, and every tool carries a title by area", async () => {
    for (const [path, type] of [["/icon.svg", "image/svg+xml"], ["/icon.png", "image/png"], ["/favicon.ico", "image/x-icon"]]) {
      const res = await call(path);
      expect(res.status, path).toBe(200);
      expect(res.headers.get("Content-Type"), path).toBe(type);
      expect((await res.arrayBuffer()).byteLength, path).toBeGreaterThan(200);
    }
    const { access_token } = await signIn();
    const init = await mcp(access_token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
    expect(init.body.result.serverInfo).toMatchObject({ name: "hero", title: "HERO Handwerkersoftware" });
    expect(init.body.result.serverInfo.icons[0]).toMatchObject({ src: `${ORIGIN}/icon.png`, mimeType: "image/png" });
    const tools = (await mcp(access_token, "tools/list")).body.result.tools;
    expect(tools.every((t: any) => /^[A-ZÄÖÜ][a-zäöü]+: \S/.test(t.title)), tools.find((t: any) => !/^[A-ZÄÖÜ][a-zäöü]+: \S/.test(t.title ?? ""))?.name).toBe(true);
    const areas = tools.map((t: any) => t.title.split(":")[0]);
    // tools of one area stand together
    expect(areas.filter((a: string, i: number) => a !== areas[i - 1]).length).toBe(new Set(areas).size);
    expect(tools[0].name).toBe("status");
  });

  it("wrong access code shows the form again and the same form still works afterwards", async () => {
    const login = await openLogin();
    const bad = await submit(login, "falsch");
    expect(bad.status).toBe(401);
    expect(await bad.text()).toContain("ungültig");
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
    expect(data).toEqual({ connected: true, company: "Muster Bau GmbH", user: "Anna Muster", role: "read", can: "nur lesen; anlegen, ändern und löschen geht mit dieser Anmeldung nicht" });
    expect(hero.calls.every((c) => c.auth === "Bearer hero-key")).toBe(true);
  });

  it("list_projects pages on the server, searches via variables, and includes nested data", async () => {
    const { access_token } = await signIn();
    const { data } = await tool(access_token, "list_projects", { search: 'x") { id } }', limit: 2, offset: 1 });
    const q = lastQuery();
    expect(q.variables).toEqual({ search: 'x") { id } }', last: 3, offset: 1 });
    expect(q.query).not.toContain("x\")");
    expect(q.query).not.toContain("secret");
    // Newest first: offset 1 skips P-3.
    expect(data.items.map((p: any) => p.project_nr)).toEqual(["P-2", "P-1"]);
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
    expect(next.data.items.map((p: any) => p.id)).toEqual([1]);
    expect(next.data.has_more).toBe(false);
  });

  it("answers drop empty fields and turn HTML into text", async () => {
    const { access_token } = await signIn();
    const p = await tool(access_token, "list_projects", { limit: 1 });
    expect(Object.keys(p.data.items[0])[0]).toBe("id");
    expect(p.data.items[0].customer).not.toHaveProperty("company_name");
    expect(p.data.items[0].customer).not.toHaveProperty("phone_home");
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

  it("lists with a page size but no offset argument fetch only what the page needs", async () => {
    const { access_token } = await signIn();
    const { data } = await tool(access_token, "list_services", { limit: 2, offset: 1 });
    expect(data.items.map((e: any) => e.id)).toEqual([2, 3]);
    expect(data).toMatchObject({ has_more: true, next_offset: 3 });
    expect(lastQuery().variables).toEqual({ first: 4 });
  });

  it("unknown arguments fail with a helpful message", async () => {
    const { access_token } = await signIn();
    const bad = await tool(access_token, "list_projects", { arguments: { drop_table: 1 } });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain("Available: ids: [Int], search: String");
  });

  it("numbers sent as strings are coerced to the schema's types", async () => {
    const { access_token } = await signIn();
    await tool(access_token, "list_projects", { arguments: '{"ids": "3"}', limit: "5" });
    expect(lastQuery().variables).toMatchObject({ ids: [3], last: 6 });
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
    const r = await tool(access_token, "list_projects", { customer_id: "7) { id } } mutation { delete_contact(id: 7" });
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
    expect(await toolNames(access_token)).toEqual(expect.arrayContaining(["hero_write", "create_offer", "add_logbook_note"]));
    expect(await toolNames(access_token)).not.toContain("hero_delete");
    expect(await toolNames(access_token)).not.toContain("cancel_invoice"); // cannot be undone: admin only
    await asRole("admin");
    const tools = (await mcp(access_token, "tools/list")).body.result.tools;
    expect(tools.find((t: any) => t.name === "hero_delete").annotations.destructiveHint).toBe(true);
    expect(tools.find((t: any) => t.name === "cancel_invoice").annotations.destructiveHint).toBe(true);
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

  it("every write is logged with the person's name, and only an admin can read the log", async () => {
    await asRole("write");
    const writer = await signIn();
    await tool(writer.access_token, "hero_write", { write: "create_contact", arguments: { contact: { last_name: "Neu" } } });
    expect(await toolNames(writer.access_token)).not.toContain("list_changes");
    await asRole("admin");
    const admin = await signIn();
    const log = (await tool(admin.access_token, "list_changes", {})).data.aenderungen;
    expect(log[0]).toMatchObject({ user: "Anna Muster", role: "write", tool: "create_contact" });
    expect(log[0].what).toContain("id 99");
    expect(JSON.stringify(log)).not.toContain("Neu"); // numbers, never content
  });

  it("hero_write runs a logbook entry with its enum and coerced id", async () => {
    await asRole("write");
    const { access_token } = await signIn();
    const r = await tool(access_token, "hero_write", {
      write: "add_logbook_entry",
      arguments: { logbook_entry: { target: "project_match", target_id: "3", custom_text: "Kunde angerufen" } },
    });
    expect(r.data.result.custom_text).toBe("Kunde angerufen");
    expect(lastQuery().variables).toEqual({ logbook_entry: { target: "project_match", target_id: 3, custom_text: "Kunde angerufen" } });
  });

  it("deleting needs admin and hero_delete, including soft deletes inside an update", async () => {
    await asRole("write");
    const { access_token } = await signIn();
    for (const args of [
      { write: "delete_contact", arguments: { id: 7 } },
      { write: "update_contact", arguments: { contact: { id: 7, is_deleted: true } } },
      { write: "update_tracking_time", arguments: { tracking_time: { id: 1, status_code: "500" } } },
      // Other ways HERO soft-deletes, and account-level operations.
      { write: "update_calendar_event", arguments: { calendar_event: { id: 1, deleted: true } } },
      { write: "update_absence", arguments: { absence: { id: 1, status: "deleted" } } },
      { write: "update_company", arguments: { data: { iban: "DE00" } } },
      { write: "update_user_data", arguments: { user_data: { email: "x@example.com" } } },
      { write: "add_partner", arguments: { partner: {} } },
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

  it("deleting a project archives it (HERO's way), and archiving by status needs admin too", async () => {
    await asRole("write");
    const { access_token } = await signIn();
    const sneaky = await tool(access_token, "hero_write", { write: "update_project_match", arguments: { project_match: { id: 2, current_project_match_status: { status_code: 2100 } } } });
    expect(sneaky.text).toContain("needs the admin role");
    const rename = await tool(access_token, "hero_write", { write: "update_project_match", arguments: { project_match: { id: 2, name: "Neu" } } });
    expect(rename.isError).toBe(false);
    await asRole("admin");
    const del = await tool(access_token, "hero_delete", { write: "update_project_match", arguments: { project_match: { id: 2, is_deleted: true } } });
    expect(del.data).toMatchObject({ done: true, result: { id: 2, is_deleted: true } });
    expect(lastQuery().variables).toEqual({ project_match: { id: 2, current_project_match_status: { step_id: 59, status_code: 2100 } } });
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

describe("HERO's quirks", () => {
  const asRole = async (role: string) => kv.put(`user:${await hashCode(CODE)}`, "Anna Muster", { metadata: { name: "Anna Muster", role } });

  it("a write whose answer has one broken field counts as done, with a warning, not as failed", async () => {
    await asRole("write");
    const { access_token } = await signIn();
    const r = await tool(access_token, "hero_write", { write: "create_contact", arguments: { contact: { last_name: "Neu" } } });
    expect(r.isError).toBe(false);
    expect(r.data).toMatchObject({ done: true, result: { id: 99, last_name: "Neu" } });
    expect(r.data.warnings[0]).toContain("broken");
  });

  it("result fields HERO's validation rejects are left out and the write asked again (nothing ran yet)", async () => {
    await asRole("write");
    const { access_token } = await signIn();
    let rejected = false;
    hero.respond = (body) => {
      if (!body.query.startsWith("mutation") || rejected) return undefined;
      rejected = true;
      return Response.json({ errors: [{ message: 'Cannot query field "nr" on type "Contact".' }] });
    };
    const r = await tool(access_token, "hero_write", { write: "create_contact", arguments: { contact: { last_name: "Neu" } } });
    expect(r.data).toMatchObject({ done: true, result: { id: 99 } });
    const writes = hero.calls.filter((c) => c.query.startsWith("mutation"));
    expect(writes).toHaveLength(2);
    expect(writes[0].query).toMatch(/\bnr\b/);
    expect(writes[1].query).not.toMatch(/\bnr\b/);
  });

  it("a write HERO does not answer is reported as unclear, not as 'try again'", async () => {
    await asRole("write");
    const { access_token } = await signIn();
    hero.respond = (body) => {
      if (body.query.startsWith("mutation")) throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
      return undefined;
    };
    const r = await tool(access_token, "hero_write", { write: "create_contact", arguments: { contact: { last_name: "Neu" } } });
    expect(r.isError).toBe(true);
    expect(r.text).toContain("unclear whether the change was made");
    expect(r.text).not.toMatch(/^.*Try again/);
  });

  it("known HERO pitfalls are explained before anything is sent", async () => {
    await asRole("write");
    const { access_token } = await signIn();
    const before = hero.calls.filter((c) => c.query.startsWith("mutation")).length;
    const doc = await tool(access_token, "hero_write", { write: "create_document", arguments: { input: { document_type_id: 1, project_match_id: 1, publish: true }, actions: [] } });
    expect(doc.text).toContain("set_recipient");
    const svc = await tool(access_token, "hero_write", { write: "update_supply_service", arguments: { supply_service: { id: 1, net_price_per_unit: 60 } } });
    expect(svc.text).toContain("is_fixed_net_price");
    expect(hero.calls.filter((c) => c.query.startsWith("mutation")).length).toBe(before);
  });

  it("graphql_query fits variables sent as text to the types the query declares", async () => {
    const { access_token } = await signIn();
    const r = await tool(access_token, "graphql_query", { query: "query($n: Int, $i: [Int]) { contacts(first: $n, ids: $i) { id } }", variables: { n: "1", i: "7" } });
    expect(r.isError).toBe(false);
    expect(lastQuery().variables).toEqual({ n: 1, i: [7] });
  });
});

describe("domain tools", () => {
  it("their input is validated inside the Worker runtime, with numbers sent as text accepted", async () => {
    const { access_token } = await signIn();
    const missing = await tool(access_token, "get_customer", {});
    expect(missing.isError).toBe(true);
    expect(missing.text).toContain("customer_id");
    // Valid after "7" becomes 7; it then runs and reaches HERO (whose answer the fake cannot give).
    const ran = await tool(access_token, "get_customer", { customer_id: "7" });
    expect(ran.text).not.toMatch(/Input validation|Code generation/);
    expect(hero.calls.length).toBeGreaterThan(0);
  });
});

describe("several companies on one server", () => {
  const as = async (meta: object) => kv.put(`user:${await hashCode(CODE)}`, "Anna Muster", { metadata: { name: "Anna Muster", ...meta } });

  it("a code works with its own company's HERO key, and only with that", async () => {
    await as({ role: "write", company: "Werner Bau" });
    const { access_token } = await signIn();
    const { data } = await tool(access_token, "status", {});
    expect(data).toMatchObject({ company: "Werner Bau GmbH", firma_kuerzel: "Werner Bau", role: "write" });
    expect(hero.calls.every((c) => c.auth === `Bearer ${SECOND_KEY}`)).toBe(true);
  });

  it("a company without a key on the server gets no access, not another company's data", async () => {
    await as({ role: "admin", company: "Maler Hankte" });
    const { access_token } = await signIn();
    const before = hero.calls.length;
    const res = await mcp(access_token, "tools/list");
    expect(res.status).toBe(503);
    expect(hero.calls.length).toBe(before);
  });

  it("the change log is kept per company", async () => {
    await as({ role: "admin" });
    const muster = await signIn();
    const before = (await tool(muster.access_token, "list_changes", { limit: 500 })).data.aenderungen.length;
    await as({ role: "admin", company: "Werner Bau" });
    const werner = await signIn();
    await tool(werner.access_token, "hero_write", { write: "create_contact", arguments: { contact: { last_name: "Neu" } } });
    expect((await tool(werner.access_token, "list_changes", {})).data.aenderungen).toHaveLength(1);
    await as({ role: "admin" });
    expect((await tool(muster.access_token, "list_changes", { limit: 500 })).data.aenderungen).toHaveLength(before);
  });

  it("a code can name the HERO employee the person is", async () => {
    await as({ role: "read", employee: "Ben Muster" });
    const { access_token } = await signIn();
    const init = await mcp(access_token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
    expect(init.body.result.instructions).toContain('der Mitarbeiter "Ben Muster"');
  });
});

describe("own HERO key", () => {
  it("signing in with one's own HERO key works with that key and the write role", async () => {
    const { access_token } = await signIn(OWN_KEY);
    const { data } = await tool(access_token, "status", {});
    expect(data).toMatchObject({ user: "ben@muster-bau.test (Muster Bau GmbH)", role: "write" });
    expect(hero.calls.at(-1)!.auth).toBe(`Bearer ${OWN_KEY}`);
    const names = (await mcp(access_token, "tools/list")).body.result.tools.map((t: any) => t.name);
    expect(names).toEqual(expect.arrayContaining(["hero_write", "create_offer", "record_payment"]));
    expect(names).not.toContain("hero_delete");
  });

  it("a mistyped access code is never sent to HERO as if it were a key", async () => {
    const login = await openLogin();
    const before = hero.calls.length;
    expect((await submit(login, "A".repeat(22))).status).toBe(401);
    expect(hero.calls.length).toBe(before);
  });

  it("a valid HERO key of another company does not get in", async () => {
    const login = await openLogin();
    expect((await submit(login, FOREIGN_KEY)).status).toBe(401);
  });

  it("a key HERO does not accept is refused like a wrong code", async () => {
    const login = await openLogin();
    const res = await submit(login, "ac_not-a-hero-key-0123456789abcdef");
    expect(res.status).toBe(401);
    expect(await res.text()).toContain("ungültig");
  });
});

describe("mcp-hub", () => {
  it("serves the public tool catalog the hub reads, without login and without asking HERO", async () => {
    const res = await call("/tools.json");
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    const body = (await res.json()) as any;
    expect(body.server).toMatchObject({ name: "hero", version: "4.3.1" });
    const names = body.tools.map((t: any) => t.name);
    expect(names).toEqual(expect.arrayContaining(["dashboard", "create_offer", "hero_write", "hero_delete"]));
    expect(body.tools.find((t: any) => t.name === "create_offer").inputSchema.properties).toHaveProperty("positions");
    expect(hero.calls.length).toBe(0);
  });

  it("has a landing page that says how to connect", async () => {
    const res = await call("/");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain(`${ORIGIN}/mcp`);
  });
});
