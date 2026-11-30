// A small executable stand-in for HERO's GraphQL API, including mutations the server must never call.
import { buildSchema, graphql } from "graphql";

export const HERO = "https://hero.test/graphql";
export const KEY = "hero-key";
/** A colleague's own HERO API key, as used for signing in without an access code. */
export const OWN_KEY = "ac_own-hero-key-0123456789abcdef";
/** A valid HERO key, but of another company. */
export const FOREIGN_KEY = "ac_foreign-hero-key-0123456789abc";
/** The HERO key of a second company on the same server (secret HERO_API_KEY_WERNER_BAU). */
export const SECOND_KEY = "hero-key-werner-bau";

export interface FakeState {
  calls: { url: string; auth: string | null; redirect: string | undefined; query: string; variables: Record<string, unknown> }[];
  mutated: boolean;
  /** When set and it returns a response, HERO answers this request with it instead. */
  respond?: (body: { query: string; variables?: Record<string, unknown> }) => Response | undefined;
}

export const newState = (): FakeState => ({ calls: [], mutated: false });

const schema = buildSchema(`
  type Query {
    contacts(ids: [Int], search: String, first: Int, offset: Int): [Contact]
    project_matches(ids: [Int], search: String, status_code: Int, first: Int, last: Int, offset: Int): [ProjectMatch]
    customer_documents(ids: [Int], project_match_ids: [Int], first: Int, offset: Int): [CustomerDocument]
    calendar_events(start: String, end: String, project_match_id: Int, first: Int): [CalendarEvent]
    supply_product_versions(search: String, first: Int, offset: Int): [Product]
    supply_services(search: String, first: Int): [Service]
    company: Company
    user: User
    project_match(project_match_id: Int): ProjectMatch
    project_types: [ProjectType]
  }
  type User { email: String }
  type Step { id: Int status_code: Int is_archiving: Boolean }
  type ProjectType { id: Int project_status_steps: [Step] }
  input StatusInput { step_id: Int status_code: Int }
  input ProjectMatchInput { id: Int name: String is_deleted: Boolean current_project_match_status: StatusInput }
  type Mutation {
    create_contact(contact: ContactInput): Contact
    update_contact(contact: ContactInput): Contact
    update_project(id: Int!, is_deleted: Boolean): ProjectMatch
    update_project_match(project_match: ProjectMatchInput): ProjectMatch
    update_tracking_time(tracking_time: TrackingTimeInput): Boolean
    delete_contact(id: Int): Boolean
    delete_company_account(password: String!): Boolean
    add_logbook_entry(logbook_entry: LogbookEntryInput): History
  }
  input AddressInput { city: String zipcode: String }
  input TrackingTimeInput { id: Int status_code: Int }
  input ContactInput { id: Int last_name: String is_deleted: Boolean address: AddressInput }
  enum HistoryTargetEnum { project_match field_service_job }
  input LogbookEntryInput { custom_text: String! target: HistoryTargetEnum target_id: Int }
  type Address { street: String city: String zipcode: String }
  type Contact { id: Int broken: String is_deleted: Boolean nr: String first_name: String last_name: String company_name: String email: String phone_home: String address: Address }
  type Measure { short: String name: String }
  type Status { status_code: Int name: String }
  type FileUpload { url: String filename: String temporary_url: String }
  type CustomerDocument { id: Int type: String nr: String value: Float created: String file_upload: FileUpload }
  type History { custom_title: String custom_text: String created: String }
  type ProjectMatch {
    id: Int project_nr: String measure: Measure customer: Contact contact: Contact address: Address
    current_project_match_status: Status customer_documents: [CustomerDocument] histories: [History] is_deleted: Boolean type_id: Int
    secret(level: Int!): String
  }
  type CalendarEvent { id: Int title: String start: String }
  type ProductBaseData { name: String manufacturer: String }
  type Product { product_id: String nr: String base_price: Float base_data: ProductBaseData }
  type Service { id: Int name: String description: String }
  type Company { id: Int name: String }
`);

const anna = { id: 7, nr: "K-7", first_name: "Anna", last_name: "Muster", company_name: "", phone_home: null, email: "anna@example.com", address: { street: "Hauptstr. 1", city: "Köln", zipcode: "50667" } };
const docs = [{ id: 1, type: "invoice", nr: "R-1", value: 1190, created: "2026-01-02", file_upload: { url: "https://files.test/r1.pdf", filename: "r1.pdf", temporary_url: "https://public.test/r1.pdf?sig=x" } }];
const projects = [1, 2, 3].map((i) => ({
  id: i,
  project_nr: `P-${i}`,
  measure: { short: "SAN", name: "Sanitär" },
  customer: anna,
  address: anna.address,
  current_project_match_status: { status_code: 100, name: "Angebot" },
  customer_documents: docs,
  histories: [{ custom_title: "Anruf", custom_text: "Kunde ruft zurück", created: "2026-01-03" }],
  secret: () => "never selected",
}));

