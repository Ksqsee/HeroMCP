import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { argName, buildQuery, Hero, HeroError, InputError, namedType, type Schema, type Spec, type TypeRef, typeString } from "./hero";

export interface Props {
  user: string;
  codeHash: string;
}

/** read: the read tools. write: also create and change. admin: also delete and everything final. */
export type Role = "read" | "write" | "admin";

// Never offered to anyone: these end the whole HERO account or lock a person out.
const BLOCKED = new Set(["delete_company_account", "set_user_password"]);
// Final or outward-facing: deleting, sending e-mail, sharing data with other systems, approving, status transitions.
const FINAL_NAME = /delete|remove|send_mail|webhook|share_link|transition_|approve/i;

/** Also final: a normal update that sets delete / is_deleted (HERO's soft delete), at any depth. */
const setsDelete = (v: unknown): boolean =>
  !!v &&
  typeof v === "object" &&
  Object.entries(v).some(([k, x]) => ((k === "delete" || k === "is_deleted") && (x === true || x === "true")) || setsDelete(x));

export const isFinal = (name: string, args: Record<string, unknown>) => FINAL_NAME.test(name) || setsDelete(args);

// Argument names HERO might use for search and paging; the live schema decides which exist.
const SEARCH_ARGS = ["search", "search_term", "searchTerm", "query", "q", "term"];
const LIMIT_ARGS = ["first", "limit", "take", "per_page"];
const OFFSET_ARGS = ["offset", "skip"];
const ID_ARGS = ["ids", "id"];

// Claude Code refuses tool results over 25,000 tokens by default; stay well below.
const MAX_OUTPUT = 60_000;

// Fields that only cost space, or (temporary_url) hand out a long-lived public link to a customer file.
const NOISE = new Set(["temporary_url", "maps_link", "icon", "company_id"]);

// Some clients send nested arguments as JSON strings; accept both.
const jsonArg = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => {
    if (typeof v !== "string") return v;
    try {
      return JSON.parse(v);
    } catch {
      return v;
    }
  }, schema);

