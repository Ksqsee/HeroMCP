// Rules of the domain tools that protect money and data, each played through against a small in-memory
// HERO. No network: the tools only ever see ctx.hero.gql, and that is the fake below.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogItem, defaultPartner, discoverConfig, domainTools, employee, positionActions } from "../src/domain";

// ---------------------------------------------------------------------------------------------------
// The fake HERO.
//
// State is plain arrays (hero.s.documents, .times, .events …). Tests fill them with the helpers
// (hero.offer, hero.invoice, …) or by pushing rows. gql() looks at the query text: a mutation is recorded
// in hero.s.mutations and applied by MUTATIONS[name]; a query gets every root field it asks for from
// QUERIES. To extend: add a line to QUERIES (root field -> rows) or MUTATIONS (name -> effect). Rows carry
// more fields than a query selects, which no handler minds. An unknown mutation throws, so a tool that
// starts writing something new shows up here.
// ---------------------------------------------------------------------------------------------------
type Row = Record<string, any>;

const NOW = "2026-12-01T17:00:00Z"; // a Tuesday, 18:00 in Germany
const TODAY = "2026-12-01";
const berlinDay = (iso: string | Date) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
const round = (x: number) => Math.round(x * 100) / 100;

const MAX = { id: 11, user_id: 101, full_name: "Max Meister" };
const EVA = { id: 12, user_id: 102, full_name: "Eva Gesell" };
const OWNER = { id: 10, user_id: 100, full_name: "Chef Inhaber" }; // the owner of the HERO key

