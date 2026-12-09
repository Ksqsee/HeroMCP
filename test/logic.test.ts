// Rules of the domain tools that protect money and data, each played through against a small in-memory
// HERO. No network: the tools only ever see ctx.hero.gql, and that is the fake in fake-domain.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogItem, defaultPartner, discoverConfig, domainTools, employee, positionActions } from "../src/domain";
import { ARCHIVE_STEP, EVA, type Fake, fakeHero, MAX, NOW, OWNER, type Row, TODAY, TYPE } from "./fake-domain";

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

  it("an offer that is only written or sent is not invoiced without a clear yes; once accepted it is", async () => {
    const offer = hero.openOffer(1000);
    const args = { offer_document_id: offer.id, project_match_id: 1 };
    await expect(run("create_invoice_from_offer", args)).rejects.toThrow(/noch nicht angenommen \(Status: Erstellt\).*Nichts wurde angelegt/);
    expect(hero.sent("create_document")).toEqual([]);
    Object.assign(offer, { status_code: 300, status_name: "Angenommen" });
    await expect(run("create_invoice_from_offer", args)).resolves.toMatchObject({ netto: 1000 });
    const second = hero.openOffer(500);
    await expect(run("create_invoice_from_offer", { offer_document_id: second.id, project_match_id: 1, confirm_not_accepted: true })).resolves.toMatchObject({ netto: 500 });
  });

  it("an offer already invoiced in full: no new version without a clear yes, and the new version is not invoiced in full again", async () => {
    const first = hero.offer(1000);
    await run("create_partial_invoice", { offer_document_id: first.id, amount: 300 });
    await run("create_invoice_from_offer", { offer_document_id: first.id, project_match_id: 1 });
    const more = { offer_document_id: first.id, add_positions: [{ name: "Zusatz", unit: "Stk", quantity: 1, unit_price: 290 }] };
    await expect(run("copy_offer", more)).rejects.toThrow(/schon abgerechnet .*Nichts wurde angelegt.*eigenes Angebot/);
    const before = hero.sent("create_document").length;
    const v2 = await run("copy_offer", { ...more, confirm_duplicate: true });
    await expect(run("create_invoice_from_offer", { offer_document_id: v2.document_id, project_match_id: 1 })).rejects.toThrow(/neue Version eines Angebots, das schon abgerechnet ist.*w\u00e4re doppelt.*Nichts wurde angelegt/);
    expect(hero.sent("create_document")).toHaveLength(before + 1); // only the copy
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

  it("refuses the same Abschlag twice, also just after midnight when HERO still dates documents yesterday", async () => {
    at("2026-12-01T23:30:00Z"); // 00:30 on 2 December in Germany; HERO (UTC) still writes 1 December
    const offer = hero.offer(1000);
    await run("create_partial_invoice", { offer_document_id: offer.id, percent: 30 });
    await expect(run("create_partial_invoice", { offer_document_id: offer.id, percent: 30 })).rejects.toThrow(/Das gibt es schon: die Abschlagsrechnung RE-\d+ von heute/);
    expect(hero.sent("create_document")).toHaveLength(1);
  });

  it("create_document refuses the same invoice twice in a project, also just after midnight", async () => {
    at("2026-12-01T23:30:00Z");
    const args = { doc_type: "rechnung", project_match_id: 1, positions: [{ name: "Montage", unit: "Std", quantity: 2, unit_price: 60 }] };
    await run("create_document", args);
    await expect(run("create_document", args)).rejects.toThrow(/Das gibt es schon/);
    expect(hero.sent("create_document")).toHaveLength(1);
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

  it("§13b: a catalogue position is written out with its name and price from the Stamm, at 0 % VAT", async () => {
    hero.s.services.push({ id: 1, nr: "1.10", name: "Fliesen legen", description: "<p>im Dünnbett</p>", unit_type: "m²", net_price_per_unit: 50, vat_percent: 19 });
    const res = await run("create_document", { project_match_id: 1, doc_type: "rechnung_13b", positions: [{ nr: "1.10", quantity: 4 }] });
    expect(res).toMatchObject({ netto: 200, mwst: 0, brutto: 200 });
    const [sent] = hero.sent("create_document");
    expect(sent.a).toContainEqual({ add_product_position: { name: "Fliesen legen", description: "im Dünnbett", unit_type: "m²", quantity: 4, net_price: 50, vat_percent: 0 } });
    expect(JSON.stringify(sent.a)).not.toContain("add_existing_service");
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

  it("with job_id the time goes on the job alone: HERO takes a project or a job, never both", async () => {
    hero.s.jobs.push({ id: 77, project_match_id: 0 });
    await run("log_time", { project_match_id: 1, job_id: 77, start: "2026-12-01T07:00", hours: 1, employee: "Max" });
    await run("log_time", { job_id: 77, start: "2026-12-01T09:00", hours: 1, employee: "Max" });
    for (const { t } of hero.sent("update_tracking_time")) {
      expect(t.field_service_job_id).toBe(77);
      expect("project_match_id" in t).toBe(false);
    }
    await expect(run("log_time", { start: "2026-12-01T11:00", hours: 1, employee: "Max" })).rejects.toThrow(/project_match_id/);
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

  it("list_open_invoices: just after German midnight the invoice due yesterday is one day overdue", async () => {
    open.customer_document_booking.due_date = "2026-12-01";
    at("2026-12-01T23:30:00Z"); // 00:30 on 2 December in Germany
    const res = await run("list_open_invoices", {});
    expect(res.posten[0]).toMatchObject({ document_id: open.id, tage_ueberfaellig: 1 });
    expect(res.anzahl_ueberfaellig).toBe(1);
  });

  it("create_customer: the same firm and person told a second time, shorter, is not created again", async () => {
    const full = { company: "Hausverwaltung Nordlicht GmbH", first_name: "Sabine", last_name: "Brinkmann", street: "Am Wall 120", zip_code: "28195", city: "Bremen" };
    const first = await run("create_customer", full);
    expect(first.bereits_vorhanden).toBeUndefined();
    const { first_name, ...shorter } = full;
    for (const again of [shorter, { ...shorter, last_name: undefined }, { ...full, company: undefined, street: "Am Wall" }])
      expect(await run("create_customer", again), JSON.stringify(again)).toMatchObject({ bereits_vorhanden: true, id: first.id });
    expect(hero.sent("create_contact")).toHaveLength(1);
    // another Brinkmann at another firm is someone else
    expect((await run("create_customer", { ...shorter, company: "Malerei Süd GmbH" })).bereits_vorhanden).toBeUndefined();
  });

  it("numbers that are slips are refused before anything is written", async () => {
    const offer = (positions: Row[], more: Row = {}) => run("create_offer", { project_match_id: 1, positions, ...more });
    const line = (more: Row) => ({ name: "Montage", unit: "Std", quantity: 1, unit_price: 100, ...more });
    await expect(offer([line({ vat_percent: 200 })])).rejects.toThrow(/kein g\u00fcltiger Mehrwertsteuersatz/);
    await expect(offer([line({ vat_percent: -19 })])).rejects.toThrow(/kein g\u00fcltiger Mehrwertsteuersatz/);
    await expect(offer([line({ quantity: -2 })])).rejects.toThrow(/Menge -2 ist negativ/);
    await expect(offer([line({ unit_price: 0.33333 })])).rejects.toThrow(/mehr als 4 Nachkommastellen/);
    await expect(run("create_receipt", { supplier: "Holz AG", number: "R-2", gross: 10.005, new_supplier: true })).rejects.toThrow(/mehr als 2 Nachkommastellen/);
    await expect(offer([line({ unit_price: 0 })])).rejects.toThrow(/null oder negativ/);
    await expect(run("create_partial_invoice", { offer_document_id: hero.offer(1000).id, percent: 100.01 })).rejects.toThrow(/mehr als das Angebot/);
    await expect(run("create_receipt", { supplier: "Holz AG", number: "R-1", gross: -50, new_supplier: true })).rejects.toThrow(/gross/);
    await expect(run("log_time", { project_match_id: 1, start: "2026-12-01T07:00", hours: 0.005, employee: "Max" })).rejects.toThrow(/Weniger als eine Minute/);
    expect(hero.s.mutations).toEqual([]);
    // fine prices stay possible: a net price worked out from a gross one, a screw at 8.5 cents
    await expect(offer([line({ quantity: 1200, unit_price: 0.085 })])).resolves.toMatchObject({ netto: 102 });
    // a discount line (negative price) stays possible
    await expect(offer([line({}), line({ name: "Nachlass", unit_price: -10 })])).resolves.toMatchObject({ netto: 90 });
  });

  it("record_payment works in whole cents: 0.004 is nothing, and half a cent above the rest is an overpayment", async () => {
    const inv = hero.invoice(100); // 119.00 gross
    await expect(run("record_payment", { document_id: inv.id, amount: 0.004 })).rejects.toThrow(/mindestens 1 Cent/);
    await expect(run("record_payment", { document_id: inv.id, amount: 119.005 })).rejects.toThrow(/\u00dcberzahlung/);
    expect(hero.sent("create_payment")).toEqual([]);
  });

  it("log_time rounds hours to the nearest minute: 0.33 h is 20 minutes", async () => {
    await run("log_time", { project_match_id: 1, start: "2026-12-01T07:00", hours: 0.33, employee: "Max" });
    expect(hero.sent("update_tracking_time")[0].t.end).toBe("2026-12-01T06:20:00.000Z");
  });

  it("text templates: listed with their placeholders, and used as intro, closing and extra blocks instead of HERO's standard texts", async () => {
    const list = await run("list_text_templates", { search: "vob" });
    expect(list.bausteine).toEqual([{ id: 172321, typ: "text", titel: "Hinweistext - VOB Teil B/C", text: "Es gilt die VOB Teil B/C." }]);
    expect((await run("list_text_templates", {})).bausteine.find((x: Row) => x.id === 757).platzhalter).toEqual(["{{Customer.title_full_name}}"]);
    const line = { name: "Haustür", unit: "Stk", quantity: 1, unit_price: 2000 };
    await run("create_offer", { project_match_id: 1, positions: [line], intro_text_id: 757, extra_text_ids: [172321], outro_text: "Mit freundlichen Grüßen\nLukas Ehling" });
    const [sent] = hero.sent("create_document");
    expect(sent.i.with_defaults).toBe(false);
    const order = sent.a.map((a: Row) => Object.keys(a)[0]);
    // HERO keeps only the first text block above the table: subject and intro go in as one block
    expect(order).toEqual(["set_recipient", "add_text", "add_product_position", "add_text"]);
    expect(sent.a[1].add_text.text).toMatch(/Nr\. \{\{CustomerDocument\.nr\}\}.*\{\{Customer\.title_full_name\}\}/); // subject line, then the intro
    expect(sent.a[3].add_text.text).toBe("<p>Es gilt die VOB Teil B/C.</p><p>Mit freundlichen Grüßen</p><p>Lukas Ehling</p>");
    await expect(run("create_offer", { project_match_id: 1, positions: [line], outro_text_id: 99, confirm_duplicate: true })).rejects.toThrow(/Textbaustein 99 .* gibt es nicht/);
    expect(hero.sent("create_document")).toHaveLength(1);
    // without text arguments nothing changes: HERO's standard texts
    await run("create_offer", { project_match_id: 1, positions: [{ ...line, unit_price: 2100 }] });
    expect(hero.sent("create_document")[1].i.with_defaults).toBe(true);
  });

  it("periods: a German date, a day that does not exist or an end before the start is refused, not silently ignored", async () => {
    for (const tool of ["revenue_report", "list_payments", "list_time", "get_schedule", "list_calendar"]) {
      await expect(run(tool, { start: "01.12.2026", end: "31.12.2026" }), tool).rejects.toThrow(/als 'YYYY-MM-DD'/);
      await expect(run(tool, { start: "2026-02-01", end: "2026-02-30" }), tool).rejects.toThrow(/gibt es nicht/);
      await expect(run(tool, { start: "2026-12-10", end: "2026-12-01" }), tool).rejects.toThrow(/liegt vor start/);
    }
  });

  it("02:30 in the night the clocks go forward does not exist and is refused; the second 02:30 in autumn is taken as winter time", async () => {
    const base = { project_match_id: 1, title: "Notdienst", employee: "Max", category: "Baustelle" };
    await expect(run("schedule_appointment", { ...base, start: "2027-03-28T02:30", end: "2027-03-28T04:00" })).rejects.toThrow(/Uhr von 2 auf 3 Uhr vorgestellt/);
    expect(hero.s.mutations).toEqual([]);
    await run("schedule_appointment", { ...base, start: "2027-10-31T02:30", end: "2027-10-31T03:30" });
    expect(hero.sent("add_calendar_event").length + hero.s.mutations.length).toBeGreaterThan(0);
  });

  it("an appointment or a job needs a time of day: a bare date is refused, nothing is written", async () => {
    await expect(run("schedule_appointment", { project_match_id: 1, title: "Aufma\u00df", start: "2026-12-03", end: "2026-12-03T08:00", employee: "Max", category: "Baustelle" })).rejects.toThrow(/start braucht eine Uhrzeit/);
    await expect(run("create_job", { customer_id: 1, title: "Wartung", start: "2026-12-03T08:00", end: "2026-12-03", employee: "Max" })).rejects.toThrow(/end braucht eine Uhrzeit/);
    expect(hero.s.mutations).toEqual([]);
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
