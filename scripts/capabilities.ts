// Capability check: runs every HERO API operation and every MCP tool against a real HERO account,
// through the MCP server itself (exactly as Claude calls it), and records what works, what HERO refuses
// (with HERO's own message as evidence) and what behaves oddly. Writes docs/CAPABILITIES.md and
// docs/capabilities.json, and exits 1 when something that worked last time no longer does.
//
//   HERO_API_KEY=... npm run capabilities              # everything; creates and cleans up test data
//   HERO_API_KEY=... npm run capabilities -- --reads   # read side only, changes nothing (used weekly in CI)
//
// Only ever point this at a test account: the full run creates, changes and deletes data.
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Hero, namedType, type Schema, typeString } from "../src/hero";
import { buildServer, isFinal, type Role } from "../src/tools";
import { cleanupCases, mutationCases, toolCases } from "./capabilities-writes";

const URL_ = process.env.HERO_URL ?? "https://login.hero-software.de/api/external/v7/graphql";
const KEY = process.env.HERO_API_KEY?.trim();
const READS_ONLY = process.argv.includes("--reads");
const OUT_MD = new URL("../docs/CAPABILITIES.md", import.meta.url);
const OUT_JSON = new URL("../docs/capabilities.json", import.meta.url);
if (!KEY) {
  console.error("Set HERO_API_KEY (of a test account).");
  process.exit(2);
}

export type Status = "works" | "limit" | "quirk" | "blocked" | "untested";
export interface Result {
  area: "query" | "write" | "tool";
  name: string;
  status: Status;
  note: string;
}
export interface Called {
  ok: boolean;
  text: string;
  data: any;
}

// A KV in memory: the domain tools cache the company's settings there.
const store = new Map<string, string>();
const kv = {
  get: async (k: string, type?: string) => (store.has(k) ? (type === "json" ? JSON.parse(store.get(k)!) : store.get(k)) : null),
  put: async (k: string, v: string) => void store.set(k, v),
  list: async () => ({ keys: [], list_complete: true }),
} as unknown as KVNamespace;

const clients = new Map<Role, (method: string, params: object) => Promise<any>>();
async function client(role: Role) {
  if (clients.has(role)) return clients.get(role)!;
  const server = buildServer(URL_, KEY!, { user: "capability-check", codeHash: "-" }, role, kv);
  const [c, s] = InMemoryTransport.createLinkedPair();
  await server.connect(s);
  let id = 0;
  const pending = new Map<number, (m: any) => void>();
  c.onmessage = (m: any) => pending.get(m.id)?.(m);
  await c.start();
  const rpc = (method: string, params: object) =>
    new Promise<any>((resolve) => {
      const i = ++id;
      pending.set(i, resolve);
      void c.send({ jsonrpc: "2.0", id: i, method, params } as any);
    });
  await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "capability-check", version: "1" } });
  await c.send({ jsonrpc: "2.0", method: "notifications/initialized" } as any);
  clients.set(role, rpc);
  return rpc;
}

/** Call an MCP tool as a person with this role. */
export async function tool(name: string, args: object = {}, role: Role = "admin"): Promise<Called> {
  const res = await (await client(role))("tools/call", { name, arguments: args });
  if (res.error) return { ok: false, text: res.error.message, data: null };
  const text: string = res.result.content?.[0]?.text ?? "";
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    /* plain text */
  }
  return { ok: !res.result.isError, text, data };
}

/** Names of all tools an admin sees. */
export async function toolNames(): Promise<string[]> {
  const res = await (await client("admin"))("tools/list", {});
  return res.result.tools.map((t: any) => t.name);
}

/** Run one HERO write operation through hero_write or hero_delete, whichever the MCP routes it to. */
export const write = (name: string, args: Record<string, unknown>) => tool(isFinal(name, args) ? "hero_delete" : "hero_write", { write: name, arguments: args });

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const short = (s: string) => s.replace(/\s+/g, " ").slice(0, 220);

