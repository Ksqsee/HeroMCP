// Minimal read-only client for the HERO Software GraphQL API.
import { Kind, parse, visit, type TypeNode } from "graphql";

export class HeroError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

/** A mistake in the tool call that the caller can fix. */
export class InputError extends Error {}

export interface TypeRef {
  kind: string;
  name: string | null;
  ofType: TypeRef | null;
}

interface InputValue {
  name: string;
  description?: string | null;
  type: TypeRef;
}

interface FieldDef extends InputValue {
  isDeprecated?: boolean;
  deprecationReason?: string | null;
  args: InputValue[];
}

export interface TypeDef {
  name: string;
  kind: string;
  description?: string | null;
  fields: FieldDef[] | null;
  inputFields: InputValue[] | null;
  enumValues: { name: string }[] | null;
}

export interface Schema {
  root: TypeDef;
  /** HERO's write operations; only the write tools look at these. */
  mutation?: TypeDef;
  types: Map<string, TypeDef>;
}

/** Nested objects to include in a selection. Scalar fields are always included. */
export type Spec = { [field: string]: Spec };

const TYPE_REF = "kind name ofType { kind name ofType { kind name ofType { kind name ofType { kind name } } } }";
const INTROSPECTION = `query {
  __schema {
    queryType { name }
    mutationType { name }
    types {
      name kind description
      fields(includeDeprecated: true) { name description isDeprecated deprecationReason args { name description type { ${TYPE_REF} } } type { ${TYPE_REF} } }
      inputFields { name description type { ${TYPE_REF} } }
      enumValues { name }
    }
  }
}`;

const UNSURE =
  "HERO did not answer, so it is unclear whether the change was made. Do not simply try again (that could create a duplicate): read the entry back first, and repeat only if it is missing.";
const SCHEMA_TTL_MS = 10 * 60_000;
const TIMEOUT_MS = 30_000;
let schemaCache: { url: string; at: number; schema: Schema } | undefined;

function operations(source: string) {
  let doc;
  try {
    doc = parse(source);
  } catch (e) {
    throw new InputError(`Invalid GraphQL: ${(e as Error).message}`);
  }
  return doc.definitions.filter((d) => d.kind !== Kind.FRAGMENT_DEFINITION);
}

/**
 * Throw unless the document only reads. Every read request passes through here, so reading
 * tools (graphql_query included) can never change anything; writes go through Hero.mutate.
 */
export function assertReadOnly(source: string): void {
  for (const def of operations(source))
    if (!(def.kind === Kind.OPERATION_DEFINITION && def.operation === "query"))
      throw new InputError("Only read queries are allowed here. Changes go through hero_write or hero_delete, if this login has them (see status).");
}

// Fields that hand out access rather than information: public file links valid for days, tokens,
// calendar feed addresses. And HR data (absences with their reason, wages) that the everyday tools
// do not show: only for admins.
const NEVER = new Set(["temporary_url", "token", "webcal_url", "calendar_url", "share_link", "share_links"]);
// histories: the company-wide log of who did what (the project's own logbook is project_histories and stays readable).
const ADMIN_ONLY = new Set(["absences", "Absence_Absences", "Absence_Absence", "WageGroup_WageGroups", "wage_groups", "webhooks", "partner_birthdays", "wagePerHour", "wageCostPrice", "adminPermissions", "histories", "acl", "last_login", "notifications", "unreadNotifications", "base_price", "wage_costs", "wage_base"]);
/** Throw when a read query asks for fields this role must not get. */
export function assertAllowedFields(source: string, admin: boolean): void {
  let bad: string | undefined;
  visit(parse(source), {
    Argument(node) {
      // what was deleted is for those who may delete
      if (!admin && /^(show_?deleted|showDeleted|is_deleted)$/i.test(node.name.value) && !(node.value.kind === Kind.BOOLEAN && node.value.value === false)) bad ??= node.name.value;
    },
    Field(node) {
      const n = node.name.value;
      // by name pattern too, so that HERO's other and future absence and wage fields are covered
      if (NEVER.has(n) || (!admin && (ADMIN_ONLY.has(n) || /absen|wage|salary|birth/i.test(n)))) bad ??= n;
    },
  });
  if (bad) throw new InputError(NEVER.has(bad) ? `"${bad}" hands out public links or access tokens and is not available here. For a file use download_document.` : `"${bad}" (absences, wages, purchase prices, permissions, the company log, deleted records) can only be read with the admin role.`);
}

