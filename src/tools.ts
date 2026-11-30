import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { argName, buildQuery, Hero, HeroError, InputError, type Spec, typeString } from "./hero";

export interface Props {
  user: string;
  codeHash: string;
}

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

const isEmpty = (v: unknown) =>
  v === null || v === undefined || v === "" || (typeof v === "object" && Object.keys(v as object).length === 0);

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

export function buildServer(url: string, apiKey: string, props: Props): McpServer {
  const hero = new Hero(url, apiKey);
  const server = new McpServer({ name: "hero", version: "1.1.0" });
  const readOnly = { readOnlyHint: true, openWorldHint: false };

  server.registerTool(
    "status",
    { description: "Check the HERO connection: which company it reads from and who is signed in.", annotations: readOnly },
    () =>
      run(async () => {
        await hero.query("query { __typename }");
        const company = await hero.query("query { company { name } }").then(
          (d) => d.company?.name as string | undefined,
          () => undefined,
        );
        return { connected: true, company, user: props.user };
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
        "Explore the HERO data model, only needed before graphql_query. Without a type: all read queries and their arguments. With a type name: its fields (or input fields / enum values).",
      inputSchema: { type: z.string().max(200).optional().describe("Type name, e.g. ProjectMatch") },
      annotations: readOnly,
    },
    ({ type }) =>
      run(async () => {
        const schema = await hero.schema();
        if (!type)
          return {
            queries: (schema.root.fields ?? []).map((f) => ({
              name: f.name,
              returns: typeString(f.type),
              args: f.args.map((a) => `${a.name}: ${typeString(a.type)}`),
              description: f.description,
            })),
          };
        const t = schema.types.get(type.trim());
        if (!t || t.name === schema.root.name || t.name.startsWith("__"))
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

  return server;
}