/** What a call's outcome means: HERO's refusals are limits (with its message as evidence). */
export function judge(c: Called, worked = (d: any) => d != null): { status: Status; note: string } {
  if (!c.ok) {
    if (/blocked by this server/.test(c.text)) return { status: "blocked", note: short(c.text) };
    return { status: "limit", note: short(c.text) };
  }
  const result = c.data?.result ?? c.data;
  // Only the shape of an answer goes into the report: the report is committed, the data is a company's.
  return worked(result) ? { status: "works", note: shape(result) } : { status: "quirk", note: `answered, but not as expected: ${shape(result)}` };
}

/** What an answer looks like, without its content. */
function shape(v: unknown): string {
  if (Array.isArray(v)) return `list of ${v.length}`;
  if (v && typeof v === "object") {
    const keys = Object.keys(v);
    const inner = keys.length === 1 ? ` → ${shape((v as any)[keys[0]])}` : "";
    return keys.length === 1 ? `${keys[0]}${inner}` : `object with ${keys.length} fields`;
  }
  return v === null || v === undefined ? "empty" : typeof v === "boolean" ? String(v) : typeof v;
}

/** The report is public: refuse to write it if anything in it looks like personal data. */
function assertNoPersonalData(text: string) {
  const hits = [
    ...text.matchAll(/[\w.+-]+@(?!example\.com)[\w-]+\.[\w.]+/g),
    ...text.matchAll(/(?:\+\d{2}|\b0\d{2,4})[\d /]{5,}\d/g), // phone numbers, not dates or ids
  ].map((m) => m[0]);
  if (hits.length) throw new Error(`Report not written, it contains what looks like personal data: ${[...new Set(hits)].join(", ")}`);
}

const results: Result[] = [];
export function record(area: Result["area"], name: string, r: { status: Status; note: string }) {
  results.push({ area, name, ...r });
  const mark = { works: "✓", limit: "✗", quirk: "~", blocked: "■", untested: "·" }[r.status];
  console.log(`${mark} ${area.padEnd(5)} ${name.padEnd(42)} ${r.note.slice(0, 110)}`);
}

// ---------------------------------------------------------------------------------------------
// Fixtures: ids the generated read queries need for their required arguments.
export const fx: Record<string, any> = {};

async function readFixtures(schema: Schema) {
  const q = async (s: string) => (await tool("graphql_query", { query: s })).data ?? {};
  const d = await q(`{ user { id partner { id } } project_matches(last: 1) { id } field_service_jobs(last: 1) { id }
    customer_documents(last: 1) { id } contacts(last: 1, show_deleted: true) { id } calendar_events(start: "2020-01-01T00:00:00+01:00", end: "2021-01-31T00:00:00+01:00", first: 1) { id } }`);
  fx.partnerId ??= d.user?.partner?.id;
  fx.userId ??= d.user?.id;
  fx.projectId ??= d.project_matches?.[0]?.id;
  fx.jobId ??= d.field_service_jobs?.[0]?.id;
  fx.documentId ??= d.customer_documents?.[0]?.id;
  fx.contactId ??= d.contacts?.[0]?.id;
  const t = await q(`{ EmailTemplate_EmailTemplates(first: 1) { edges { node { id } } } Receipt_Receipts(first: 1) { edges { node { id } } } }`);
  fx.readEmailTemplateId ??= t.EmailTemplate_EmailTemplates?.edges?.[0]?.node?.id;
  // HERO gives these ids as text (type ID), while the single-item queries take an Int.
  fx.receiptId ??= Number(t.Receipt_Receipts?.edges?.[0]?.node?.id) || undefined;
  void schema;
}

/** A value for a required or useful argument of a read query, by its name. */
function argValue(field: string, arg: string, type: string): unknown {
  const today = new Date().toISOString().slice(0, 10);
  const yearAgo = new Date(Date.now() - 300 * 864e5).toISOString().slice(0, 10);
  const map: Record<string, unknown> = {
    project_match_id: fx.projectId,
    match_id: fx.projectId,
    job_id: fx.jobId,
    partner_id: fx.partnerId,
    email_template_id: fx.readEmailTemplateId,
    search: "Test",
    term: "Test",
    year: new Date().getFullYear(),
    message: "ping",
    start: type.startsWith("Date!") || type === "Date" ? yearAgo : `${yearAgo}T00:00:00+01:00`,
    end: type.startsWith("Date!") || type === "Date" ? today : `${today}T23:59:59+01:00`,
    startDate: `${yearAgo}T00:00:00+01:00`,
  };
  if (arg === "id") return { field_service_job: fx.jobId, Receipt_Receipt: fx.receiptId, field_service_object: fx.serviceObjectId, field_service_checklist_template: fx.checklistTemplateId }[field];
  return map[arg];
}