/** Throw unless the document is exactly one mutation calling exactly one HERO operation. */
function assertSingleMutation(source: string): void {
  const ops = operations(source);
  const op = ops[0];
  if (ops.length !== 1 || op.kind !== Kind.OPERATION_DEFINITION || op.operation !== "mutation" || op.selectionSet.selections.length !== 1)
    throw new InputError("A write must be exactly one mutation.");
}

export function namedType(ref: TypeRef): string {
  let r: TypeRef | null = ref;
  while (r && !r.name) r = r.ofType;
  return r?.name ?? "";
}

/** GraphQL type notation, e.g. "[Int!]!". */
export function typeString(ref: TypeRef): string {
  if (ref.kind === "NON_NULL") return `${typeString(ref.ofType!)}!`;
  if (ref.kind === "LIST") return `[${typeString(ref.ofType!)}]`;
  return ref.name ?? "";
}

export class Hero {
  constructor(
    readonly url: string,
    private apiKey: string,
  ) {}

  query(query: string, variables: Record<string, unknown> = {}): Promise<Record<string, any>> {
    assertReadOnly(query);
    return this.send(query, variables);
  }

  /** Writes: callers decide which mutations a person may run; this only enforces one at a time. */
  mutate(query: string, variables: Record<string, unknown> = {}): Promise<Record<string, any>> {
    assertSingleMutation(query);
    return this.send(query, variables, true);
  }

  /** For the domain tools: runs a document as a read or as a single write, whichever it is. */
  gql(query: string, variables: Record<string, unknown> = {}): Promise<Record<string, any>> {
    const op = operations(query)[0];
    const write = op?.kind === Kind.OPERATION_DEFINITION && op.operation === "mutation";
    return write ? this.mutate(query, variables) : this.query(query, variables);
  }

