// A small in-memory HERO for the tests of the domain tools (logic.test.ts, failures.test.ts). No network:
// the tools only ever see ctx.hero.gql, and that is fakeHero().gql.
import { HeroError } from "../src/hero";

// ---------------------------------------------------------------------------------------------------
// The fake HERO.
//
// State is plain arrays (hero.s.documents, .times, .events …). Tests fill them with the helpers
// (hero.offer, hero.invoice, …) or by pushing rows. gql() looks at the query text: a mutation is recorded
// in hero.s.mutations and applied by MUTATIONS[name]; a query gets every root field it asks for from
// QUERIES. To extend: add a line to QUERIES (root field -> rows) or MUTATIONS (name -> effect). Rows carry
// more fields than a query selects, which no handler minds. An unknown mutation throws, so a tool that
// starts writing something new shows up here.
//
// Failures: hero.failNext(match, error, { after, times, since, applied }) makes matching calls throw;
// hero.respond(match, answer, { … }) makes them return something else (empty, partial). See below.
// ---------------------------------------------------------------------------------------------------
export type Row = Record<string, any>;

export const NOW = "2026-12-01T17:00:00Z"; // a Tuesday, 18:00 in Germany
export const TODAY = "2026-12-01";
export const berlinDay = (iso: string | Date) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
export const round = (x: number) => Math.round(x * 100) / 100;

export const MAX = { id: 11, user_id: 101, full_name: "Max Meister" };
export const EVA = { id: 12, user_id: 102, full_name: "Eva Gesell" };
export const OWNER = { id: 10, user_id: 100, full_name: "Chef Inhaber" }; // the owner of the HERO key

export const TYPE = { offer: 1, invoice: 2, invoice13b: 3, reversal: 4, confirmation: 5, delivery: 6, dunning: 7, generic: 8 };
export const DOCUMENT_TYPES = [
  { id: TYPE.offer, name: "Angebot - Briefpapier", base_type: "offer", is_active: true },
  { id: TYPE.invoice, name: "Rechnung - Briefpapier", base_type: "invoice", is_active: true },
  { id: TYPE.invoice13b, name: "Rechnung §13b - Briefpapier", base_type: "invoice", is_active: true },
  { id: TYPE.reversal, name: "Stornorechnung - Briefpapier", base_type: "reversal_invoice", is_active: true },
  { id: TYPE.confirmation, name: "Auftragsbestätigung - Briefpapier", base_type: "confirmation", is_active: true },
  { id: TYPE.delivery, name: "Lieferschein - Briefpapier", base_type: "delivery_note", is_active: true },
  { id: TYPE.dunning, name: "Mahnung - Briefpapier", base_type: "dunning", is_active: true },
  { id: TYPE.generic, name: "Allgemein - Briefpapier", base_type: "generic", is_active: true },
];
export const ARCHIVE_STEP = 90;

// What the real client (src/hero.ts) throws, word for word.
/** HERO answered with a GraphQL error. */
export const SERVER_ERROR = "HERO: Internal server error";
/** HTTP 429. */
export const RATE_LIMIT = "HERO is rate-limiting requests. Wait a minute and try again.";
/** A read that got no answer in time. */
export const TIMEOUT = "HERO did not answer in time. Try again, or ask for fewer items.";
/** A write whose answer never came (timeout, 502): it may or may not have arrived. */
export const UNSURE =
  "HERO did not answer, so it is unclear whether the change was made. Do not simply try again (that could create a duplicate): read the entry back first, and repeat only if it is missing.";