// Like HERO: "last" counts from the newest entry, newest first; offset skips from that end.
const page = <T>(items: T[], a: { first?: number; last?: number; offset?: number }) =>
  a.last !== undefined ? [...items].reverse().slice(a.offset ?? 0, (a.offset ?? 0) + a.last) : items.slice(a.offset ?? 0, (a.offset ?? 0) + (a.first ?? items.length));

const root = (state: FakeState) => ({
  contacts: (a: any) => page([anna].filter((c) => (!a.ids || a.ids.includes(c.id)) && (!a.search || c.last_name.includes(a.search))), a),
  project_matches: (a: any) => page(projects.filter((p) => !a.ids || a.ids.includes(p.id)), a),
  customer_documents: (a: any) => page(docs, a),
  calendar_events: (a: any) => page([1, 2, 3, 4].map((i) => ({ id: i, title: `Termin ${i}`, start: `2026-02-0${i}` })), a),
  supply_product_versions: (a: any) => page([{ product_id: "Ab1", nr: "303", base_price: 2.5, base_data: { name: "Rohr", manufacturer: "" } }], a),
  // 200 long entries: more than one answer may hold.
  supply_services: (a: any) =>
    page(Array.from({ length: 200 }, (_, i) => ({ id: i + 1, name: `Leistung ${i + 1}`, description: `<div>Montage&nbsp;inkl.</div><div>${"x".repeat(1000)}</div>` })), a),
  company: (_: unknown, ctx: any) => (ctx?.foreign ? { id: 99, name: "Fremde Firma" } : ctx?.second ? { id: 2, name: "Werner Bau GmbH" } : { id: 1, name: "Muster Bau GmbH" }),
  user: () => ({ email: "ben@muster-bau.test" }),
  project_match: () => ({ id: 2, type_id: 5 }),
  project_types: () => [{ id: 5, project_status_steps: [{ id: 50, status_code: 201, is_archiving: false }, { id: 59, status_code: 2100, is_archiving: true }] }],
  // Like HERO: is_deleted itself is ignored; the archiving status step is what deletes a project.
  update_project_match: (a: any) => ((state.mutated = true), { id: a.project_match.id, is_deleted: a.project_match.current_project_match_status?.step_id === 59 }),
  // Like HERO: the write happens, then one field of the answer fails ("Internal server error" at [create_contact, broken]).
  create_contact: (a: any) => ((state.mutated = true), { ...a.contact, id: 99, broken: () => { throw new Error("Internal server error"); } }),
  update_contact: (a: any) => ((state.mutated = true), { ...anna, ...a.contact }),
  // Like HERO: a project's is_deleted is accepted but ignored.
  update_project: (a: any) => ((state.mutated = true), { ...projects[0], id: a.id, is_deleted: false }),
  delete_contact: () => ((state.mutated = true), true),
  delete_company_account: () => ((state.mutated = true), true),
  add_logbook_entry: (a: any) => ((state.mutated = true), { custom_title: "Kommentar", custom_text: a.logbook_entry.custom_text, created: "2026-11-30" }),
});

export function fakeHero(state: FakeState) {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const req = new Request(input, init);
    if (req.url !== HERO) return new Response("not reachable", { status: 599 });
    const body = (await req.json()) as { query: string; variables?: Record<string, unknown> };
    state.calls.push({ url: req.url, auth: req.headers.get("Authorization"), redirect: init?.redirect, query: body.query, variables: body.variables ?? {} });
    const instead = state.respond?.(body);
    if (instead) return instead;
    if (![`Bearer ${KEY}`, `Bearer ${OWN_KEY}`, `Bearer ${FOREIGN_KEY}`, `Bearer ${SECOND_KEY}`].includes(req.headers.get("Authorization") ?? "")) return new Response("unauthorized", { status: 401 });
    const result = await graphql({ schema, source: body.query, variableValues: body.variables, rootValue: root(state), contextValue: { foreign: req.headers.get("Authorization") === `Bearer ${FOREIGN_KEY}`, second: req.headers.get("Authorization") === `Bearer ${SECOND_KEY}` } });
    return Response.json(result);
  };
}