async function queries(schema: Schema) {
  for (const f of schema.root.fields ?? []) {
    const args: Record<string, unknown> = {};
    for (const a of f.args) {
      const t = typeString(a.type);
      if (a.name === "first") args.first = 3;
      let v = argValue(f.name, a.name, t);
      if (v === undefined && a.type.kind === "NON_NULL") {
        // Required choice or yes/no: the first allowed value, or true.
        const named = schema.types.get(namedType(a.type));
        if (named?.kind === "ENUM") v = t.startsWith("[") ? [named.enumValues![0].name] : named.enumValues![0].name;
        else if (named?.name === "Boolean") v = true;
      }
      // Context arguments (which project, job, template, date range) are optional in the schema but
      // decide what HERO can answer: send them whenever there is a value.
      const context = ["start", "end", "startDate", "project_match_id", "match_id", "job_id", "email_template_id", "id", "term"];
      if (v !== undefined && (a.type.kind === "NON_NULL" || context.includes(a.name))) args[a.name] = v;
    }
    // An item query without its id (optional in the schema, but HERO needs it) cannot be tested either.
    const missing = f.args.filter((a) => (a.type.kind === "NON_NULL" || (a.name === "id" && f.args.length === 1)) && args[a.name] === undefined);
    if (missing.length) {
      record("query", f.name, { status: "untested", note: `needs ${missing.map((a) => a.name).join(", ")}, and the account has none to use` });
      continue;
    }
    const decls = Object.keys(args).map((n) => `$${n}: ${typeString(f.args.find((a) => a.name === n)!.type)}`);
    const uses = Object.keys(args).map((n) => `${n}: $${n}`);
    const ret = schema.types.get(namedType(f.type));
    const leaf = ret?.kind === "SCALAR" || ret?.kind === "ENUM";
    const scalars = (ret?.fields ?? []).filter((x) => !x.args.some((y) => y.type.kind === "NON_NULL")).filter((x) => {
      const k = schema.types.get(namedType(x.type))?.kind;
      return k === "SCALAR" || k === "ENUM";
    });
    const head = `query${decls.length ? `(${decls.join(", ")})` : ""} { ${f.name}${uses.length ? `(${uses.join(", ")})` : ""}`;
    const run = (fields: string[]) => tool("graphql_query", { query: `${head}${leaf ? "" : ` { ${fields.join(" ") || "__typename"} }`} }`, variables: args });
    // the server refuses to hand out public links and tokens (assertAllowedFields)
    const names = scalars.map((x) => x.name).filter((n) => !["temporary_url", "token", "webcal_url", "calendar_url"].includes(n));
    const c = await run(names);
    let r = judge(c, (d) => d && f.name in d);
    // A server error can come from a single broken field, not the query: find which before judging.
    if (!c.ok && /Internal server error/.test(c.text) && !leaf) {
      const base = await run(names.includes("id") ? ["id"] : ["__typename"]);
      if (base.ok) {
        const broken: string[] = [];
        for (const n of names) if (!(await run([n])).ok) broken.push(n);
        r = { status: "quirk", note: `works; HERO answers "Internal server error" when these fields are asked for: ${broken.join(", ") || "(only together)"}` };
        brokenFields.set(namedType(f.type), broken);
      }
    }
    record("query", f.name, r);
  }
}

/** Fields HERO fails on, per type: the MCP's list tools must not ask for them. */
export const brokenFields = new Map<string, string[]>();