  /**
   * HERO's REST upload: returns the uuid of a temporary upload, which upload_image, upload_document,
   * associate_file_uploads and Receipt_CreateReceipt then take. (Not in HERO's public docs; their own
   * schema descriptions refer to "the REST upload endpoint".)
   */
  async upload(blob: Blob, filename: string): Promise<string> {
    const form = new FormData();
    form.set("file", blob, filename);
    const resp = await fetch(`${new URL(this.url).origin}/app/v8/FileUploads/upload`, {
      method: "POST",
      redirect: "manual",
      headers: { Authorization: `Bearer ${this.apiKey}`, Accept: "application/json" },
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS * 2),
    }).catch(() => {
      throw new HeroError("HERO did not take the upload (no answer). Try again.");
    });
    const data = (await resp.json().catch(() => ({}))) as { status?: string; data?: { uuid?: string } };
    if (!resp.ok || data.status !== "success" || !data.data?.uuid) throw new HeroError(`HERO refused the upload (HTTP ${resp.status}).`, resp.status);
    return data.data.uuid;
  }

  private async send(query: string, variables: Record<string, unknown>, write = false): Promise<Record<string, any>> {
    let resp: Response;
    try {
      resp = await fetch(this.url, {
        method: "POST",
        redirect: "manual", // following a redirect would send the API key (which can also write) elsewhere
        headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      const timedOut = (e as Error).name === "TimeoutError";
      // A write may have arrived although its answer did not: trying again blindly would create a duplicate.
      if (write) throw new HeroError(UNSURE);
      throw new HeroError(timedOut ? "HERO did not answer in time. Try again, or ask for fewer items." : "HERO is not reachable right now. Try again shortly.");
    }
    if (resp.status === 429) throw new HeroError("HERO is rate-limiting requests. Wait a minute and try again.", 429);
    if (resp.status === 401 || resp.status === 403) throw new HeroError("HERO rejected the API key (check HERO_API_KEY).", resp.status);
    // A gateway error (502, 504) on a write says nothing about whether HERO carried it out.
    if (write && resp.status >= 500) throw new HeroError(UNSURE, resp.status);
    if (!resp.ok) throw new HeroError(`HERO HTTP ${resp.status}: ${(await resp.text()).slice(0, 300)}`, resp.status);
    const body = (await resp.json()) as { data?: Record<string, any>; errors?: { message: string; path?: (string | number)[]; extensions?: { validation?: unknown } }[] };
    if (body.errors?.length) {
      // HERO fails on some single fields ("Internal server error" at path [operation, field]). The rest of the
      // answer is valid then, and above all a write has already happened: report it as done, with a warning,
      // instead of as failed (which would make Claude try again and create a duplicate).
      const fieldOnly = body.data && Object.values(body.data).some((v) => v != null) && body.errors.every((e) => (e.path?.length ?? 0) > 1);
      // HERO puts what exactly is wrong (which field, which rule) into extensions.validation: pass it on.
      const say = (e: (typeof body.errors)[number]) => {
        const v = e.extensions?.validation;
        const detail = v && typeof v === "object" && Object.keys(v).length ? ` (${JSON.stringify(v).slice(0, 500)})` : "";
        return e.message.includes("Found the following errors") ? e.message : e.message + detail;
      };
      if (!fieldOnly) throw new HeroError(`HERO: ${body.errors.map(say).join("; ")}`);
      return { ...body.data, _warnings: body.errors.map((e) => `HERO could not give ${e.path!.slice(1).join(".")}: ${e.message}`) };
    }
    return body.data ?? {};
  }

  async schema(): Promise<Schema> {
    if (schemaCache && schemaCache.url === this.url && Date.now() - schemaCache.at < SCHEMA_TTL_MS) return schemaCache.schema;
    const data = await this.query(INTROSPECTION);
    const types = new Map<string, TypeDef>((data.__schema.types as TypeDef[]).map((t) => [t.name, t]));
    // Deprecated operations still work (and some, like create_calendar_event, are the only way to do a thing), so
    // they stay, marked; deprecated fields of other types are dropped: several are broken ("invalid type").
    const roots = new Set([data.__schema.queryType.name, data.__schema.mutationType?.name]);
    for (const t of types.values()) {
      if (!t.fields) continue;
      if (roots.has(t.name)) {
        for (const f of t.fields) if (f.isDeprecated) f.description = `[deprecated: ${f.deprecationReason ?? "no reason given"}] ${f.description ?? ""}`.trim();
      } else t.fields = t.fields.filter((f) => !f.isDeprecated);
    }
    const root = types.get(data.__schema.queryType.name);
    if (!root) throw new HeroError("HERO schema has no query type.");
    const mutation = data.__schema.mutationType ? types.get(data.__schema.mutationType.name) : undefined;
    const schema = { root, mutation, types };
    schemaCache = { url: this.url, at: Date.now(), schema };
    return schema;
  }
}

export type Op = "query" | "mutation";

export function rootField(schema: Schema, name: string, op: Op = "query"): FieldDef {
  const field = (op === "query" ? schema.root : schema.mutation)?.fields?.find((f) => f.name === name);
  if (!field) throw new InputError(`HERO has no ${op} "${name}". Call describe_schema to see what exists.`);
  return field;
}

const isLeaf = (schema: Schema, ref: TypeRef) => {
  const kind = schema.types.get(namedType(ref))?.kind;
  return kind === "SCALAR" || kind === "ENUM";
};

/** All scalar fields of a type, plus the nested objects named in spec (unknown names are skipped). */
export function selection(schema: Schema, typeName: string, spec: Spec = {}): string {
  const parts: string[] = [];
  for (const f of schema.types.get(typeName)?.fields ?? []) {
    if (f.args.some((a) => a.type.kind === "NON_NULL")) continue;
    if (NEVER.has(f.name)) continue; // public links and tokens are never asked for
    if (isLeaf(schema, f.type)) parts.push(f.name);
    else if (spec[f.name]) {
      const sub = selection(schema, namedType(f.type), spec[f.name]);
      if (sub) parts.push(`${f.name} { ${sub} }`);
    }
  }
  return parts.join(" ");
}

// Models often send numbers as strings or one item instead of a list; GraphQL is strict about both.
// Input objects are followed field by field, so this also holds inside nested write inputs.
function coerce(schema: Schema, ref: TypeRef, value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (ref.kind === "NON_NULL") return coerce(schema, ref.ofType!, value);
  if (ref.kind === "LIST") return (Array.isArray(value) ? value : [value]).map((v) => coerce(schema, ref.ofType!, v));
  // "1.250" is left alone: 1250 in German notation or 1.25? HERO then rejects the text instead of a guess being saved.
  if ((ref.name === "Int" || ref.name === "Float") && typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value)) && !/^\d{1,3}(\.\d{3})+$/.test(value.trim()))
    return Number(value);
  const input = ref.name ? schema.types.get(ref.name) : undefined;
  if (input?.kind === "INPUT_OBJECT" && typeof value === "object" && !Array.isArray(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const f = input.inputFields?.find((x) => x.name === k);
      if (!f) throw new InputError(`${ref.name} has no field "${k}". Fields: ${input.inputFields?.map((x) => x.name).join(", ")}`);
      out[k] = coerce(schema, f.type, v);
    }
    return out;
  }
  return value;
}