/** Which calls a failure or a canned answer applies to: a pattern in the query text, or any test of query and variables. */
export type Match = RegExp | ((query: string, variables: Row) => boolean);
export interface When {
  /** Let this many matching calls through first (default 0: the very next one). */
  after?: number;
  /** How many calls it applies to (default 1; Infinity = from then on). */
  times?: number;
  /** Only once a mutation of this name has been sent, e.g. "create_document" for the read-back after it. */
  since?: string;
  /** failNext on a mutation: HERO carried the write out and only the answer was lost (default false: nothing happened). */
  applied?: boolean;
}
/** Reads that several tools share and that look alike in the query text; told apart by the document types asked for. */
export const READ = {
  /** Any read at all (no mutation). */
  any: ((q) => !/^\s*mutation\b/.test(q)) as Match,
  /** Stornorechnungen, i.e. which invoices are cancelled (cancelledInvoices). */
  cancelled: ((_q, v) => Array.isArray(v.t) && v.t.includes(TYPE.reversal)) as Match,
  /** Mahnungen per invoice (reminders). */
  reminders: ((_q, v) => Array.isArray(v.t) && v.t.includes(TYPE.dunning)) as Match,
  /** Every invoice of the company (invoiceDocs: open invoices, revenue). */
  invoices: ((_q, v) => Array.isArray(v.t) && v.t.includes(TYPE.invoice)) as Match,
  /** The documents of one project (projectDocs: duplicate, partial and follow-up checks). */
  projectDocs: /customer_documents\(project_match_ids/ as Match,
  /** One document by its id (the first read of most document tools, and every read-back). */
  document: /customer_documents\(ids/ as Match,
};
// What HERO answers to the discovery query; ctx.cfg is built from it by the real discoverConfig.
export const DISCOVERY = {
  company: { id: 1, name: "Muster Bau", measures: [{ id: 1, name: "Projekt", short: "PRJ" }], partners: [OWNER, MAX, EVA] },
  user: { id: 100, email: "chef@example.com", partner: { id: OWNER.id, full_name: OWNER.full_name } },
  project_types: [{ id: 1, name: "Standard", is_default: true, is_active: true, project_status_steps: [
    { id: 80, name: "Angebot", status_code: 100, sort_order: 1, is_active: true, is_archiving: false },
    { id: ARCHIVE_STEP, name: "Archiv", status_code: 900, sort_order: 2, is_active: true, is_archiving: true },
  ] }],
  document_types: DOCUMENT_TYPES,
  all_document_types: DOCUMENT_TYPES,
  calendar_event_categories: [{ id: 1, name: "Baustelle" }],
  resources: [{ id: 1, name: "Transporter" }],
};

export function fakeHero() {
  const anna: Row = { id: 7, full_name: "Anna Muster", first_name: "Anna", last_name: "Muster", company_name: "", email: "anna@example.com", is_deleted: false, address: { street: "Hauptstr. 1", zipcode: "50667", city: "Köln" } };
  const s = {
    contacts: [anna] as Row[],
    projects: [{ id: 1, project_nr: "P-1", name: "Bad", type_id: 1, is_deleted: false, customer_id: 7, current_project_match_status: { name: "Angebot" } }] as Row[],
    documents: [] as Row[],
    services: [] as Row[], // { id, nr, name, unit_type, net_price_per_unit, vat_percent }
    articles: [] as Row[], // { product_id, nr, list_price, vat_percent, base_data: { name, unit_type } }
    events: [] as Row[], // calendar events: { id, title, start, end, partners: [{ id, full_name }], project_match_id? }
    jobs: [] as Row[], // { id, display_nr, title, status_code, status_name, start, end, partners }
    absences: [] as Row[], // { id, start, end, status, type, partner }
    holidays: [] as Row[], // { date, name }
    times: [] as Row[], // tracking times: { id, partner_id, start, end, status_code }
    receipts: [] as Row[], // { id, internalNumber, listStatus }
    tasks: [] as Row[],
    logbook: [] as Row[], // { id, target_id, custom_text }
    images: [] as Row[], // { file_upload_uuid, target_id }
    mutations: [] as { name: string; variables: Row }[],
    nextId: 500,
  };
  const rules: { match: Match; when: When; seen: number; used: number; error?: Error; answer?: unknown }[] = [];
  /** The rule that applies to this call, if any; counts the call against every rule it matches. */
  function ruleFor(query: string, variables: Row) {
    let hit: (typeof rules)[number] | undefined;
    for (const r of rules) {
      if (!(typeof r.match === "function" ? r.match(query, variables) : r.match.test(query))) continue;
      // the mutation being sent right now does not count as "since"
      if (r.when.since && !s.mutations.slice(0, /^\s*mutation\b/.test(query) ? -1 : undefined).some((m) => m.name === r.when.since)) continue;
      if (r.seen++ < (r.when.after ?? 0) || r.used >= (r.when.times ?? 1)) continue;
      if (!hit) { r.used++; hit = r; } else r.seen--; // one rule per call; the others wait for their turn
    }
    return hit;
  }

  /** A published document. `value` is its net total; `positionsNet` the sum of its positions (more than value = a discount). */
  function doc(type: string, value: number, more: Row = {}): Row {
    const id = more.id ?? s.nextId++;
    const { positionsNet = value, ref, items, byVat, ...rest } = more;
    const row = {
      id, nr: `${type === "offer" ? "AN" : type === "invoice" ? "RE" : "DOC"}-${id}`, type,
      document_type_id: (TYPE as Row)[type === "reversal_invoice" ? "reversal" : type] ?? TYPE.generic,
      value, vat: round(value * 0.19), date: TODAY, status_code: 100, status_name: "Erstellt", project_match_id: 1,
      contact: anna, file_upload: { uuid: `pdf-${id}`, filename: `${id}.pdf` },
      customer_document_booking: type === "invoice" ? { is_open: true, due_date: null, payments: [] as Row[] } : null,
      published_customer_document_draft: { data: {
        items: items ?? [{ type: "service", uid: `u${id}`, nr: "", name: "Bad sanieren", quantity: 1, unit_type: "Satz", net_price_per_unit: positionsNet, vat_percent: 19 }],
        totals: { net: positionsNet, byVat: byVat ?? [{ vat: 19, net: value }] },
        ...(ref ? { reference_document: { document_id: ref } } : {}),
      } },
      ...rest,
    };
    s.documents.push(row);
    return row;
  }
  const position = (nr: string, name: string, net: number) => ({ type: "product", uid: `p${s.nextId++}`, nr, name, quantity: 1, unit_type: "Satz", net_price_per_unit: net, vat_percent: 19 });
  const paid = (value: number, more: Row = {}) => ({ id: s.nextId++, value, invoice_discount_value: 0, paid_date: "2026-11-20", ...more });

  const QUERIES: Record<string, (q: string, v: Row) => unknown> = {
    customer_documents: (q, v) => {
      const list = s.documents.slice().sort((a, b) => b.id - a.id); // newest first
      if (/customer_documents\(ids/.test(q)) return list.filter((x) => v.i.includes(x.id));
      if (/customer_documents\(project_match_ids/.test(q)) return list.filter((x) => v.p.includes(x.project_match_id));
      return list.filter((x) => !v.t || v.t.includes(x.document_type_id)).slice(v.o ?? 0, (v.o ?? 0) + (v.n ?? 200));
    },
    project_match: (_q, v) => project(v.i),
    project_matches: (_q, v) => s.projects.filter((p) => (!v.i || v.i.includes(p.id)) && (v.c == null || p.customer_id === v.c)).map((p) => project(p.id)),
    project_types: () => DISCOVERY.project_types,
    // by id, or by search term (HERO's search is fuzzy; here: the term is part of name, company or e-mail)
    contacts: (_q, v) => s.contacts.filter((c) => (v.i ? v.i.includes(c.id) : !c.is_deleted && `${c.full_name} ${c.company_name} ${c.email}`.toLowerCase().includes(String(v.s ?? "").toLowerCase()))).map((c) => ({ ...c, project_matches: s.projects.filter((p) => p.customer_id === c.id) })),
    supply_services: () => s.services, // HERO's search is fuzzy: everything comes back, the tool must pick
    supply_product_versions: () => s.articles,
    calendar_events: (q, v) => (/project_match_id: \$p/.test(q) ? s.events.filter((e) => e.project_match_id === v.p) : s.events),
    field_service_jobs: (q, v) => (/contact_id/.test(q) ? s.jobs.filter((j) => j.customer?.id === v.c) : s.jobs),
    field_service_job: (_q, v) => s.jobs.find((j) => j.id === v.i) ?? null,
    absences: () => s.absences,
    holidays: () => s.holidays,
    tasks: (_q, v) => s.tasks.filter((t) => t.project_match_id === v.p),
    supply_texts: () => [
      { id: 757, type: "text", title: "Angebot - Einleitung HERO", text: "<p>{{Customer.title_full_name}},</p><p>vielen Dank für Ihre Anfrage.</p>" },
      { id: 758, type: "text", title: "Angebot - Abschluss HERO", text: "<p>Mit freundlichen Grüßen</p><p>{{Partner.full_name}}</p>" },
      { id: 172321, type: "text", title: "Hinweistext - VOB Teil B/C", text: "<p>Es gilt die VOB Teil B/C.</p>" },
      { id: 5173, type: "title", title: "Zwischentitel", text: "Zusatzleistungen" },
    ],
    // by employee and days (log_time, list_time), or all of one project (get_project)
    tracking_times: (_q, v) => s.times.filter((t) => (v.p != null ? t.project_match_id === v.p : (!v.u || v.u.includes(t.partner_id)) && berlinDay(t.start) >= v.s && berlinDay(t.start) <= v.e)),
    Receipt_Receipt: (_q, v) => s.receipts.find((r) => r.id === v.i) ?? null,
    // rows of s.receipts that carry receiptPositions are what list_receipts shows
    Receipt_Receipts: () => ({ totalCount: s.receipts.length, edges: s.receipts.map((node) => ({ node })) }),
    project_histories: (_q, v) => s.logbook.filter((l) => l.target_id === v.i).map((l) => ({ created: NOW, author_name: OWNER.full_name, custom_title: "Kommentar", custom_text: l.custom_text })),
  };
  function project(id: number) {
    const p = s.projects.find((x) => x.id === id);
    return p ? { ...p, customer: s.contacts.find((c) => c.id === p.customer_id) ?? null } : null;
  }

  const MUTATIONS: Record<string, (v: Row) => unknown> = {
    // The document builder: positions typed in, copied from another document or taken from the catalogue;
    // a document discount; the net total is the positions less the discount, VAT per position.
    create_document: ({ i, a }) => {
      const base = DOCUMENT_TYPES.find((t) => t.id === i.document_type_id)!.base_type;
      const items: Row[] = [];
      let discount = (net: number) => net;
      let ref: number | undefined;
      for (const action of a as Row[]) {
        const p = action.add_product_position;
        if (p) items.push({ type: "product", uid: `p${s.nextId++}`, nr: p.nr ?? "", name: p.name, quantity: p.quantity, unit_type: p.unit_type, net_price_per_unit: p.net_price, vat_percent: p.vat_percent });
        const copy = action.add_positions_from_document;
        if (copy) for (const x of s.documents.find((d) => d.id === copy.documentId)!.published_customer_document_draft.data.items) if (copy.selectedPositions.includes(x.uid)) items.push({ ...x, uid: `p${s.nextId++}` });
        const service = action.add_existing_service && s.services.find((x) => x.id === action.add_existing_service.supplyServiceId);
        if (service) items.push({ type: "service", uid: `p${s.nextId++}`, nr: service.nr, name: service.name, quantity: action.add_existing_service.quantity, unit_type: service.unit_type, net_price_per_unit: service.net_price_per_unit, vat_percent: service.vat_percent });
        const d = action.set_document_discount;
        if (d) discount = (net) => (d.valueType === "FLAT" ? net - d.value : net * (1 - d.value / 100));
        if (action.set_reference_documents) ref = action.set_reference_documents.referenceDocumentIds[0];
      }
      const positionsNet = round(items.reduce((sum, x) => sum + x.quantity * x.net_price_per_unit, 0));
      const value = round(discount(positionsNet));
      const vat = round(items.reduce((sum, x) => sum + (x.quantity * x.net_price_per_unit * x.vat_percent) / 100, 0) * (positionsNet ? value / positionsNet : 1));
      const made = doc(base, value, { document_type_id: i.document_type_id, project_match_id: i.project_match_id, vat, date: new Date().toISOString().slice(0, 10) /* HERO dates documents in UTC */, positionsNet, items, ref });
      return { customer_document_id: made.id };
    },
    create_payment: ({ d, p }) => {
      const invoice = s.documents.find((x) => x.id === d)!;
      const b = invoice.customer_document_booking;
      b.payments.push({ id: s.nextId++, invoice_discount_value: 0, ...p });
      b.is_open = b.payments.reduce((sum: number, x: Row) => sum + x.value + x.invoice_discount_value, 0) < invoice.value + invoice.vat - 0.005;
      return { id: s.nextId, nr: "Z-1" };
    },
    update_tracking_time: ({ t }) => {
      const old = s.times.find((x) => x.id === t.id);
      if (old) return Object.assign(old, t);
      const row = { id: s.nextId++, status_code: 100, ...t };
      s.times.push(row);
      const who = DISCOVERY.company.partners.find((x) => x.id === row.partner_id) ?? null;
      return { ...row, duration_in_seconds: (new Date(row.end).getTime() - new Date(row.start).getTime()) / 1000, partner: who };
    },
    update_contact: ({ c }) => {
      const contact = s.contacts.find((x) => x.id === c.id)!;
      // Like HERO: every change of the address leaves a further address record at the contact.
      if (c.address) (contact.customer_addresses ??= []).push({ id: s.nextId++, is_deleted: false, address: { ...c.address } });
      return Object.assign(contact, c);
    },
    update_customer_address: ({ a }) => {
      for (const c of s.contacts) for (const x of c.customer_addresses ?? []) if (x.id === a.id) Object.assign(x, a);
      return { id: a.id };
    },
    create_contact: ({ c }) => {
      const id = s.nextId++;
      const row = { id, nr: `K-${id}`, first_name: "", company_name: "", email: null, is_deleted: false, ...c, full_name: `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim(), address_id: c.address ? s.nextId++ : null };
      s.contacts.push(row);
      return row;
    },
    create_project_match: ({ pm }) => {
      const id = s.nextId++;
      const row = { id, project_nr: `P-${id}`, type_id: 1, is_deleted: false, ...pm, address: s.contacts.find((c) => c.id === pm.customer_id)?.address ?? null, current_project_match_status: { name: "Angebot" } };
      s.projects.push(row);
      return row;
    },
    add_logbook_entry: ({ l }) => {
      const row = { id: s.nextId++, created: NOW, custom_title: "Kommentar", ...l };
      s.logbook.push(row);
      return row;
    },
    upload_image: ({ u, t }) => {
      s.images.push({ file_upload_uuid: u, target_id: t });
      return { id: s.nextId++ };
    },
    transition_customer_document_status: ({ d, t }) => {
      const to = ({ PUBLISHED: [100, "Erstellt"], SENT: [200, "Versendet"], WON: [300, "Angenommen"], REJECTED: [400, "Abgelehnt"] } as Row)[t];
      return Object.assign(s.documents.find((x) => x.id === d)!, { status_code: to[0], status_name: to[1] });
    },
    create_calendar_event: ({ e }) => {
      const row = { id: s.nextId++, ...e, category: DISCOVERY.calendar_event_categories.find((c) => c.id === e.category_id) ?? null, partners: DISCOVERY.company.partners.filter((p) => (e.partner_ids ?? []).includes(p.id)) };
      s.events.push(row);
      return row;
    },
    create_field_service_job: ({ j }) => {
      const id = s.nextId++;
      const row = { id, display_nr: `A-${id}`, status_name: j.status_code === 100 ? "Zugewiesen" : "Offen", ...j, customer: s.contacts.find((c) => c.id === j.customer_id) ?? null, partners: DISCOVERY.company.partners.filter((p) => (j.partners ?? []).includes(p.id)) };
      s.jobs.push(row);
      return { id };
    },
    update_project_match: ({ p }) => Object.assign(s.projects.find((x) => x.id === p.id)!, { is_deleted: p.current_project_match_status?.step_id === ARCHIVE_STEP }),
    // with an id: a change (delete_record); without: a new task (add_task)
    update_task: ({ t }) => {
      if (t.id) return { id: t.id };
      const row = { id: s.nextId++, project_match_id: t.target_project_match_id, ...t };
      s.tasks.push(row);
      return row;
    },
    update_calendar_event: ({ e }) => ({ id: e.id }),
    delete_document: ({ d }) => Object.assign(s.documents.find((x) => x.id === d)!, { status_code: 1000, status_name: "Gelöscht" }),
    Receipt_DeleteReceipt: ({ i }) => ({ id: i, number: s.receipts.find((r) => r.id === i)?.internalNumber }),
  };

  return {
    s,
    anna,
    doc,
    position,
    paid,
    /** An offer the customer has accepted (what an invoice needs); `open` is one that is only written. */
    offer: (value: number, more: Row = {}) => doc("offer", value, { status_code: 300, status_name: "Angenommen", ...more }),
    openOffer: (value: number, more: Row = {}) => doc("offer", value, more),
    invoice: (value: number, more: Row = {}) => doc("invoice", value, more),
    /** An Abschlagsrechnung as create_partial_invoice writes it. */
    partial: (value: number, offerId: number, more: Row = {}) => doc("invoice", value, { ref: offerId, items: [position("ABSCHLAG", "1. Abschlagsrechnung", value)], ...more }),
    /** The Stornorechnung that cancels this invoice. */
    cancel: (invoice: Row) => doc("reversal_invoice", invoice.value, { ref: invoice.id, nr: `ST-${invoice.id}` }),
    /** The variables of every mutation of that name the tools sent. */
    sent: (name: string) => s.mutations.filter((m) => m.name === name).map((m) => m.variables),
    /**
     * Makes HERO fail: the next call that matches throws `error` (a text becomes the client's HeroError).
     * A failing mutation still counts as sent (hero.sent); it changes nothing unless `applied` says HERO
     * carried it out and only the answer got lost.
     *   hero.failNext(/create_payment/, UNSURE)                          the payment itself
     *   hero.failNext(READ.document, SERVER_ERROR, { since: "create_document", times: Infinity })   every read-back
     *   hero.failNext(/update_project_match/, SERVER_ERROR, { after: 1 })  the second project
     */
    failNext(match: Match, error: string | Error = SERVER_ERROR, when: When = {}) {
      rules.push({ match, when, seen: 0, used: 0, error: typeof error === "string" ? new HeroError(error) : error });
    },
    /**
     * Makes HERO answer something else: `answer` is the whole data of the call ({ customer_documents: [] }
     * for "nothing found"), or a function of what the fake would have answered (to drop or change a part).
     * A mutation answered this way is recorded as sent but NOT carried out (HERO ignoring a write).
     */
    respond(match: Match, answer: Row | ((data: Row) => Row), when: When = {}) {
      rules.push({ match, when, seen: 0, used: 0, answer });
    },
    async gql(query: string, variables: Row = {}): Promise<any> {
      const mutation = /^\s*mutation[^{]*\{\s*(\w+)/.exec(query)?.[1];
      if (mutation) s.mutations.push({ name: mutation, variables });
      const rule = ruleFor(query, variables);
      if (rule?.error && !(mutation && rule.when.applied)) throw rule.error;
      if (rule && !rule.error && typeof rule.answer !== "function") return rule.answer;
      const data = (): Row => {
        if (mutation) {
          if (!MUTATIONS[mutation]) throw new Error(`fake HERO: unknown mutation ${mutation}`);
          return { [mutation]: MUTATIONS[mutation](variables) };
        }
        if (/all_document_types/.test(query)) return DISCOVERY;
        const out: Row = {};
        for (const [field, rows] of Object.entries(QUERIES)) if (new RegExp(`(^|[^\\w])${field}(\\(|\\s*\\{)`).test(query)) out[field] = rows(query, variables);
        return out;
      };
      // A function sees what the fake would have answered; for a mutation that means the write is carried out too.
      if (rule && !rule.error) return (rule.answer as (d: Row) => Row)(data());
      const out = data();
      if (rule?.error) throw rule.error; // applied: the write happened, the answer is lost
      return out;
    },
  };
}
export type Fake = ReturnType<typeof fakeHero>;