// ---------------------------------------------------------------------------------------------
async function main() {
  // The tools log HERO error statuses; here every outcome is recorded anyway.
  console.error = () => {};
  const schema = await new Hero(URL_, KEY!).schema();
  await readFixtures(schema);
  if (!READS_ONLY) {
    // The full run creates and deletes data: it only starts when told which company is the test account.
    const company = (await tool("status")).data?.company;
    if (!company || process.env.HERO_TEST_ACCOUNT !== company)
      throw new Error(`The full check changes data. To confirm that "${company}" is a test account, set HERO_TEST_ACCOUNT to exactly that name.`);
  }
  // Only projects of the check's own test customers (all @example.com) count as its own.
  const projectIds = async () =>
    ((await tool("graphql_query", { query: "{ project_matches(first: 1000) { id customer { email } } }" })).data?.project_matches ?? [])
      .filter((p: any) => p.customer?.email?.endsWith("@example.com"))
      .map((p: any) => p.id as number);
  const before = new Set(READS_ONLY ? [] : await projectIds());
  if (!READS_ONLY) await mutationCases(schema);
  await readFixtures(schema); // writes may have created what the reads need
  await queries(schema);
  await toolCases(READS_ONLY);
  if (!READS_ONLY) {
    await cleanupCases(schema);
    // Every project this run created (test cases, uploads and leads create them) is deleted again.
    for (const id of await projectIds()) if (!before.has(id)) await write("update_project_match", { project_match: { id, is_deleted: true } });
  }

  const order: Status[] = ["works", "quirk", "limit", "blocked", "untested"];
  const sum = (area: Result["area"]) =>
    order.map((s) => `${results.filter((r) => r.area === area && r.status === s).length} ${s}`).join(" · ");
  const icon = { works: "✅", quirk: "⚠️", limit: "⛔", blocked: "🛑", untested: "⏭" };
  const table = (area: Result["area"]) =>
    results
      .filter((r) => r.area === area)
      .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.name.localeCompare(b.name))
      .map((r) => `| ${icon[r.status]} | \`${r.name}\` | ${r.note.replace(/\|/g, "\\|")} |`)
      .join("\n");
  const prev: Record<string, Status> = existsSync(OUT_JSON) ? JSON.parse(readFileSync(OUT_JSON, "utf8")) : {};
  const now: Record<string, Status> = Object.fromEntries(results.map((r) => [`${r.area}:${r.name}`, r.status]));
  // A regression is something that worked and now fails; "untested" (no test data in a reads-only run) is none.
  const regressions = Object.entries(prev).filter(([k, s]) => s === "works" && (now[k] === "limit" || now[k] === "quirk"));

  if (!READS_ONLY) {
    const md = `# What HERO's API and this MCP can do

Generated by \`npm run capabilities\` on ${new Date().toISOString().slice(0, 10)} against the HERO test account, through
the MCP server itself. Every entry was run; a ⛔ quotes HERO's own answer as the evidence.

✅ works · ⚠️ answered, but not as asked · ⛔ HERO refuses (its message) · 🛑 blocked by this server on purpose · ⏭ not run (why)

## MCP tools (${sum("tool")})

| | Tool | Result |
| --- | --- | --- |
${table("tool")}

## HERO write operations (${sum("write")})

| | Operation | Result |
| --- | --- | --- |
${table("write")}

## HERO read queries (${sum("query")})

| | Query | Result |
| --- | --- | --- |
${table("query")}
`;
    assertNoPersonalData(md);
    writeFileSync(OUT_MD, md);
    writeFileSync(OUT_JSON, `${JSON.stringify(now, null, 1)}\n`);
  }
  console.log(`\ntools: ${sum("tool")}\nwrites: ${sum("write")}\nqueries: ${sum("query")}`);
  if (regressions.length) {
    console.log(`\nNo longer working (${regressions.length}):\n${regressions.map(([k]) => `  ${k}: now ${now[k]}`).join("\n")}`);
    process.exit(1);
  }
  process.exit(0);
}

main().catch((e) => {
  process.stderr.write(`${e instanceof Error ? e.message : e}\n`); // console.error is silenced in main
  process.exit(2);
});