/** Variables of a hand-written query, made to fit the types it declares (numbers sent as text, one item for a list). */
export function coerceVariables(schema: Schema, source: string, variables: Record<string, unknown>): Record<string, unknown> {
  const toRef = (t: TypeNode): TypeRef =>
    t.kind === Kind.NON_NULL_TYPE
      ? { kind: "NON_NULL", name: null, ofType: toRef(t.type) }
      : t.kind === Kind.LIST_TYPE
        ? { kind: "LIST", name: null, ofType: toRef(t.type) }
        : { kind: schema.types.get(t.name.value)?.kind ?? "SCALAR", name: t.name.value, ofType: null };
  const out = { ...variables };
  for (const op of operations(source))
    if (op.kind === Kind.OPERATION_DEFINITION)
      for (const v of op.variableDefinitions ?? []) {
        const name = v.variable.name.value;
        if (name in out) out[name] = coerce(schema, toRef(v.type), out[name]);
      }
  return out;
}

/** Build an operation on one root field. Argument values travel as variables, never inside the query text. */
export function buildQuery(schema: Schema, fieldName: string, args: Record<string, unknown>, spec: Spec = {}, op: Op = "query") {
  const field = rootField(schema, fieldName, op);
  const decls: string[] = [];
  const uses: string[] = [];
  const variables: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(args)) {
    if (value === undefined) continue;
    const arg = field.args.find((a) => a.name === name);
    if (!arg)
      throw new InputError(
        `"${fieldName}" has no argument "${name}". Available: ${field.args.map((a) => `${a.name}: ${typeString(a.type)}`).join(", ") || "none"}`,
      );
    decls.push(`$${name}: ${typeString(arg.type)}`);
    uses.push(`${name}: $${name}`);
    variables[name] = coerce(schema, arg.type, value);
  }
  const missing = field.args.filter((a) => a.type.kind === "NON_NULL" && args[a.name] === undefined);
  if (missing.length) throw new InputError(`"${fieldName}" needs: ${missing.map((a) => `${a.name}: ${typeString(a.type)}`).join(", ")}`);
  const sel = isLeaf(schema, field.type) ? "" : ` { ${selection(schema, namedType(field.type), spec) || "__typename"} }`;
  const query = `${op}${decls.length ? `(${decls.join(", ")})` : ""} { ${fieldName}${uses.length ? `(${uses.join(", ")})` : ""}${sel} }`;
  return { query, variables };
}

/** The first of the candidate argument names that the root field accepts. */
export function argName(schema: Schema, fieldName: string, candidates: string[]): string | undefined {
  const names = new Set(rootField(schema, fieldName).args.map((a) => a.name));
  return candidates.find((c) => names.has(c));
}