const TYPE = { offer: 1, invoice: 2, invoice13b: 3, reversal: 4, confirmation: 5, delivery: 6, dunning: 7, generic: 8 };
const DOCUMENT_TYPES = [
  { id: TYPE.offer, name: "Angebot - Briefpapier", base_type: "offer", is_active: true },
  { id: TYPE.invoice, name: "Rechnung - Briefpapier", base_type: "invoice", is_active: true },
  { id: TYPE.invoice13b, name: "Rechnung §13b - Briefpapier", base_type: "invoice", is_active: true },
  { id: TYPE.reversal, name: "Stornorechnung - Briefpapier", base_type: "reversal_invoice", is_active: true },
  { id: TYPE.confirmation, name: "Auftragsbestätigung - Briefpapier", base_type: "confirmation", is_active: true },
  { id: TYPE.delivery, name: "Lieferschein - Briefpapier", base_type: "delivery_note", is_active: true },
  { id: TYPE.dunning, name: "Mahnung - Briefpapier", base_type: "dunning", is_active: true },
  { id: TYPE.generic, name: "Allgemein - Briefpapier", base_type: "generic", is_active: true },
];
const ARCHIVE_STEP = 90;
// What HERO answers to the discovery query; ctx.cfg is built from it by the real discoverConfig.
const DISCOVERY = {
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

function fakeHero() {
  const anna = { id: 7, full_name: "Anna Muster", first_name: "Anna", last_name: "Muster", company_name: "", email: "anna@example.com", is_deleted: false, address: { street: "Hauptstr. 1", zipcode: "50667", city: "Köln" } };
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
    mutations: [] as { name: string; variables: Row }[],
    nextId: 500,
  };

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
    project_matches: (_q, v) => s.projects.filter((p) => !v.i || v.i.includes(p.id)).map((p) => project(p.id)),
    project_types: () => DISCOVERY.project_types,
    contacts: (_q, v) => s.contacts.filter((c) => v.i.includes(c.id)).map((c) => ({ ...c, project_matches: s.projects.filter((p) => p.customer_id === c.id) })),
    supply_services: () => s.services, // HERO's search is fuzzy: everything comes back, the tool must pick
    supply_product_versions: () => s.articles,
    calendar_events: (q, v) => (/project_match_id: \$p/.test(q) ? s.events.filter((e) => e.project_match_id === v.p) : s.events),
    field_service_jobs: (q) => (/contact_id/.test(q) ? [] : s.jobs),
    absences: () => s.absences,
    holidays: () => s.holidays,
    tasks: (_q, v) => s.tasks.filter((t) => t.project_match_id === v.p),
    tracking_times: (_q, v) => s.times.filter((t) => (!v.u || v.u.includes(t.partner_id)) && berlinDay(t.start) >= v.s && berlinDay(t.start) <= v.e),
    Receipt_Receipt: (_q, v) => s.receipts.find((r) => r.id === v.i) ?? null,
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
      const made = doc(base, value, { document_type_id: i.document_type_id, project_match_id: i.project_match_id, vat, date: berlinDay(new Date()), positionsNet, items, ref });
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
    update_contact: ({ c }) => Object.assign(s.contacts.find((x) => x.id === c.id)!, c),
    update_project_match: ({ p }) => Object.assign(s.projects.find((x) => x.id === p.id)!, { is_deleted: p.current_project_match_status?.step_id === ARCHIVE_STEP }),
    update_task: ({ t }) => ({ id: t.id }),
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
    offer: (value: number, more: Row = {}) => doc("offer", value, more),
    invoice: (value: number, more: Row = {}) => doc("invoice", value, more),
    /** An Abschlagsrechnung as create_partial_invoice writes it. */
    partial: (value: number, offerId: number, more: Row = {}) => doc("invoice", value, { ref: offerId, items: [position("ABSCHLAG", "1. Abschlagsrechnung", value)], ...more }),
    /** The Stornorechnung that cancels this invoice. */
    cancel: (invoice: Row) => doc("reversal_invoice", invoice.value, { ref: invoice.id, nr: `ST-${invoice.id}` }),
    /** The variables of every mutation of that name the tools sent. */
    sent: (name: string) => s.mutations.filter((m) => m.name === name).map((m) => m.variables),
    async gql(query: string, variables: Row = {}): Promise<any> {
      const mutation = /^\s*mutation[^{]*\{\s*(\w+)/.exec(query)?.[1];
      if (mutation) {
        s.mutations.push({ name: mutation, variables });
        if (!MUTATIONS[mutation]) throw new Error(`fake HERO: unknown mutation ${mutation}`);
        return { [mutation]: MUTATIONS[mutation](variables) };
      }
      if (/all_document_types/.test(query)) return DISCOVERY;
      const out: Row = {};
      for (const [field, rows] of Object.entries(QUERIES)) if (new RegExp(`(^|[^\\w])${field}(\\(|\\s*\\{)`).test(query)) out[field] = rows(query, variables);
      return out;
    },
  };
}
type Fake = ReturnType<typeof fakeHero>;

let hero: Fake;
let cfg: Row;

/** The ctx a tool gets; `over` changes role, me … */
const ctxOf = (over: Row = {}): Row => ({ hero, cfg, role: "write", me: null, user: "test@example.com", uploadHosts: [], kv: null, ...over });
const tools = domainTools as any[];
/** Runs a tool the way the server does, as a colleague with the write role unless `over` says otherwise. */
const run = (name: string, args: Row, over: Row = {}): Promise<any> => tools.find((t) => t.name === name).handler(args, ctxOf(over));
const at = (iso: string) => vi.setSystemTime(new Date(iso));

beforeEach(async () => {
  // Only the clock is faked. The tools' waits (createDocument, record_payment) end at once.
  vi.useFakeTimers({ toFake: ["Date"] });
  at(NOW);
  vi.stubGlobal("setTimeout", (fn: () => void) => { queueMicrotask(fn); return 0; });
  hero = fakeHero();
  cfg = await (discoverConfig as any)(hero);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------------------------------

describe("the fake's configuration", () => {
  it("is built by the real discovery: invoice, §13b and Storno types are told apart", () => {
    expect(cfg.invoiceTypeIds).toEqual([TYPE.invoice, TYPE.invoice13b]);
    expect(cfg.reversalTypeIds).toEqual([TYPE.reversal]);
    expect(cfg.partnerId).toBe(OWNER.id);
    expect(cfg.employees.map((e: Row) => e.name)).toEqual(["Chef Inhaber", "Max Meister", "Eva Gesell"]);
  });
});

describe("create_invoice_from_offer", () => {
  it("writes the invoice from the offer's positions and refers to the offer", async () => {
    const offer = hero.offer(1000);
    const res = await run("create_invoice_from_offer", { offer_document_id: offer.id, project_match_id: 1 });
    expect(res).toMatchObject({ netto: 1000, mwst: 190, brutto: 1190 });
    const [sent] = hero.sent("create_document");
    expect(sent.i).toMatchObject({ document_type_id: TYPE.invoice, project_match_id: 1, publish: true });
    expect(sent.a).toContainEqual({ add_positions_from_document: { documentId: offer.id, selectedPositions: [`u${offer.id}`], flowType: "copy", fixedItemNumbers: true } });
    expect(sent.a).toContainEqual({ set_reference_documents: { referenceDocumentIds: [offer.id], referenceDocuments: offer.nr } });
    expect(res.schlussrechnung).toBeUndefined();
  });

  it("refuses a second full invoice for the same offer, unless the person confirms it", async () => {
    const offer = hero.offer(1000);
    const args = { offer_document_id: offer.id, project_match_id: 1 };
    await run("create_invoice_from_offer", args);
    await expect(run("create_invoice_from_offer", args)).rejects.toThrow(/Das gibt es schon: Rechnung RE-\d+ .*1190 € brutto/);
    expect(hero.sent("create_document")).toHaveLength(1);
    await run("create_invoice_from_offer", { ...args, confirm_duplicate: true });
    expect(hero.sent("create_document")).toHaveLength(2);
  });

  it("a cancelled invoice does not stand in the way of invoicing the offer again", async () => {
    const offer = hero.offer(1000);
    hero.cancel(hero.invoice(1000, { ref: offer.id }));
    await expect(run("create_invoice_from_offer", { offer_document_id: offer.id, project_match_id: 1 })).resolves.toMatchObject({ netto: 1000 });
  });

  it("becomes the Schlussrechnung: an Abschlagsrechnung made before is taken off", async () => {
    const offer = hero.offer(1000);
    const partial = await run("create_partial_invoice", { offer_document_id: offer.id, percent: 30 });
    const res = await run("create_invoice_from_offer", { offer_document_id: offer.id, project_match_id: 1 });
    expect(res).toMatchObject({ schlussrechnung: true, netto: 700, brutto: 833, summe_aller_rechnungen_brutto: 1190, angebot_brutto: 1190 });
    expect(res.abgezogene_abschlaege).toEqual([`${partial.nr} (300 € netto)`]);
    expect(res.hinweis).not.toMatch(/ACHTUNG/);
    const deduction = hero.sent("create_document")[1].a.find((x: Row) => x.add_product_position)?.add_product_position;
    expect(deduction).toMatchObject({ nr: "ABSCHLAG-ABZUG", quantity: 1, net_price: -300, vat_percent: 19 });
    expect(deduction.name).toContain(partial.nr);
  });

  it("also takes off an Abschlagsrechnung that was written for an older version of the offer", async () => {
    const old = hero.offer(1000, { status_code: 400 }); // replaced by a new version
    const partial = hero.partial(300, old.id);
    const current = hero.offer(1200);
    const res = await run("create_invoice_from_offer", { offer_document_id: current.id, project_match_id: 1 });
    expect(res).toMatchObject({ schlussrechnung: true, netto: 900 });
    expect(res.abgezogene_abschlaege).toEqual([`${partial.nr} (300 € netto)`]);
  });

  it("does not take off an Abschlagsrechnung that an earlier Schlussrechnung already deducted", async () => {
    const first = hero.offer(1000);
    await run("create_partial_invoice", { offer_document_id: first.id, amount: 300 });
    await run("create_invoice_from_offer", { offer_document_id: first.id, project_match_id: 1 });
    const extra = hero.offer(400); // a Nachtrag in the same project
    const res = await run("create_invoice_from_offer", { offer_document_id: extra.id, project_match_id: 1 });
    expect(res.netto).toBe(400);
    expect(res.schlussrechnung).toBeUndefined();
  });

  // BUG (src/domain.ts:370, openPartials): whether an Abschlagsrechnung was already deducted is decided by
  // `name.includes(x.nr)` over the deduction lines' texts ("abzüglich Abschlagsrechnung 7 vom 20.11.2026").
  // A number that is part of another number or of the date in such a text ("11" in "20.11.2026", "RE-1" in
  // "RE-12") counts as deducted: the Schlussrechnung then leaves this Abschlag out and the customer is
  // billed for it twice. The same function lets create_partial_invoice bill more than the offer.
  it("takes off an open Abschlagsrechnung whose number also appears in an earlier deduction line", async () => {
    const first = hero.offer(1000);
    hero.partial(300, first.id, { nr: "7", date: "2026-11-20" });
    hero.invoice(700, { nr: "8", ref: first.id, items: [hero.position("", "Bad sanieren", 1000), hero.position("ABSCHLAG-ABZUG", "abzüglich Abschlagsrechnung 7 vom 20.11.2026", -300)] });
    const extra = hero.offer(500); // a Nachtrag with its own Abschlag, invoice number 11
    hero.partial(200, extra.id, { nr: "11", date: "2026-11-25" });
    const res = await run("create_invoice_from_offer", { offer_document_id: extra.id, project_match_id: 1 });
    expect(res).toMatchObject({ schlussrechnung: true, netto: 300, abgezogene_abschlaege: ["11 (200 € netto)"] });
  });

  it("refuses when the Abschlagsrechnungen are already more than the offer", async () => {
    const old = hero.offer(1000, { status_code: 400 });
    hero.partial(600, old.id);
    const smaller = hero.offer(500);
    await expect(run("create_invoice_from_offer", { offer_document_id: smaller.id, project_match_id: 1 })).rejects.toThrow(/schon 600 € netto als Abschlag berechnet .* mehr als AN-\d+ mit 500 €\. Nichts wurde angelegt/);
    expect(hero.sent("create_document")).toHaveLength(0);
  });

  it("carries the offer's discount over, so the invoice has the offer's total", async () => {
    const offer = hero.offer(900, { positionsNet: 1000 }); // 100 € Nachlass
    const res = await run("create_invoice_from_offer", { offer_document_id: offer.id, project_match_id: 1 });
    expect(hero.sent("create_document")[0].a).toContainEqual({ set_document_discount: { valueType: "FLAT", value: 100, label: "Nachlass" } });
    expect(res.netto).toBe(900);
    expect(res.hinweis).not.toMatch(/ACHTUNG/);
  });

  it("warns when the invoice does not end up with the offer's total", async () => {
    const offer = hero.offer(1000, { positionsNet: 900 }); // a surcharge the copy cannot carry
    const res = await run("create_invoice_from_offer", { offer_document_id: offer.id, project_match_id: 1 });
    expect(res.hinweis).toMatch(/^ACHTUNG: Angebot AN-\d+ hat 1000 € netto, das neue Dokument 900 €/);
  });

  it("refuses a rejected offer", async () => {
    const offer = hero.offer(1000, { status_code: 400 });
    await expect(run("create_invoice_from_offer", { offer_document_id: offer.id, project_match_id: 1 })).rejects.toThrow(/ist abgelehnt .*Nichts wurde angelegt/);
    expect(hero.s.mutations).toHaveLength(0);
  });

  it("refuses an offer of another project, and a document that is no offer", async () => {
    const offer = hero.offer(1000, { project_match_id: 2 });
    await expect(run("create_invoice_from_offer", { offer_document_id: offer.id, project_match_id: 1 })).rejects.toThrow(/gehört zu einem anderen Projekt/);
    const invoice = hero.invoice(1000);
    await expect(run("create_invoice_from_offer", { offer_document_id: invoice.id, project_match_id: 1 })).rejects.toThrow(/ist kein Angebot/);
    expect(hero.s.mutations).toHaveLength(0);
  });
});

describe("create_partial_invoice", () => {
  it("as a percentage of the offer: one position with the offer's VAT rate, referring to the offer", async () => {
    const offer = hero.offer(1000);
    const res = await run("create_partial_invoice", { offer_document_id: offer.id, percent: 30 });
    expect(res).toMatchObject({ netto: 300, mwst: 57, brutto: 357, abschlag_nr: 1, zu_angebot: offer.nr, bisher_berechnet_netto: 300 });
    const [sent] = hero.sent("create_document");
    expect(sent.i.document_type_id).toBe(TYPE.invoice);
    expect(sent.a).toContainEqual({ set_reference_documents: { referenceDocumentIds: [offer.id], referenceDocuments: offer.nr } });
    expect(sent.a).toContainEqual({ add_product_position: { nr: "ABSCHLAG", name: `1. Abschlagsrechnung zum Angebot ${offer.nr} (30 %)`, description: "", unit_type: "Satz", quantity: 1, net_price: 300, vat_percent: 19 } });
  });

  it("as a fixed net amount", async () => {
    const offer = hero.offer(1000);
    const res = await run("create_partial_invoice", { offer_document_id: offer.id, amount: 250.5 });
    expect(res).toMatchObject({ netto: 250.5, bisher_berechnet_netto: 250.5 });
  });

  it("needs exactly one of percent and amount", async () => {
    const offer = hero.offer(1000);
    await expect(run("create_partial_invoice", { offer_document_id: offer.id })).rejects.toThrow(/percent ODER amount/);
    await expect(run("create_partial_invoice", { offer_document_id: offer.id, percent: 30, amount: 300 })).rejects.toThrow(/percent ODER amount/);
  });

  it("refuses more than the offer is worth, counting the Abschlagsrechnungen so far", async () => {
    const offer = hero.offer(1000);
    await run("create_partial_invoice", { offer_document_id: offer.id, amount: 800 });
    await expect(run("create_partial_invoice", { offer_document_id: offer.id, amount: 300 })).rejects.toThrow(/bisher sind 800 € als Abschlag berechnet .*höchstens noch 200 € netto\. Nichts wurde angelegt/);
    await expect(run("create_partial_invoice", { offer_document_id: offer.id, percent: 101, confirm_duplicate: true })).rejects.toThrow(/mehr als das Angebot/);
    expect(hero.sent("create_document")).toHaveLength(1);
    await expect(run("create_partial_invoice", { offer_document_id: offer.id, amount: 200 })).resolves.toMatchObject({ abschlag_nr: 2, bisher_berechnet_netto: 1000 });
  });

  it("refuses the same Abschlagsrechnung twice on one day, unless the person confirms it", async () => {
    const offer = hero.offer(1000);
    await run("create_partial_invoice", { offer_document_id: offer.id, percent: 30 });
    await expect(run("create_partial_invoice", { offer_document_id: offer.id, percent: 30 })).rejects.toThrow(/Das gibt es schon: die Abschlagsrechnung RE-\d+ von heute über 300 € netto/);
    expect(hero.sent("create_document")).toHaveLength(1);
    await expect(run("create_partial_invoice", { offer_document_id: offer.id, percent: 30, confirm_duplicate: true })).resolves.toMatchObject({ abschlag_nr: 2 });
  });

  it("the same amount on another day is a new Abschlagsrechnung", async () => {
    const offer = hero.offer(1000);
    hero.partial(300, offer.id, { date: "2026-11-15" });
    await expect(run("create_partial_invoice", { offer_document_id: offer.id, percent: 30 })).resolves.toMatchObject({ abschlag_nr: 2, bisher_berechnet_netto: 600 });
  });

  it("refuses an offer with mixed VAT rates", async () => {
    const offer = hero.offer(1000, { byVat: [{ vat: 19, net: 800 }, { vat: 7, net: 200 }] });
    await expect(run("create_partial_invoice", { offer_document_id: offer.id, percent: 30 })).rejects.toThrow(/mehrere MwSt\.-Sätze/);
    expect(hero.s.mutations).toHaveLength(0);
  });

  it("refuses a rejected offer and an offer that is already invoiced in full", async () => {
    const rejected = hero.offer(1000, { status_code: 400 });
    await expect(run("create_partial_invoice", { offer_document_id: rejected.id, percent: 30 })).rejects.toThrow(/ist abgelehnt/);
    const done = hero.offer(1000);
    await run("create_invoice_from_offer", { offer_document_id: done.id, project_match_id: 1 });
    await expect(run("create_partial_invoice", { offer_document_id: done.id, percent: 30 })).rejects.toThrow(/gibt es schon die Rechnung RE-\d+ über alles/);
    expect(hero.sent("create_document")).toHaveLength(1);
  });
});

describe("record_payment", () => {
  /** An invoice over 1000 € net (1190 € gross) of a month ago. */
  const bill = () => hero.invoice(1000, { date: "2026-11-01" });

  it("without an amount books what is still open", async () => {
    const invoice = bill();
    invoice.customer_document_booking.payments.push(hero.paid(190));
    const res = await run("record_payment", { document_id: invoice.id });
    expect(hero.sent("create_payment")).toEqual([{ d: invoice.id, p: { paid_date: TODAY, value: 1000 } }]);
    expect(res).toMatchObject({ erfasst: 1000, bezahlt_gesamt: 1190, restbetrag: 0, ist_offen: false });
  });

  it("refuses when the invoice is already paid in full", async () => {
    const invoice = bill();
    invoice.customer_document_booking.payments.push(hero.paid(1190));
    await expect(run("record_payment", { document_id: invoice.id })).rejects.toThrow(/bereits vollständig bezahlt/);
    expect(hero.sent("create_payment")).toHaveLength(0);
  });

  it("refuses an overpayment, Skonto included", async () => {
    const invoice = bill();
    invoice.customer_document_booking.payments.push(hero.paid(1000));
    await expect(run("record_payment", { document_id: invoice.id, amount: 190.01 })).rejects.toThrow(/offen sind nur noch 190 € brutto, 190.01 € wäre eine Überzahlung\. Nichts wurde gebucht/);
    await expect(run("record_payment", { document_id: invoice.id, amount: 180, skonto: 15 })).rejects.toThrow(/Überzahlung/);
    expect(hero.sent("create_payment")).toHaveLength(0);
    await expect(run("record_payment", { document_id: invoice.id, amount: 190 })).resolves.toMatchObject({ restbetrag: 0 });
  });

  it("refuses the same amount on the same date a second time, unless the person confirms it", async () => {
    const invoice = bill();
    const args = { document_id: invoice.id, amount: 400, date: "2026-11-28" };
    await run("record_payment", args);
    await expect(run("record_payment", args)).rejects.toThrow(/Das gibt es schon: eine Zahlung über 400 € vom 2026-11-28/);
    expect(hero.sent("create_payment")).toHaveLength(1);
    await run("record_payment", { ...args, date: "2026-11-29" }); // another day is another payment
    await run("record_payment", { ...args, amount: 390, confirm_duplicate: true });
    expect(hero.sent("create_payment")).toHaveLength(3);
  });

  it("books nothing on an offer", async () => {
    const offer = hero.offer(1000);
    await expect(run("record_payment", { document_id: offer.id, amount: 100 })).rejects.toThrow(/ist keine Rechnung \(offer\)/);
    expect(hero.s.mutations).toHaveLength(0);
  });

  it("books nothing on a cancelled invoice", async () => {
    const invoice = bill();
    hero.cancel(invoice);
    await expect(run("record_payment", { document_id: invoice.id })).rejects.toThrow(new RegExp(`ist storniert \\(ST-${invoice.id}\\)`));
    expect(hero.s.mutations).toHaveLength(0);
  });

  it("books nothing on a deleted invoice", async () => {
    const invoice = hero.invoice(1000, { status_code: 1000 });
    await expect(run("record_payment", { document_id: invoice.id })).rejects.toThrow(/ist gelöscht/);
  });

  it("refuses Skonto of more than 10 % of the invoice", async () => {
    const invoice = bill();
    // "2" was meant as 2 %, "200" would give away 200 €
    await expect(run("record_payment", { document_id: invoice.id, amount: 990, skonto: 200 })).rejects.toThrow(/mehr als 10 % der Rechnung \(1190 €\)\. Nichts wurde gebucht/);
    await expect(run("record_payment", { document_id: invoice.id, skonto_percent: 11 })).rejects.toThrow(/skonto_percent muss zwischen 0 und 10/);
    expect(hero.sent("create_payment")).toHaveLength(0);
  });

  it("counts the Skonto of earlier payments towards the 10 %", async () => {
    const invoice = bill();
    invoice.customer_document_booking.payments.push(hero.paid(400, { invoice_discount_value: 100 }));
    await expect(run("record_payment", { document_id: invoice.id, amount: 300, skonto: 20 })).rejects.toThrow(/20 € Skonto \(zusätzlich zu schon gewährten 100 €\) wären es mehr als 10 %/);
    expect(hero.sent("create_payment")).toHaveLength(0);
    await expect(run("record_payment", { document_id: invoice.id, amount: 300, skonto: 19 })).resolves.toMatchObject({ skonto_gewaehrt: 19 });
  });

  it("skonto_percent: the customer paid everything less 2 %, and the invoice is settled", async () => {
    const invoice = bill();
    const res = await run("record_payment", { document_id: invoice.id, skonto_percent: 2 });
    expect(hero.sent("create_payment")).toEqual([{ d: invoice.id, p: { paid_date: TODAY, value: 1166.2, invoice_discount_value: 23.8 } }]);
    expect(res).toMatchObject({ erfasst: 1166.2, skonto_gewaehrt: 23.8, bezahlt_gesamt: 1190, restbetrag: 0, ist_offen: false });
  });

  it("skonto and skonto_percent together are refused", async () => {
    const invoice = bill();
    await expect(run("record_payment", { document_id: invoice.id, amount: 1000, skonto: 10, skonto_percent: 2 })).rejects.toThrow(/skonto ODER skonto_percent/);
  });

  it("refuses a payment date in the future and a date that is none", async () => {
    const invoice = bill();
    await expect(run("record_payment", { document_id: invoice.id, date: "2026-12-02" })).rejects.toThrow(/liegt in der Zukunft\. Nichts wurde gebucht/);
    await expect(run("record_payment", { document_id: invoice.id, date: "01.12.2026" })).rejects.toThrow(/YYYY-MM-DD/);
    expect(hero.sent("create_payment")).toHaveLength(0);
    await expect(run("record_payment", { document_id: invoice.id, date: TODAY })).resolves.toMatchObject({ restbetrag: 0 });
  });

  it("refuses a payment dated before the invoice, unless the person confirms an advance payment", async () => {
    const invoice = bill();
    await expect(run("record_payment", { document_id: invoice.id, date: "2026-10-31" })).rejects.toThrow(/liegt vor dem Rechnungsdatum .*Nichts wurde gebucht/);
    expect(hero.sent("create_payment")).toHaveLength(0);
    await expect(run("record_payment", { document_id: invoice.id, date: "2026-10-31", allow_earlier_date: true })).resolves.toMatchObject({ restbetrag: 0 });
  });
});

describe("Nachtrag: a second live offer in the same project", () => {
  it("its invoice does not deduct the main offer's Abschlagsrechnung, and the main invoice still does", async () => {
    const main = hero.offer(10000);
    const partial = hero.partial(3000, main.id);
    const extra = hero.offer(5000); // Nachtrag, both offers are live
    const nachtrag = await run("create_invoice_from_offer", { offer_document_id: extra.id });
    expect(nachtrag.netto).toBe(5000);
    expect(nachtrag.schlussrechnung).toBeUndefined();
    const final = await run("create_invoice_from_offer", { offer_document_id: main.id });
    expect(final).toMatchObject({ schlussrechnung: true, netto: 7000 });
    expect(final.abgezogene_abschlaege).toEqual([`${partial.nr} (3000 € netto)`]);
  });

  it("an Abschlag on the Nachtrag is measured against the Nachtrag, not against what the main offer was billed", async () => {
    const main = hero.offer(10000);
    hero.partial(3000, main.id);
    const extra = hero.offer(800);
    await expect(run("create_partial_invoice", { offer_document_id: extra.id, percent: 50 })).resolves.toMatchObject({ netto: 400, abschlag_nr: 1 });
  });
});

describe("create_document", () => {
  const free = { name: "Estrich", unit: "m²", quantity: 10, unit_price: 50 };

  it("§13b: free positions carry 0 % VAT", async () => {
    const res = await run("create_document", { project_match_id: 1, doc_type: "rechnung_13b", positions: [free, { ...free, name: "Anfahrt", unit: "pauschal", quantity: 1 }] });
    const [sent] = hero.sent("create_document");
    expect(sent.i.document_type_id).toBe(TYPE.invoice13b);
    expect(sent.a.filter((x: Row) => x.add_product_position).map((x: Row) => x.add_product_position.vat_percent)).toEqual([0, 0]);
    expect(res).toMatchObject({ netto: 550, mwst: 0, brutto: 550 });
  });

  it("a normal invoice carries 19 % unless a position says otherwise", async () => {
    await run("create_document", { project_match_id: 1, doc_type: "rechnung", positions: [free, { ...free, name: "Buch", vat_percent: 7 }] });
    const [sent] = hero.sent("create_document");
    expect(sent.i.document_type_id).toBe(TYPE.invoice);
    expect(sent.a.filter((x: Row) => x.add_product_position).map((x: Row) => x.add_product_position.vat_percent)).toEqual([19, 7]);
  });

  it("§13b: an explicit vat_percent is refused", async () => {
    await expect(run("create_document", { project_match_id: 1, doc_type: "rechnung_13b", positions: [{ ...free, vat_percent: 19 }] })).rejects.toThrow(/§13b-Rechnung weist keine Mehrwertsteuer aus/);
    expect(hero.s.mutations).toHaveLength(0);
  });

  it("§13b: catalogue positions are refused, because they bring their VAT rate from HERO", async () => {
    hero.s.services.push({ id: 1, nr: "1.10", name: "Fliesen legen", unit_type: "m²", net_price_per_unit: 50, vat_percent: 19 });
    await expect(run("create_document", { project_match_id: 1, doc_type: "rechnung_13b", positions: [{ nr: "1.10", quantity: 4 }] })).rejects.toThrow(/Stammleistungen tragen ihren Mehrwertsteuersatz aus HERO \(1\.10\)/);
    expect(hero.s.mutations).toHaveLength(0);
  });

  it("an invoice over nothing or less needs the admin role", async () => {
    const credit = [{ name: "Gutschrift", unit: "pauschal", quantity: 1, unit_price: -500 }];
    const zero = [free, { name: "Nachlass", unit: "pauschal", quantity: 1, unit_price: -500 }];
    await expect(run("create_document", { project_match_id: 1, doc_type: "rechnung", positions: credit })).rejects.toThrow(/Rechnung über -500 € .*nur mit Admin-Zugang/);
    await expect(run("create_document", { project_match_id: 1, doc_type: "rechnung", positions: zero })).rejects.toThrow(/Rechnung über 0 €/);
    expect(hero.s.mutations).toHaveLength(0);
    await expect(run("create_document", { project_match_id: 1, doc_type: "rechnung", positions: credit }, { role: "admin" })).resolves.toMatchObject({ netto: -500 });
    // other document types may come to zero
    await expect(run("create_document", { project_match_id: 1, doc_type: "angebot", positions: zero })).resolves.toMatchObject({ netto: 0 });
  });

  it("a Stornorechnung cannot be typed by hand", async () => {
    await expect(run("create_document", { project_match_id: 1, doc_type: "Stornorechnung - Briefpapier", positions: [free] }, { role: "admin" })).rejects.toThrow(/nur über cancel_invoice/);
    expect(hero.s.mutations).toHaveLength(0);
  });

  it("refuses the same document twice in a project on one day, unless the person confirms it", async () => {
    const args = { project_match_id: 1, doc_type: "rechnung", positions: [free] };
    await run("create_document", args);
    await expect(run("create_document", args)).rejects.toThrow(/Das gibt es schon: RE-\d+ von heute in diesem Projekt mit derselben Summe \(500 € netto\)/);
    await run("create_document", { ...args, doc_type: "angebot" }); // another type is another document
    await run("create_document", { ...args, positions: [{ ...free, quantity: 11 }] }); // and so is another total
    await run("create_document", { ...args, confirm_duplicate: true });
    expect(hero.sent("create_document")).toHaveLength(4);
  });

  it("catalogue positions come from HERO by their id; the answer says what was taken", async () => {
    hero.s.services.push({ id: 1, nr: "1.10", name: "Fliesen legen", unit_type: "m²", net_price_per_unit: 50, vat_percent: 19 });
    const res = await run("create_document", { project_match_id: 1, doc_type: "angebot", positions: [{ nr: "1.10", quantity: 4 }, free] });
    expect(hero.sent("create_document")[0].a.slice(1, 3)).toMatchObject([{ add_existing_service: { supplyServiceId: 1, quantity: 4 } }, { add_product_position: { name: "Estrich" } }]);
    expect(res.netto).toBe(700);
    expect(res.aus_dem_stamm).toMatchObject([{ nr: "1.10", art: "Leistung", name: "Fliesen legen", menge: 4, einzelpreis_netto: 50 }]);
    expect(res.hinweis).not.toMatch(/ACHTUNG/);
  });
});

describe("positions from the catalogue", () => {
  const ctx = () => ctxOf();
  beforeEach(() => {
    hero.s.services.push(
      { id: 1, nr: "1.10", name: "Fliesen legen", unit_type: "m²", net_price_per_unit: 50, vat_percent: 19 },
      { id: 2, nr: "11.0", name: "Wand verputzen", unit_type: "m²", net_price_per_unit: 80, vat_percent: 19 },
      { id: 3, nr: "2.00", name: "Silikonfuge", unit_type: "lfm", net_price_per_unit: 6, vat_percent: 19 },
    );
    hero.s.articles.push(
      { product_id: "a-1", nr: "2.00", list_price: 9, vat_percent: 19, is_deleted: false, base_data: { name: "Silikon Kartusche", unit_type: "Stk" } },
      { product_id: "a-2", nr: "F-30", list_price: 24.9, vat_percent: 19, is_deleted: false, base_data: { name: "Fliese 30x30", unit_type: "m²" } },
      { product_id: "a-3", nr: "ALT-1", list_price: 5, vat_percent: 19, is_deleted: true, base_data: { name: "Auslaufartikel", unit_type: "Stk" } },
    );
  });

  it("a number is matched exactly: '1.10' is not '11.0'", async () => {
    expect((await (catalogItem as any)(ctx(), "1.10")).name).toBe("Fliesen legen");
    expect((await (catalogItem as any)(ctx(), "11.0")).name).toBe("Wand verputzen");
    expect((await (catalogItem as any)(ctx(), " f-30 ")).name).toBe("Fliese 30x30"); // only case and outer blanks are ignored
    await expect((catalogItem as any)(ctx(), "110")).rejects.toThrow(/keine Leistung und keinen Artikel mit der Nummer '110'/);
  });

  it("an unknown number is an error that names what is near, never a guess", async () => {
    await expect((positionActions as any)(ctx(), [{ nr: "9.99", quantity: 1 }], false)).rejects.toThrow(/keinen Artikel mit der Nummer '9\.99'\. Ähnlich: 1\.10 'Fliesen legen'/);
  });

  it("a deleted article is not found", async () => {
    await expect((catalogItem as any)(ctx(), "ALT-1")).rejects.toThrow(/keine Leistung und keinen Artikel/);
  });

  it("a number that is both a service and an article is refused", async () => {
    await expect((positionActions as any)(ctx(), [{ nr: "2.00", quantity: 3 }], false)).rejects.toThrow(/'2\.00' gibt es als Leistung \('Silikonfuge'\) und als Artikel \('Silikon Kartusche'\)/);
  });

  it("gross prices cannot be mixed with catalogue positions", async () => {
    const free = { name: "Anfahrt", unit: "pauschal", quantity: 1, unit_price: 119 };
    await expect((positionActions as any)(ctx(), [{ nr: "1.10", quantity: 2 }, free], true)).rejects.toThrow(/prices_are_gross geht nur mit freien Positionen/);
    const alone = await (positionActions as any)(ctx(), [free], true);
    expect(alone[0].add_product_position.net_price).toBe(100);
    expect(alone.expectedGross).toBe(119);
  });

  it("a catalogue position takes no price of its own and needs a quantity above zero", async () => {
    await expect((positionActions as any)(ctx(), [{ nr: "1.10", quantity: 2, unit_price: 40 }], false)).rejects.toThrow(/Eine Stammleistung hat ihren Preis aus HERO/);
    await expect((positionActions as any)(ctx(), [{ nr: "1.10", quantity: 0 }], false)).rejects.toThrow(/'quantity' muss eine Zahl größer 0 sein/);
    await expect((positionActions as any)(ctx(), [], false)).rejects.toThrow(/positions darf nicht leer sein/);
  });

  it("services, articles and free positions keep their order, and the net total adds up", async () => {
    const pos = await (positionActions as any)(ctx(), [{ nr: "F-30", quantity: 10 }, { name: "Anfahrt", unit: "pauschal", quantity: 1, unit_price: 25.5 }, { nr: "1.10", quantity: 10 }], false);
    expect([...pos]).toMatchObject([
      { add_product_position_by_id: { product_id: "a-2", quantity: 10 } },
      { add_product_position: { name: "Anfahrt", unit_type: "Satz", net_price: 25.5 } },
      { add_existing_service: { supplyServiceId: 1, quantity: 10 } },
    ]);
    expect(pos.net).toBe(774.5);
    expect(pos.stamm.map((x: Row) => x.art)).toEqual(["Artikel", "Leistung"]);
  });

  it("of several services with one number the answer says that one was picked", async () => {
    hero.s.services.unshift({ id: 9, nr: "1.10", name: "Fliesen legen (neu)", unit_type: "m²", net_price_per_unit: 55, vat_percent: 19 });
    const pos = await (positionActions as any)(ctx(), [{ nr: "1.10", quantity: 1 }], false);
    expect(pos.stamm[0]).toMatchObject({ name: "Fliesen legen (neu)", hinweis: expect.stringMatching(/mehrfach im Stamm/) });
  });
});

describe("find_free_slots", () => {
  // Thursday evening; the days asked for are Fri 4, Sat 5, Sun 6, Mon 7 and Tue 8 December 2026.
  const range = { start: "2026-12-04", end: "2026-12-08" };
  const event = (who: Row[], start: string, end: string, more: Row = {}) => ({ id: hero.s.nextId++, title: "Baustelle", start, end, all_day: false, partners: who, ...more });
  const days = (res: Row) => res.freie_tage.map((d: Row) => `${d.wochentag} ${d.tag}`);
  beforeEach(() => at("2026-12-03T19:00:00Z"));

  it("offers the whole working day on free weekdays and skips the weekend", async () => {
    const res = await run("find_free_slots", { employees: ["Max"], duration_hours: 2, ...range });
    expect(days(res)).toEqual(["Fr 2026-12-04", "Mo 2026-12-07", "Di 2026-12-08"]);
    expect(res.freie_tage[0]).toMatchObject({ frei: ["07:00–16:00"], fruehester_termin: "2026-12-04T07:00" });
    const sat = await run("find_free_slots", { employees: ["Max"], duration_hours: 2, ...range, include_saturday: true });
    expect(days(sat)).toEqual(["Fr 2026-12-04", "Sa 2026-12-05", "Mo 2026-12-07", "Di 2026-12-08"]);
  });

  it("skips public holidays", async () => {
    hero.s.holidays.push({ date: "2026-12-07", name: "Betriebsfeiertag" });
    const res = await run("find_free_slots", { employees: ["Max"], duration_hours: 2, ...range });
    expect(days(res)).toEqual(["Fr 2026-12-04", "Di 2026-12-08"]);
  });

  it("an absence blocks whole days, also one that is only applied for; a rejected one does not", async () => {
    hero.s.absences.push({ id: 1, start: "2026-12-04", end: "2026-12-07", status: "submitted", type: "vacation", partner: MAX });
    hero.s.absences.push({ id: 2, start: "2026-12-08", end: "2026-12-08", status: "rejected", type: "vacation", partner: MAX });
    const res = await run("find_free_slots", { employees: ["Max"], duration_hours: 2, ...range });
    expect(days(res)).toEqual(["Di 2026-12-08"]);
    expect(res.ausgebucht).toEqual(["Fr 2026-12-04: Abwesenheit 'abwesend'", "Mo 2026-12-07: Abwesenheit 'abwesend'"]); // no reason for non-admins
  });

  it("an appointment splits the day into the windows before and after it", async () => {
    hero.s.events.push(event([MAX], "2026-12-04T10:00:00+01:00", "2026-12-04T12:00:00+01:00"));
    const two = await run("find_free_slots", { employees: ["Max"], duration_hours: 2, start: "2026-12-04", end: "2026-12-04" });
    expect(two.freie_tage).toEqual([{ tag: "2026-12-04", wochentag: "Fr", frei: ["07:00–10:00", "12:00–16:00"], fruehester_termin: "2026-12-04T07:00" }]);
    // only windows that are long enough count
    const four = await run("find_free_slots", { employees: ["Max"], duration_hours: 4, start: "2026-12-04", end: "2026-12-04" });
    expect(four.freie_tage).toMatchObject([{ frei: ["12:00–16:00"], fruehester_termin: "2026-12-04T12:00" }]);
    const five = await run("find_free_slots", { employees: ["Max"], duration_hours: 5, start: "2026-12-04", end: "2026-12-04" });
    expect(five.freie_tage).toEqual([]);
    expect(five.ausgebucht).toEqual(["Fr 2026-12-04: Termin 'Baustelle'"]);
  });

  it("an appointment over several days blocks the days in between", async () => {
    hero.s.events.push(event([MAX], "2026-12-04T13:00:00+01:00", "2026-12-08T09:00:00+01:00"));
    const res = await run("find_free_slots", { employees: ["Max"], duration_hours: 2, ...range });
    expect(res.freie_tage.map((d: Row) => [d.tag, d.frei])).toEqual([["2026-12-04", ["07:00–13:00"]], ["2026-12-08", ["09:00–16:00"]]]);
  });

  it("with several employees all must be free at the same time", async () => {
    hero.s.events.push(event([MAX], "2026-12-04T07:00:00+01:00", "2026-12-04T12:00:00+01:00"));
    hero.s.events.push(event([EVA], "2026-12-04T11:00:00+01:00", "2026-12-04T15:00:00+01:00"));
    const day = { start: "2026-12-04", end: "2026-12-04", duration_hours: 2 };
    expect((await run("find_free_slots", { employees: ["Max"], ...day })).freie_tage[0].frei).toEqual(["12:00–16:00"]);
    expect((await run("find_free_slots", { employees: ["Eva"], ...day })).freie_tage[0].frei).toEqual(["07:00–11:00"]);
    expect((await run("find_free_slots", { employees: ["Max", "Eva"], ...day })).freie_tage).toEqual([]);
    expect((await run("find_free_slots", { employees: ["Max", "Eva"], ...day, duration_hours: 1 })).freie_tage[0].frei).toEqual(["15:00–16:00"]);
  });

  it("someone else's appointment does not block", async () => {
    hero.s.events.push(event([EVA], "2026-12-04T07:00:00+01:00", "2026-12-04T16:00:00+01:00"));
    const res = await run("find_free_slots", { employees: ["Max"], duration_hours: 2, start: "2026-12-04", end: "2026-12-04" });
    expect(res.freie_tage[0].frei).toEqual(["07:00–16:00"]);
  });

  it("never offers a time that is already over", async () => {
    at("2026-12-04T09:07:00Z"); // Friday 10:07 in Germany
    const res = await run("find_free_slots", { employees: ["Max"], duration_hours: 2, start: "2026-11-01", end: "2026-12-04" });
    expect(res.freie_tage).toEqual([{ tag: "2026-12-04", wochentag: "Fr", frei: ["10:15–16:00"], fruehester_termin: "2026-12-04T10:15" }]);
    at("2026-12-04T14:30:00Z"); // 15:30: two hours no longer fit today
    expect((await run("find_free_slots", { employees: ["Max"], duration_hours: 2, start: "2026-12-04", end: "2026-12-04" })).freie_tage).toEqual([]);
    expect(await run("find_free_slots", { employees: ["Max"], duration_hours: 2, start: "2026-11-01", end: "2026-11-30" })).toMatchObject({ freie_tage: [], hinweis: "Der Zeitraum liegt in der Vergangenheit." });
  });

  it("a finished job ('Erledigt') does not block, an assigned one does", async () => {
    const job = { id: 1, display_nr: "A-1", title: "Wartung", status_code: 500, status_name: "Erledigt", start: "2026-12-04T07:00:00+01:00", end: "2026-12-04T16:00:00+01:00", partners: [MAX] };
    hero.s.jobs.push(job);
    const day = { employees: ["Max"], duration_hours: 2, start: "2026-12-04", end: "2026-12-04" };
    expect((await run("find_free_slots", day)).freie_tage[0].frei).toEqual(["07:00–16:00"]);
    Object.assign(job, { status_code: 100, status_name: "Zugewiesen" });
    const res = await run("find_free_slots", day);
    expect(res.freie_tage).toEqual([]);
    expect(res.ausgebucht).toEqual(["Fr 2026-12-04: Auftrag 'Wartung'"]);
  });

  it("refuses a duration that does not fit into a working day, and an unknown employee", async () => {
    await expect(run("find_free_slots", { employees: ["Max"], duration_hours: 10, ...range })).rejects.toThrow(/passt nicht in die Arbeitszeit/);
    await expect(run("find_free_slots", { employees: ["Moritz"], duration_hours: 1, ...range })).rejects.toThrow(/Mitarbeiter 'Moritz' gibt es nicht/);
  });
});

describe("log_time", () => {
  const existing = (who: Row, start: string, end: string, more: Row = {}) => hero.s.times.push({ id: hero.s.nextId++, partner_id: who.id, start, end, status_code: 100, project_match: { project_nr: "P-9", name: "Dach" }, ...more });

  it("books start plus hours as German local time on the named employee", async () => {
    const res = await run("log_time", { project_match_id: 1, start: "2026-12-01T07:00", hours: 3.5, employee: "Max", comment: "Fliesen" });
    expect(hero.sent("update_tracking_time")).toEqual([{ t: { project_match_id: 1, start: "2026-12-01T07:00:00+01:00", end: "2026-12-01T09:30:00.000Z", comment: "Fliesen", partner_id: MAX.id } }]);
    expect(res).toMatchObject({ stunden: 3.5, mitarbeiter: "Max Meister" });
  });

  it("refuses an entry that overlaps another one of the same employee", async () => {
    existing(MAX, "2026-12-01T08:00:00+01:00", "2026-12-01T12:00:00+01:00");
    const args = { project_match_id: 1, start: "2026-12-01T11:00", hours: 2, employee: "Max" };
    await expect(run("log_time", args)).rejects.toThrow(/Überschneidung: .*2026-12-01 08:00–12:00 auf P-9 Dach .*Nichts wurde gebucht/);
    expect(hero.sent("update_tracking_time")).toHaveLength(0);
    // right after it, and for a colleague, it is fine
    await run("log_time", { ...args, start: "2026-12-01T12:00" });
    await run("log_time", { ...args, employee: "Eva" });
    await run("log_time", { ...args, confirm_duplicate: true });
    expect(hero.sent("update_tracking_time")).toHaveLength(3);
  });

  it("a deleted entry does not count as an overlap", async () => {
    existing(MAX, "2026-12-01T08:00:00+01:00", "2026-12-01T12:00:00+01:00", { status_code: 500 });
    await expect(run("log_time", { project_match_id: 1, start: "2026-12-01T09:00", end: "2026-12-01T10:00", employee: "Max" })).resolves.toMatchObject({ stunden: 1 });
  });

  it("refuses a date without a time", async () => {
    await expect(run("log_time", { project_match_id: 1, start: "2026-12-01", hours: 8, employee: "Max" })).rejects.toThrow(/start braucht eine Uhrzeit/);
    expect(hero.s.mutations).toHaveLength(0);
  });

  it("refuses more than 16 hours at a stretch, an end before the start, and end together with hours", async () => {
    const base = { project_match_id: 1, start: "2026-12-01T06:00", employee: "Max" };
    await expect(run("log_time", { ...base, hours: 16.5 })).rejects.toThrow(/Mehr als 16 Stunden/);
    await expect(run("log_time", { ...base, end: "2026-12-02T06:00" })).rejects.toThrow(/Mehr als 16 Stunden/);
    await expect(run("log_time", { ...base, end: "2026-12-01T05:00" })).rejects.toThrow(/Ende muss nach dem Beginn/);
    await expect(run("log_time", { ...base, end: "2026-12-01T08:00", hours: 2 })).rejects.toThrow(/end ODER hours/);
    await expect(run("log_time", base)).rejects.toThrow(/end ODER hours/);
    expect(hero.s.mutations).toHaveLength(0);
    await expect(run("log_time", { ...base, hours: 16 })).resolves.toMatchObject({ stunden: 16 });
  });
});

describe("delete_record", () => {
  const admin = { role: "admin" };

  it("a customer with an open invoice is not deleted", async () => {
    const invoice = hero.invoice(1000);
    await expect(run("delete_record", { kind: "customer", id: 7, with_projects: true }, admin)).rejects.toThrow(new RegExp(`Anna Muster hat offene Rechnungen \\(${invoice.nr}\\)\\. Nichts wurde gelöscht`));
    expect(hero.s.mutations).toHaveLength(0);
    expect(hero.anna.is_deleted).toBe(false);
  });

  it("a customer with active projects is only deleted with with_projects, which archives them", async () => {
    const invoice = hero.invoice(1000);
    invoice.customer_document_booking.is_open = false; // paid
    await expect(run("delete_record", { kind: "customer", id: 7 }, admin)).rejects.toThrow(/Anna Muster hat 1 aktive\(s\) Projekt\(e\): P-1 Bad\. Nichts wurde gelöscht/);
    expect(hero.s.mutations).toHaveLength(0);
    const res = await run("delete_record", { kind: "customer", id: 7, with_projects: true }, admin);
    expect(res).toMatchObject({ geloescht: "Anna Muster", projekte_archiviert: ["P-1"] });
    expect(hero.sent("update_project_match")).toEqual([{ p: { id: 1, current_project_match_status: { step_id: ARCHIVE_STEP } } }]);
    expect(hero.sent("update_contact")).toEqual([{ c: { id: 7, is_deleted: true } }]);
  });

  it("a customer whose only open invoice is cancelled, and whose projects are archived, can be deleted", async () => {
    hero.cancel(hero.invoice(1000));
    hero.s.projects[0].is_deleted = true;
    await expect(run("delete_record", { kind: "customer", id: 7 }, admin)).resolves.toMatchObject({ geloescht: "Anna Muster" });
    expect(hero.s.mutations.map((m) => m.name)).toEqual(["update_contact"]);
  });

  it("a project with an open invoice is not archived", async () => {
    hero.invoice(1000);
    await expect(run("delete_record", { kind: "project", id: 1 }, admin)).rejects.toThrow(/offene Rechnungen .*Nichts wurde archiviert/);
    expect(hero.s.mutations).toHaveLength(0);
  });

  it("invoices and Stornorechnungen cannot be deleted; an offer can", async () => {
    const invoice = hero.invoice(1000);
    const storno = hero.cancel(invoice);
    const offer = hero.offer(1000);
    await expect(run("delete_record", { kind: "document", id: invoice.id }, admin)).rejects.toThrow(/ist eine Rechnung: Rechnungen lassen sich nicht löschen, nur stornieren/);
    await expect(run("delete_record", { kind: "document", id: storno.id }, admin)).rejects.toThrow(/nicht löschen/);
    expect(hero.s.mutations).toHaveLength(0);
    await expect(run("delete_record", { kind: "document", id: offer.id }, admin)).resolves.toEqual({ geloescht: offer.nr, status: "Gelöscht" });
    expect(hero.sent("delete_document")).toEqual([{ d: offer.id }]);
    // and a second time nothing more happens
    await expect(run("delete_record", { kind: "document", id: offer.id }, admin)).resolves.toMatchObject({ geloescht: false });
    expect(hero.sent("delete_document")).toHaveLength(1);
  });

  it("a receipt that is no longer a draft is not deleted", async () => {
    hero.s.receipts.push({ id: 1, internalNumber: "B-1", listStatus: "OPEN" }, { id: 2, internalNumber: "B-2", listStatus: "TO_REVIEW" });
    await expect(run("delete_record", { kind: "receipt", id: 1 }, admin)).rejects.toThrow(/Beleg B-1 ist freigegeben \(OPEN\) .*Nichts wurde gelöscht/);
    expect(hero.s.mutations).toHaveLength(0);
    await expect(run("delete_record", { kind: "receipt", id: 2 }, admin)).resolves.toEqual({ geloescht: "Beleg B-2" });
    await expect(run("delete_record", { kind: "receipt", id: 3 }, admin)).rejects.toThrow(/Beleg 3 nicht gefunden/);
  });
});

describe("who an entry belongs to", () => {
  it("'ich' is the employee the login is mapped to", () => {
    expect(employee(ctxOf({ me: "Max Meister" }), "ich")).toMatchObject({ partner_id: MAX.id, user_id: MAX.user_id });
    expect(employee(ctxOf({ me: "max meister" }), "mir").partner_id).toBe(MAX.id);
    expect(employee(ctxOf({ me: "Max Meister" }), "Eva").partner_id).toBe(EVA.id);
  });

  it("'ich' without a mapped employee, or with one HERO does not know, is an error", () => {
    expect(() => employee(ctxOf(), "ich")).toThrow(/keinem Mitarbeiter zugeordnet/);
    expect(() => employee(ctxOf({ me: "Karl Unbekannt" }), "ich")).toThrow(/keinem Mitarbeiter zugeordnet/);
  });

  it("a part of a name must be unambiguous", () => {
    expect(() => employee(ctxOf(), "e")).toThrow(/'e' ist nicht eindeutig/);
    expect(() => employee(ctxOf(), "Moritz")).toThrow(/gibt es nicht/);
  });

  it("nobody named: the mapped employee, and only without a mapping the owner of the HERO key", () => {
    expect((defaultPartner as any)(ctxOf({ me: "Eva Gesell" }))).toBe(EVA.id);
    expect((defaultPartner as any)(ctxOf())).toBe(OWNER.id);
    // a login like "Büro" that is no HERO employee: appointments and jobs go to the key's owner (hours do not, see below)
    expect((defaultPartner as any)(ctxOf({ me: "Karl Unbekannt" }))).toBe(OWNER.id);
  });

  it("log_time without employee books on the signed-in employee", async () => {
    await run("log_time", { project_match_id: 1, start: "2026-12-01T07:00", hours: 2 }, { me: "Eva Gesell" });
    expect(hero.sent("update_tracking_time")[0].t.partner_id).toBe(EVA.id);
  });

  it("log_time without employee fails when the login names nobody HERO knows, instead of booking on the key's owner", async () => {
    const args = { project_match_id: 1, start: "2026-12-01T07:00", hours: 2 };
    await expect(run("log_time", args, { me: "Karl Unbekannt" })).rejects.toThrow(/den es in HERO nicht gibt\. Den Mitarbeiter ausdrücklich nennen/);
    expect(hero.s.mutations).toHaveLength(0);
    // naming the employee still works
    await run("log_time", { ...args, employee: "Max" }, { me: "Karl Unbekannt" });
    expect(hero.sent("update_tracking_time")[0].t.partner_id).toBe(MAX.id);
  });
});

describe("open invoices and revenue", () => {
  let open: Row;
  let cancelled: Row;
  beforeEach(() => {
    open = hero.invoice(1000, { date: "2026-11-10" });
    open.customer_document_booking.due_date = "2026-11-24";
    cancelled = hero.invoice(2000, { date: "2026-11-11" });
    hero.cancel(cancelled); // HERO keeps the cancelled invoice "open"
    const skonto = hero.invoice(1000, { date: "2026-11-12" });
    skonto.customer_document_booking.payments.push(hero.paid(1166.2, { invoice_discount_value: 23.8 })); // is_open still true in HERO
    hero.invoice(300, { date: "2026-11-13", status_code: 0, customer_document_booking: null }); // a draft
    const paid = hero.invoice(500, { date: "2026-10-05" });
    Object.assign(paid.customer_document_booking, { is_open: false, payments: [hero.paid(595)] });
    hero.invoice(700, { date: "2026-11-14", status_code: 1000 }); // deleted
    hero.offer(9000); // not an invoice at all
  });

  it("list_open_invoices: only what is really owed, gross, with the days overdue", async () => {
    const res = await run("list_open_invoices", {});
    expect(res).toMatchObject({ anzahl: 1, summe: 1190, anzahl_ueberfaellig: 1, summe_ueberfaellig: 1190 });
    expect(res.posten).toMatchObject([{ document_id: open.id, kunde: "Anna Muster", betrag: 1190, netto: 1000, bezahlt: 0, restbetrag: 1190, tage_ueberfaellig: 7 }]);
  });

  it("list_open_invoices: a part payment leaves the rest, and Skonto counts as settled", async () => {
    open.customer_document_booking.payments.push(hero.paid(500, { invoice_discount_value: 10 }));
    const res = await run("list_open_invoices", {});
    expect(res.posten).toMatchObject([{ bezahlt: 510, restbetrag: 680 }]);
    expect(res.summe).toBe(680);
  });

  it("list_open_invoices: a cancelled invoice is no receivable, with or without its Stornorechnung being deleted", async () => {
    expect((await run("list_open_invoices", {})).posten.map((x: Row) => x.document_id)).not.toContain(cancelled.id);
    hero.s.documents.find((x) => x.type === "reversal_invoice")!.status_code = 1000; // the Storno itself was deleted
    expect((await run("list_open_invoices", {})).posten.map((x: Row) => x.document_id)).toEqual([open.id, cancelled.id]);
  });

  it("list_open_invoices: overdue_only and customer_id narrow the list", async () => {
    open.customer_document_booking.due_date = "2026-12-15";
    expect(await run("list_open_invoices", { overdue_only: true })).toMatchObject({ anzahl: 0, summe: 0 });
    expect((await run("list_open_invoices", {})).posten[0]).toMatchObject({ faellig_in_tagen: 14 });
    expect(await run("list_open_invoices", { customer_id: 8 })).toMatchObject({ anzahl: 0 });
    expect(await run("list_open_invoices", { customer_id: 7 })).toMatchObject({ anzahl: 1 });
  });

  it("revenue_report: cancelled, deleted and draft invoices are not revenue; Skonto counts as paid", async () => {
    const res = await run("revenue_report", { start: "2026-01-01", end: "2026-12-31" });
    expect(res.gesamt).toEqual({ rechnungen: 3, netto: 2500, brutto: 2975, bezahlt: 1785, offen: 1190 });
    expect(res.nach_monat).toEqual([
      { monat: "2026-10", rechnungen: 1, netto: 500, brutto: 595, bezahlt: 595, offen: 0 },
      { monat: "2026-11", rechnungen: 2, netto: 2000, brutto: 2380, bezahlt: 1190, offen: 1190 },
    ]);
  });

  it("revenue_report: counts by invoice date within the period", async () => {
    const res = await run("revenue_report", { start: "2026-11-01", end: "2026-11-10", group_by: "kunde" });
    expect(res.gesamt).toMatchObject({ rechnungen: 1, netto: 1000 });
    expect(res.nach_kunde).toMatchObject([{ kunde: "Anna Muster", netto: 1000, offen: 1190 }]);
  });
});