// HERO stores long texts (service descriptions, logbook entries) as HTML; plain text reads better and is shorter.
const TAG = /<\/?[a-z][^>]*>/i;
const plain = (s: string) =>
  s
    .replace(/<br\s*\/?>|<\/(div|p|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

// Empty lists stay: an empty "items" or "histories" is an answer, not noise.
const isEmpty = (v: unknown) =>
  v === null || v === undefined || v === "" || (typeof v === "object" && !Array.isArray(v) && Object.keys(v as object).length === 0);

/** Drop empty values and noise, and put each object's id first, so answers stay small and readable. */
export function compact(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(compact).filter((x) => !isEmpty(x));
  if (typeof v === "string") return TAG.test(v) ? plain(v) : v;
  if (!v || typeof v !== "object") return v;
  const out: Record<string, unknown> = {};
  for (const [k, val] of Object.entries({ id: undefined, ...v })) {
    const c = NOISE.has(k) ? undefined : compact(val);
    if (!isEmpty(c)) out[k] = c;
  }
  return out;
}

interface Page {
  items: unknown[];
  returned: number;
  offset: number;
  has_more: boolean;
  next_offset?: number;
  note?: string;
}

const isPage = (d: unknown): d is Page => !!d && typeof d === "object" && Array.isArray((d as Page).items);

/** Serialize within MAX_OUTPUT. Lists lose whole items from the end (and say where to continue), so the JSON stays valid. */
function fit(data: unknown): string {
  const text = JSON.stringify(data);
  if (text.length <= MAX_OUTPUT) return text;
  if (isPage(data)) {
    // Measure each item once (linear, so 200 big items stay cheap on Worker CPU) and keep what fits.
    let budget = MAX_OUTPUT - 500; // room for the page fields around the items
    let n = 0;
    for (const item of data.items) {
      budget -= JSON.stringify(item).length + 1;
      if (budget < 0) break;
      n++;
    }
    if (n > 0)
      return JSON.stringify({
        ...data,
        items: data.items.slice(0, n),
        returned: n,
        has_more: true,
        next_offset: data.offset + n,
        note: "Answer was too long, so it was shortened. Continue with next_offset or use a smaller limit.",
      });
  }
  return `${text.slice(0, MAX_OUTPUT)}\n… [cut at ${MAX_OUTPUT} characters; ask for fewer items]`;
}

// Errors the caller can fix go back as text; anything else stays generic.
// raw keeps the answer as HERO sent it (graphql_query: the caller asked for exactly those fields).
async function run(fn: () => Promise<unknown>, raw = false) {
  try {
    const data = await fn();
    return { content: [{ type: "text" as const, text: fit(raw ? data : compact(data)) }] };
  } catch (e) {
    const msg = e instanceof InputError || e instanceof HeroError ? e.message : "Internal error";
    // Status only: HERO error bodies can contain customer data.
    if (!(e instanceof InputError)) console.error("tool error", e instanceof HeroError ? e.status : e);
    return { isError: true, content: [{ type: "text" as const, text: msg }] };
  }
}

// Models send ids and numbers as either strings or numbers; accept both.
const idArg = z.coerce.string().regex(/^[\w-]{1,64}$/, "id must be a HERO id as returned by a list tool");
const dateArg = z.string().regex(/^\d{4}-\d{2}-\d{2}/, "use a date like 2026-03-31");

/** A simple named filter that maps onto whichever of these HERO arguments the live schema has. */
interface Filter {
  args: string[];
  describe: string;
  /** A date; a plain day becomes HERO's timestamp format, covering the whole day in German time. */
  date?: "start" | "end";
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
// +02:00 at the start and +01:00 at the end cover the full day in both summer and winter time.
const toTimestamp = (v: string, edge: "start" | "end") => (DAY.test(v) ? (edge === "start" ? `${v}T00:00:00+02:00` : `${v}T23:59:59+01:00`) : v);

interface ListTool {
  tool: string;
  field: string;
  description: string;
  spec: Spec;
  filters?: Record<string, Filter>;
}

const PROJECT: Filter = { args: ["project_match_ids", "project_match_id"], describe: "Only entries of this project (id from list_projects)" };

const LISTS: ListTool[] = [
  {
    tool: "list_contacts",
    field: "contacts",
    description: "Find contacts (customers, suppliers, partners) with their address. Use search for a name, company, e-mail or customer number.",
    spec: { address: {} },
  },
  {
    tool: "list_projects",
    field: "project_matches",
    description:
      "Find projects (Projekte/Aufträge) with customer, address, trade (measure) and current status. Use search for a project number, name or street; use customer_id for all projects of one customer.",
    spec: { measure: {}, customer: {}, address: {}, current_project_match_status: {} },
    filters: { customer_id: { args: ["customer_id"], describe: "Only projects of this customer (contact id from list_contacts)" } },
  },
  {
    tool: "list_documents",
    field: "customer_documents",
    description:
      "List customer documents (Angebote, Auftragsbestätigungen, Rechnungen, Lieferscheine …) with amount, status and a link to the PDF. Use project_id for one project's documents.",
    spec: { file_upload: {} },
    filters: { project_id: PROJECT },
  },
  {
    tool: "list_calendar_events",
    field: "calendar_events",
    description: "List calendar appointments (Termine). Use from/to for a date range (at most 13 months; without dates HERO only shows the days around today) and project_id for one project's appointments.",
    spec: { category: {} },
    filters: {
      from: { args: ["start", "startDate"], describe: "First day, e.g. 2026-03-01", date: "start" },
      to: { args: ["end", "endDate"], describe: "Last day (included), e.g. 2026-03-31", date: "end" },
      project_id: PROJECT,
    },
  },
  {
    tool: "list_products",
    field: "supply_product_versions",
    description: "Find articles in the product master data (Artikelstamm) with name, manufacturer, unit and price. Use search for a name or article number.",
    spec: { base_data: {} },
  },
  {
    tool: "list_services",
    field: "supply_services",
    description: "Find services (Leistungen) with description, unit, time and net price. Use search for a name or number.",
    spec: {},
  },
];

const pageInput = {
  limit: z.coerce.number().int().min(1).max(200).default(25).describe("How many entries (1–200, default 25)"),
  offset: z.coerce.number().int().min(0).max(100_000).default(0).describe("Skip this many entries; use next_offset from the previous answer"),
  arguments: jsonArg(z.record(z.string(), z.unknown()))
    .optional()
    .describe("Rarely needed: extra HERO query arguments. describe_schema shows which arguments this list accepts."),
};

function listInput(l: ListTool) {
  const input: Record<string, z.ZodType> = {
    search: z.string().max(200).optional().describe("Free-text search, if HERO supports it for this list"),
  };
  for (const [name, f] of Object.entries(l.filters ?? {})) input[name] = (f.date ? dateArg : idArg).optional().describe(f.describe);
  return { ...input, ...pageInput };
}

// HERO answers at most 13 months of appointments and fills a missing end with today,
// so a lone from/to becomes a 12-month window instead of an error.
function completeRange(input: Record<string, any>) {
  const shift = (day: string, months: number) => {
    const d = new Date(`${day.slice(0, 10)}T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + months);
    return d.toISOString().slice(0, 10);
  };
  if (input.from && !input.to) input.to = shift(input.from, 12);
  else if (input.to && !input.from) input.from = shift(input.to, -12);
}

async function list(hero: Hero, l: ListTool, input: Record<string, any>) {
  if (l.filters?.from && l.filters?.to) completeRange(input);
  const { search, limit, offset, arguments: extra } = input as { search?: string; limit: number; offset: number; arguments?: Record<string, unknown> };
  const schema = await hero.schema();
  const args: Record<string, unknown> = { ...extra };
  if (search !== undefined && search.trim() !== "") {
    const name = argName(schema, l.field, SEARCH_ARGS);
    if (!name) throw new InputError(`HERO has no free-text search on "${l.field}". Use the other filters instead.`);
    args[name] = search.trim();
  }
  for (const [name, f] of Object.entries(l.filters ?? {})) {
    if (input[name] === undefined) continue;
    const arg = argName(schema, l.field, f.args);
    if (!arg) throw new InputError(`This HERO account cannot filter "${l.field}" by ${name}.`);
    // List-typed arguments get wrapped and numbers coerced by buildQuery.
    args[arg] = f.date ? toTimestamp(input[name], f.date) : input[name];
  }
  // HERO lists deleted entries unless told not to; hide them unless the caller asks via arguments.
  const deleted = argName(schema, l.field, ["show_deleted", "showDeleted"]);
  if (deleted && args[deleted] === undefined) args[deleted] = false;
  const first = argName(schema, l.field, LIMIT_ARGS);
  const skip = argName(schema, l.field, OFFSET_ARGS);
  // Page on the server where HERO allows it, asking for one extra item to know whether more exist.
  if (first) args[first] = (skip ? limit : offset + limit) + 1;
  if (skip) args[skip] = offset;
  const { query, variables } = buildQuery(schema, l.field, args, l.spec);
  const result = (await hero.query(query, variables))[l.field];
  const all: unknown[] = Array.isArray(result) ? result : result == null ? [] : [result];
  const from = skip ? 0 : offset;
  const items = all.slice(from, from + limit);
  const has_more = all.length > from + limit;
  const page: Page = { items, returned: items.length, offset, has_more };
  if (has_more) page.next_offset = offset + items.length;
  if (!items.length) page.note = offset ? "No more entries." : "Nothing found. Try a shorter search term or fewer filters.";
  return page;
}

async function getOne(hero: Hero, field: string, id: string, spec: Spec) {
  const schema = await hero.schema();
  const name = argName(schema, field, ID_ARGS);
  if (!name) throw new InputError(`HERO cannot look up "${field}" by id.`);
  const { query, variables } = buildQuery(schema, field, { [name]: name === "ids" ? [id] : id }, spec);
  const result = (await hero.query(query, variables))[field];
  const item = Array.isArray(result) ? result[0] : result;
  if (!item) throw new InputError(`No ${field} entry with id ${id}. Ids come from the list tools.`);
  return item;
}

/** An input type's fields, with nested input types spelled out (two levels), so Claude can fill a write correctly. */
function inputShape(schema: Schema, ref: TypeRef, depth = 2): unknown {
  const t = schema.types.get(namedType(ref));
  if (t?.kind === "ENUM") return `${typeString(ref)} (one of: ${t.enumValues?.map((v) => v.name).join(", ")})`;
  if (t?.kind !== "INPUT_OBJECT" || depth === 0) return typeString(ref);
  return Object.fromEntries((t.inputFields ?? []).map((f) => [f.name, inputShape(schema, f.type, depth - 1)]));
}

const tierOf = (name: string) => (FINAL_NAME.test(name) ? "hero_delete" : "hero_write");

export function buildServer(url: string, apiKey: string, props: Props, role: Role = "read"): McpServer {
  const hero = new Hero(url, apiKey);
  const server = new McpServer({ name: "hero", version: "2.0.0" });
  // Which HERO write operations this person may see and run.
  const mayRun = (name: string) => !BLOCKED.has(name) && (role === "admin" || (role === "write" && tierOf(name) === "hero_write"));
  const readOnly = { readOnlyHint: true, openWorldHint: false };

  server.registerTool(
    "status",
    { description: "Check the HERO connection: which company, who is signed in and what they may do.", annotations: readOnly },
    () =>
      run(async () => {
        await hero.query("query { __typename }");
        const company = await hero.query("query { company { name } }").then(
          (d) => d.company?.name as string | undefined,
          () => undefined,
        );
        const can = { read: "read only", write: "read, create and change", admin: "read, create, change and delete" }[role];
        return { connected: true, company, user: props.user, role, can };
      }),
  );

  for (const l of LISTS) {
    server.registerTool(
      l.tool,
      {
        description: `${l.description} Read-only. Results come in pages: when has_more is true, call again with offset = next_offset.`,
        inputSchema: listInput(l),
        annotations: readOnly,
      },
      (input) => run(() => list(hero, l, input)),
    );
  }

  server.registerTool(
    "get_contact",
    {
      description: "Get one contact with its address, by the id from list_contacts.",
      inputSchema: { id: idArg },
      annotations: readOnly,
    },
    ({ id }) => run(() => getOne(hero, "contacts", id, { address: {} })),
  );

  server.registerTool(
    "get_project",
    {
      description:
        "Get one project by the id from list_projects: customer, contact person, address, status, its documents (with PDF links) and its logbook (Logbuch) entries.",
      inputSchema: { id: idArg },
      annotations: readOnly,
    },
    ({ id }) =>
      run(() =>
        getOne(hero, "project_matches", id, {
          measure: {},
          customer: { address: {} },
          contact: {},
          address: {},
          current_project_match_status: {},
          customer_documents: { file_upload: {} },
          histories: {},
        }),
      ),
  );

  server.registerTool(
    "describe_schema",
    {
      description:
        "Explore the HERO data model. Without a type: all read queries and the write operations you may run. With a type name: its fields (or input fields / enum values). With a write operation's name (e.g. create_contact): its arguments with every input field spelled out — call this before hero_write or hero_delete.",
      inputSchema: { type: z.string().max(200).optional().describe("Type name (e.g. ProjectMatch) or write operation (e.g. create_contact)") },
      annotations: readOnly,
    },
    ({ type }) =>
      run(async () => {
        const schema = await hero.schema();
        const writes = (schema.mutation?.fields ?? []).filter((f) => mayRun(f.name));
        if (!type)
          return {
            queries: (schema.root.fields ?? []).map((f) => ({
              name: f.name,
              returns: typeString(f.type),
              args: f.args.map((a) => `${a.name}: ${typeString(a.type)}`),
              description: f.description,
            })),
            writes: writes.map((f) => ({ name: f.name, tool: tierOf(f.name), args: f.args.map((a) => `${a.name}: ${typeString(a.type)}`), description: f.description })),
          };
        const w = writes.find((f) => f.name === type.trim());
        if (w)
          return {
            write: w.name,
            tool: tierOf(w.name),
            description: w.description,
            returns: typeString(w.type),
            arguments: Object.fromEntries(w.args.map((a) => [a.name, inputShape(schema, a.type)])),
          };
        const t = schema.types.get(type.trim());
        if (!t || t.name === schema.root.name || t.name === schema.mutation?.name || t.name.startsWith("__"))
          throw new InputError(`Unknown type "${type}". Call describe_schema without a type to see the queries and their return types.`);
        return {
          name: t.name,
          kind: t.kind,
          description: t.description,
          fields: t.fields?.map((f) => ({ name: f.name, type: typeString(f.type), description: f.description })),
          input_fields: t.inputFields?.map((f) => ({ name: f.name, type: typeString(f.type) })),
          values: t.enumValues?.map((v) => v.name),
        };
      }),
  );

  server.registerTool(
    "graphql_query",
    {
      description:
        "Run a read-only GraphQL query against HERO for anything the other tools don't cover (e.g. tasks, tracking_times, field_service_jobs). Mutations are rejected. Use describe_schema to find fields; pass values via variables.",
      inputSchema: {
        query: z.string().max(20_000),
        variables: jsonArg(z.record(z.string(), z.unknown())).optional(),
      },
      annotations: readOnly,
    },
    ({ query, variables }) => run(() => hero.query(query, variables ?? {}), true),
  );

  if (role === "read") return server;

  async function write(name: string, args: Record<string, unknown>, final: boolean) {
    name = name.trim();
    if (BLOCKED.has(name)) throw new InputError(`"${name}" is blocked by this server: it would delete the whole HERO account or lock someone out.`);
    const schema = await hero.schema();
    const fin = isFinal(name, args);
    if (fin && !final)
      throw new InputError(
        role === "admin" ? `"${name}" deletes something or cannot be undone: use hero_delete.` : `"${name}" deletes something or cannot be undone, which needs the admin role.`,
      );
    if (!fin && final) throw new InputError(`"${name}" is not a delete: use hero_write.`);
    const { query, variables } = buildQuery(schema, name, args, {}, "mutation");
    const data = await hero.mutate(query, variables);
    console.log(`write by ${props.user}: ${name}`); // who changed what, never the data itself
    const result = data[name];
    // HERO silently ignores is_deleted on some types (projects): say so instead of reporting success.
    if (setsDelete(args) && result && typeof result === "object" && (result as { is_deleted?: unknown }).is_deleted === false)
      throw new InputError(`HERO did not delete it: "${name}" ignores is_deleted for this kind of entry. HERO's API offers no way to delete it; do it in HERO itself.`);
    return { done: true, write: name, result };
  }

  const writeInput = {
    write: z.string().max(100).describe("Name of the HERO write operation, e.g. create_contact (describe_schema lists them)"),
    arguments: jsonArg(z.record(z.string(), z.unknown()))
      .default({})
      .describe("Its arguments, exactly as describe_schema(<write>) shows them, e.g. { contact: { last_name: \"Muster\" } }"),
  };

  server.registerTool(
    "hero_write",
    {
      description:
        "Create or change something in HERO (contacts, projects, documents, articles, services, tasks, time tracking, absences, checklists, custom fields …). First call describe_schema with the operation's name to see its arguments; for changes, read the current entry first and pass its id. Deleting goes through hero_delete.",
      inputSchema: writeInput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    ({ write: name, arguments: args }) => run(() => write(name, args, false)),
  );

  server.registerTool(
    "add_logbook_entry",
    {
      description: "Write a logbook (Logbuch) entry on a project, e.g. a note about a phone call or a site visit.",
      inputSchema: {
        project_id: idArg.describe("Project id from list_projects"),
        text: z.string().min(1).max(20_000).describe("The entry text"),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    ({ project_id, text }) =>
      run(() => write("add_logbook_entry", { logbook_entry: { target: "project_match", target_id: project_id, custom_text: text } }, false)),
  );

  if (role !== "admin") return server;

  server.registerTool(
    "hero_delete",
    {
      description:
        "Delete something in HERO, or do something that cannot be undone or leaves HERO: delete_*/remove_* operations, an update with delete/is_deleted true, send_mail, webhooks, calendar share links, document status transitions, approving receipts. Always tell the person exactly what will happen and get their clear yes first. First call describe_schema with the operation's name.",
      inputSchema: writeInput,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
    },
    ({ write: name, arguments: args }) => run(() => write(name, args, true)),
  );

  return server;
}
