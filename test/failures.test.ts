// What the domain tools do and say when HERO fails in the middle: a read that breaks before a write
// (nothing may be written), a write whose answer is lost (the error must reach the caller as it is), and a
// read-back that breaks after a write (the write must still be reported, or the caller repeats it).
// Played against the in-memory HERO of fake-domain.ts; hero.failNext / hero.respond make it fail.
//
// Tests written as it.fails describe a BUG in src/domain.ts: the comment above each says what goes wrong.
// They assert the behaviour that would be right, so they turn red (and must become plain `it`) once fixed.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { discoverConfig, domainTools } from "../src/domain";
import { ARCHIVE_STEP, type Fake, fakeHero, MAX, NOW, RATE_LIMIT, READ, type Row, SERVER_ERROR, TIMEOUT, TYPE, UNSURE } from "./fake-domain";

let hero: Fake;
let cfg: Row;

const ctxOf = (over: Row = {}): Row => ({ hero, cfg, role: "write", me: null, user: "test@example.com", uploadHosts: [], kv: null, ...over });
const tools = domainTools as any[];
/** Runs a tool the way the server does, as a colleague with the write role unless `over` says otherwise. */
const run = (name: string, args: Row, over: Row = {}): Promise<any> => tools.find((t) => t.name === name).handler(args, ctxOf(over));
/** A new, untouched HERO: for tests that play one failure through several tools. */
const fresh = () => (hero = fakeHero());
/** The names of the mutations the tools sent, in order. */
const sentNames = () => hero.s.mutations.map((m) => m.name);

beforeEach(async () => {
  // Only the clock is faked. The tools' waits (createDocument, record_payment) end at once.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW));
  vi.stubGlobal("setTimeout", (fn: () => void) => { queueMicrotask(fn); return 0; });
  fresh();
  cfg = await (discoverConfig as any)(hero);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const free = { name: "Estrich", unit: "m²", quantity: 10, unit_price: 50 };
/** The four tools that end in createDocument, each with arguments that pass all its checks. */
const DOCUMENT_TOOLS: [string, () => Row][] = [
  ["create_offer", () => ({ project_match_id: 1, positions: [free] })],
  ["create_document", () => ({ project_match_id: 1, doc_type: "rechnung", positions: [free] })],
  ["create_invoice_from_offer", () => ({ offer_document_id: hero.offer(1000).id })],
  ["create_partial_invoice", () => ({ offer_document_id: hero.offer(1000).id, percent: 30 })],
];

describe("a document was created, and reading it back fails", () => {
  it.each(DOCUMENT_TOOLS)("%s: every read after the create fails, the answer still says the document exists and must not be created again", async (name, args) => {
    const input = args();
    hero.failNext(READ.any, SERVER_ERROR, { since: "create_document", times: Infinity });
    const res = await run(name, input);
    const made = hero.s.documents.at(-1)!;
    expect(res).toMatchObject({ document_id: made.id, nr: null, netto: null, brutto: null, pdf_bereit: false });
    expect(res.hinweis).toMatch(new RegExp(`Das Dokument ${made.id} ist ANGELEGT, ließ sich aber gerade nicht zurücklesen\\. Nicht noch einmal anlegen`));
    expect(res.hinweis).not.toMatch(/ACHTUNG/); // no warning about amounts nobody could read
    expect(hero.sent("create_document")).toHaveLength(1);
  });

  it("only the read of the project's stage fails: the document is reported in full, just without the stage", async () => {
    const stage = /project_match\(project_match_id: \$i\) \{ current_project_match_status/;
    expect(await run("create_offer", { project_match_id: 1, positions: [free] })).toMatchObject({ projektstufe: "Angebot" });
    hero.failNext(stage, TIMEOUT, { after: 1 }); // the read after the document exists (there is one before it too)
    const res = await run("create_offer", { project_match_id: 1, positions: [free], confirm_duplicate: true });
    expect(res).toMatchObject({ nr: expect.stringMatching(/^AN-/), netto: 500, brutto: 595, pdf_bereit: true });
    expect(res).not.toHaveProperty("projektstufe");
    expect(res.hinweis).not.toMatch(/ANGELEGT/);
  });

  it("the first read-back is rate-limited, the second works: the answer is complete", async () => {
    hero.failNext(READ.document, RATE_LIMIT, { since: "create_document" });
    const res = await run("create_offer", { project_match_id: 1, positions: [free] });
    expect(res).toMatchObject({ nr: expect.stringMatching(/^AN-/), netto: 500, mwst: 95, brutto: 595, pdf_bereit: true });
    expect(res.hinweis).not.toMatch(/ANGELEGT/);
    expect(hero.sent("create_document")).toHaveLength(1);
  });

  it("HERO does not show the new document yet (empty answer): same as unreadable, with the id", async () => {
    hero.respond(READ.document, { customer_documents: [] }, { since: "create_document", times: Infinity });
    const res = await run("create_offer", { project_match_id: 1, positions: [free] });
    expect(res).toMatchObject({ document_id: hero.s.documents.at(-1)!.id, nr: null, projektstufe: "Angebot" });
    expect(res.hinweis).toMatch(/ANGELEGT.*Nicht noch einmal anlegen/);
  });

  it("the PDF never gets ready (partial answer): number and amounts are there, and the answer says the PDF is still coming", async () => {
    let reads = 0;
    hero.respond(READ.document, (d) => (reads++, { customer_documents: d.customer_documents.map((x: Row) => ({ ...x, file_upload: null })) }), { since: "create_document", times: Infinity });
    const res = await run("create_offer", { project_match_id: 1, positions: [free] });
    expect(res).toMatchObject({ nr: expect.stringMatching(/^AN-/), netto: 500, brutto: 595, pdf_bereit: false });
    expect(res.hinweis).toMatch(/Das PDF wird noch erzeugt/);
    expect(res.hinweis).not.toMatch(/ANGELEGT/);
    expect(reads).toBe(3); // it waits and looks three times, not forever
  });

  // BUG (src/domain.ts, create_invoice_from_offer, the lines after `if (!partials.length) return res;`):
  // when the Schlussrechnung was created but could not be read back, `res.brutto` is null and is counted as
  // 0 €. The answer then gives summe_aller_rechnungen_brutto = only the Abschlagsrechnungen (357 instead of
  // 1190) and tells the person "Alle Rechnungen zusammen ergeben 357 € brutto, das Angebot 1190 €:
  // 833.00 € Unterschied, weil die Mehrwertsteuer je Rechnung gerundet wird. Der Person sagen." – a
  // difference that does not exist, next to the (correct) hint that the invoice exists.
  it("Schlussrechnung created but not readable: the answer does not invent a difference to the offer", async () => {
    const offer = hero.offer(1000);
    hero.partial(300, offer.id);
    hero.failNext(READ.any, SERVER_ERROR, { since: "create_document", times: Infinity });
    const res = await run("create_invoice_from_offer", { offer_document_id: offer.id });
    expect(res).toMatchObject({ schlussrechnung: true, document_id: expect.any(Number) }); // this much is right today
    expect(res.hinweis).toMatch(/ANGELEGT/);
    expect(res.hinweis).not.toMatch(/Unterschied/);
    expect(res.summe_aller_rechnungen_brutto).not.toBe(357);
  });
});

describe("the write itself gets no answer (unclear whether it arrived)", () => {
  it("create_offer, create_document, create_invoice_from_offer, create_partial_invoice: the error reaches the caller word for word, and no second create is sent", async () => {
    for (const [name, args] of DOCUMENT_TOOLS) {
      fresh();
      const input = args();
      hero.failNext(/create_document/, UNSURE);
      await expect(run(name, input), name).rejects.toThrow(UNSURE);
      expect(sentNames(), name).toEqual(["create_document"]);
    }
  });

  it("copy_offer: the old offer is not marked rejected when it is unclear whether the new version exists", async () => {
    const old = hero.openOffer(1000);
    hero.failNext(/create_document/, UNSURE);
    await expect(run("copy_offer", { offer_document_id: old.id, note: "gültig bis Januar" })).rejects.toThrow(UNSURE);
    expect(sentNames()).toEqual(["create_document"]);
    expect(old.status_code).toBe(100);
  });
});

describe("create_invoice_from_offer", () => {
  it("the check for an existing invoice cannot be made (project documents or Stornos unreadable): nothing is created", async () => {
    for (const read of [READ.projectDocs, READ.cancelled]) {
      fresh();
      const offer = hero.offer(1000);
      hero.failNext(read, SERVER_ERROR);
      await expect(run("create_invoice_from_offer", { offer_document_id: offer.id })).rejects.toThrow(SERVER_ERROR);
      expect(hero.s.mutations).toHaveLength(0);
    }
  });
});

describe("record_payment", () => {
  const bill = () => hero.invoice(1000, { date: "2026-11-01" });

  it("the payment is booked, the read-back fails: the answer says booked, do not book again", async () => {
    const invoice = bill();
    hero.failNext(READ.document, TIMEOUT, { since: "create_payment" });
    const res = await run("record_payment", { document_id: invoice.id, amount: 400 });
    expect(res).toMatchObject({ document_id: invoice.id, nr: invoice.nr, erfasst: 400 });
    expect(res.hinweis).toMatch(/Die Zahlung ist GEBUCHT.*Nicht noch einmal buchen; mit get_payment_status nachsehen/);
    expect(hero.sent("create_payment")).toHaveLength(1);
    expect(invoice.customer_document_booking.payments).toHaveLength(1);
  });

  it("whether the invoice is cancelled cannot be read: nothing is booked", async () => {
    const invoice = bill();
    hero.failNext(READ.cancelled, SERVER_ERROR);
    await expect(run("record_payment", { document_id: invoice.id })).rejects.toThrow(SERVER_ERROR);
    expect(hero.s.mutations).toHaveLength(0);
  });

  it("the payment gets no answer: the error is passed on, and it is sent only once", async () => {
    const invoice = bill();
    hero.failNext(/create_payment/, UNSURE);
    await expect(run("record_payment", { document_id: invoice.id, amount: 400 })).rejects.toThrow(UNSURE);
    expect(sentNames()).toEqual(["create_payment"]);
  });

  // BUG (src/domain.ts, record_payment, after the read-back): only a read-back that THROWS is treated as
  // "booked, but not readable". If HERO answers without the invoice (empty list), the answer is built from
  // nothing: nr null, bezahlt_gesamt 0, restbetrag 0, ist_offen null. For a part payment of 400 € on
  // 1190 € the person reads "restbetrag: 0", i.e. the invoice looks settled.
  it("the payment is booked, the read-back comes back empty: the answer does not claim a remaining amount of 0", async () => {
    const invoice = bill();
    hero.respond(READ.document, { customer_documents: [] }, { since: "create_payment" });
    const res = await run("record_payment", { document_id: invoice.id, amount: 400 });
    expect(res).toMatchObject({ erfasst: 400 }); // this much is right today
    expect(res.restbetrag).not.toBe(0);
    expect(res.hinweis).toMatch(/GEBUCHT/);
  });
});

describe("create_lead", () => {
  const lead = { first_name: "Paul", last_name: "Klee", street: "Bergweg 3", zip_code: "50999", city: "Köln", project_name: "Fassade streichen Klee", request_text: "Fassade, ca. 120 m², bis März" };
  const klee = () => hero.s.contacts.find((c) => c.last_name === "Klee");

  it("the customer is created, the project fails: the error names the customer with his id and says the project is missing", async () => {
    hero.failNext(/create_project_match/, SERVER_ERROR);
    await expect(run("create_lead", lead)).rejects.toThrow(new RegExp(`^Kunde Paul Klee \\(id \\d+\\) wurde angelegt, das Projekt aber nicht: ${SERVER_ERROR}$`));
    expect(sentNames()).toEqual(["create_contact", "create_project_match"]);
    expect(klee()).toBeTruthy();
    expect(hero.s.projects).toHaveLength(1); // only the one that was there before
  });

  it("the customer was there already, the project fails: the error says so instead of 'angelegt'", async () => {
    hero.anna.address_id = 70;
    hero.failNext(/create_project_match/, UNSURE);
    await expect(run("create_lead", { ...lead, first_name: "Anna", last_name: "Muster", street: "Hauptstr. 1", zip_code: "50667", city: "Köln" })).rejects.toThrow(/^Kunde Anna Muster \(id 7\) war schon vorhanden, das Projekt aber nicht: HERO did not answer, so it is unclear/);
    expect(sentNames()).toEqual(["create_project_match"]);
  });

  it("the logbook entry fails after the project: no error, the answer lists it under nicht_geklappt", async () => {
    hero.failNext(/add_logbook_entry/, SERVER_ERROR);
    const res = await run("create_lead", lead);
    expect(res).toMatchObject({ customer_id: klee()!.id, kunde: "Paul Klee", kunde_bereits_vorhanden: false, project_match_id: hero.s.projects.at(-1)!.id, projekt: lead.project_name, logbuch: false });
    expect(res.nicht_geklappt).toEqual([`Logbucheintrag: ${SERVER_ERROR}`]);
    expect(res.hinweis).toMatch(/Kunde und Projekt sind angelegt.*nicht alles noch einmal anlegen/);
  });

  it("a photo address this role may not fetch: customer, project and logbook are still created, the photo is reported", async () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    const res = await run("create_lead", { ...lead, photo_urls: ["https://fotos.example/haus.jpg"] });
    expect(res).toMatchObject({ kunde: "Paul Klee", project_nr: hero.s.projects.at(-1)!.project_nr, logbuch: true, fotos_hochgeladen: 0 });
    expect(res.nicht_geklappt).toEqual([expect.stringMatching(/^Foto 1: Dateien von 'fotos\.example' zu laden geht nur mit Admin-Zugang/)]);
    expect(sentNames()).toEqual(["create_contact", "create_project_match", "add_logbook_entry"]);
    expect(hero.s.logbook[0].custom_text).toBe(`Anfrage: ${lead.request_text}`);
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe("copy_offer", () => {
  it("the follow-up documents of the old offer cannot be read: nothing is created", async () => {
    const old = hero.offer(1000);
    hero.failNext(READ.projectDocs, SERVER_ERROR);
    await expect(run("copy_offer", { offer_document_id: old.id, note: "gültig bis Januar" })).rejects.toThrow(SERVER_ERROR);
    expect(hero.s.mutations).toHaveLength(0);
    expect(hero.s.documents).toHaveLength(1);
  });

  it("the new version exists, marking the old one rejected fails: the result comes back and says so", async () => {
    const old = hero.openOffer(1000);
    hero.failNext(/transition_customer_document_status/, SERVER_ERROR);
    const res = await run("copy_offer", { offer_document_id: old.id, note: "gültig bis Januar" });
    expect(res).toMatchObject({ nr: expect.stringMatching(/^AN-/), netto: 1000, ersetzt: old.nr, altes_angebot: "konnte nicht als abgelehnt markiert werden", positionen_uebernommen: 1 });
    expect(res.document_id).not.toBe(old.id);
    expect(old.status_code).toBe(100); // still open in HERO
    expect(hero.s.logbook.map((l) => l.custom_text)).toEqual([`Angebot ${old.nr} wurde durch ${res.nr} ersetzt.`]);
  });
});

describe("create_order_confirmation", () => {
  it("the confirmation exists, marking the offer accepted fails: the result comes back and says so", async () => {
    const offer = hero.openOffer(1000);
    hero.failNext(/transition_customer_document_status/, RATE_LIMIT);
    const res = await run("create_order_confirmation", { offer_document_id: offer.id });
    expect(hero.sent("create_document")[0].i.document_type_id).toBe(TYPE.confirmation);
    expect(res).toMatchObject({ document_id: hero.s.documents.at(-1)!.id, netto: 1000, zu_angebot: offer.nr, angebot_status: "konnte nicht als angenommen markiert werden" });
    expect(offer.status_code).toBe(100);
  });
});

describe("delete_record", () => {
  const admin = { role: "admin" };
  const secondProject = () => hero.s.projects.push({ id: 2, project_nr: "P-2", name: "Küche", type_id: 1, is_deleted: false, customer_id: 7, current_project_match_status: { name: "Angebot" } });
  const failSecond = () => hero.failNext(/update_project_match/, SERVER_ERROR, { after: 1 });

  it("customer with two projects, archiving the second fails: HERO's error is passed on, the first stays archived, the customer is not deleted", async () => {
    secondProject();
    failSecond();
    await expect(run("delete_record", { kind: "customer", id: 7, with_projects: true }, admin)).rejects.toThrow(SERVER_ERROR);
    expect(hero.s.projects.map((p) => p.is_deleted)).toEqual([true, false]);
    expect(hero.sent("update_contact")).toHaveLength(0);
    expect(hero.anna.is_deleted).toBe(false);
    // The retry finishes the job, but its answer only names the project it archived itself.
    await expect(run("delete_record", { kind: "customer", id: 7, with_projects: true }, admin)).resolves.toMatchObject({ geloescht: "Anna Muster", projekte_archiviert: ["P-2"] });
  });

  // BUG (src/domain.ts, delete_record kind 'customer', the loop `for (const pm of projects) { await
  // archiveProject(pm.id); … }`): when archiving a later project fails, the caller gets HERO's bare error
  // ("HERO: Internal server error"). Nothing says that P-1 IS already archived (and its future appointments
  // and open tasks deleted) while the customer and P-2 are untouched. The person hears "it failed" and
  // assumes nothing happened; the retry then reports only P-2 as archived.
  it("customer with two projects, archiving the second fails: the error says which project is already archived", async () => {
    secondProject();
    failSecond();
    await expect(run("delete_record", { kind: "customer", id: 7, with_projects: true }, admin)).rejects.toThrow(/P-1/);
  });

  it("HERO takes the delete of a contact but does not carry it out: that is an error, not a success", async () => {
    hero.s.projects[0].is_deleted = true; // no active project in the way
    hero.respond(/update_contact/, { update_contact: { id: 7 } });
    await expect(run("delete_record", { kind: "customer", id: 7 }, admin)).rejects.toThrow("HERO hat Anna Muster nicht gelöscht.");
    expect(hero.sent("update_contact")).toEqual([{ c: { id: 7, is_deleted: true } }]);
    expect(hero.anna.is_deleted).toBe(false);
  });

  it("whether a project still has open invoices cannot be read: it is not archived", async () => {
    hero.failNext(READ.projectDocs, SERVER_ERROR);
    await expect(run("delete_record", { kind: "project", id: 1 }, admin)).rejects.toThrow(SERVER_ERROR);
    expect(hero.s.mutations).toHaveLength(0);
    expect(hero.sent("update_project_match")).not.toContainEqual({ p: { id: 1, current_project_match_status: { step_id: ARCHIVE_STEP } } });
  });
});

describe("update_customer", () => {
  const move = { customer_id: 7, street: "Neue Str. 2", zip_code: "50668", city: "Köln" };

  it("new address, removing the extra address record HERO leaves behind fails: the change still succeeds", async () => {
    hero.failNext(/update_customer_address/, SERVER_ERROR);
    const res = await run("update_customer", move);
    expect(res).toMatchObject({ id: 7, full_name: "Anna Muster", adresse: "Neue Str. 2, 50668 Köln" });
    expect(sentNames()).toEqual(["update_contact", "update_customer_address"]);
    expect(hero.anna.customer_addresses).toMatchObject([{ is_deleted: false }]); // the extra record is still there
  });

  it("the change of the contact fails: nothing else is sent, no project gets the new address", async () => {
    hero.failNext(/update_contact/, UNSURE);
    await expect(run("update_customer", { ...move, project_match_ids: [1] })).rejects.toThrow(UNSURE);
    expect(sentNames()).toEqual(["update_contact"]);
    expect(hero.anna.address.street).toBe("Hauptstr. 1");
  });

  // BUG (src/domain.ts, update_customer, `const after = await read();`): the last read is what the answer
  // is built from, and it is not protected. If it fails, the caller gets "HERO: Internal server error"
  // although the contact IS changed. (Harmless on a retry, the tool is idempotent, but the person is told
  // the change failed.) If it comes back empty, the tool throws a TypeError instead.
  it("the contact is changed, the final read fails: the answer still says what was changed", async () => {
    hero.failNext(/contacts\(ids/, SERVER_ERROR, { since: "update_contact" });
    const res = await run("update_customer", { customer_id: 7, email: "neu@example.com" }).catch((e) => ({ fehler: String(e.message) }));
    expect(hero.anna.email).toBe("neu@example.com"); // this much is right today
    expect(res).toMatchObject({ id: 7 });
  });
});

describe("create_reminder", () => {
  const overdue = () => {
    const invoice = hero.invoice(1000, { date: "2026-11-01" });
    invoice.customer_document_booking.due_date = "2026-11-15";
    return invoice;
  };
  const mahnungen = () => hero.s.documents.filter((x) => x.type === "dunning");

  it("HERO reports an error for the create, but the Mahnung exists afterwards: success, with its number", async () => {
    const invoice = overdue();
    hero.failNext(/create_document/, "HERO: Für diese Firma sind keine Mahnstufen eingerichtet", { applied: true });
    const res = await run("create_reminder", { invoice_document_id: invoice.id });
    expect(mahnungen()).toHaveLength(1);
    expect(res).toMatchObject({ document_id: mahnungen()[0].id, nr: mahnungen()[0].nr, zu_rechnung: invoice.nr, stufe: "Zahlungserinnerung", offener_betrag: 1190, frist: "2026-12-08" });
    expect(hero.sent("create_document")[0].i.document_type_id).toBe(TYPE.dunning);
  });

  it("HERO reports an error and no Mahnung appears: the error says 'nicht angelegt' and why", async () => {
    const invoice = overdue();
    hero.failNext(/create_document/, SERVER_ERROR);
    await expect(run("create_reminder", { invoice_document_id: invoice.id })).rejects.toThrow(`Die Mahnung wurde nicht angelegt: ${SERVER_ERROR}`);
    expect(mahnungen()).toHaveLength(0);
    expect(hero.sent("create_document")).toHaveLength(1);
  });

  // BUG (src/domain.ts, create_reminder, `const made = (await projectDocs(ctx, inv.project_match_id))…`):
  // whether the Mahnung exists is found out by reading the project's documents, and that read is not
  // protected. If it fails, the caller gets "HERO: Internal server error" although the Mahnung WAS created
  // and has a number. (A retry on the same day is refused as a duplicate, which then tells the truth; a
  // retry on the next day would make a second Mahnung.)
  it("the Mahnung is created, looking for it afterwards fails: the answer does not look like a failed create", async () => {
    const invoice = overdue();
    hero.failNext(READ.projectDocs, SERVER_ERROR, { since: "create_document" });
    const res = await run("create_reminder", { invoice_document_id: invoice.id }).catch((e) => ({ fehler: String(e.message) }));
    expect(mahnungen()).toHaveLength(1);
    // one failed look-up is tried again: the Mahnung is found and reported as created
    expect(res).toMatchObject({ document_id: mahnungen()[0].id, zu_rechnung: invoice.nr });
  });
});

describe("the check for a duplicate or an overlap cannot be made", () => {
  it("log_time, schedule_appointment, add_task, create_job: HERO's error is passed on and nothing is written", async () => {
    const cases: [string, RegExp, Row][] = [
      ["log_time", /tracking_times\(/, { project_match_id: 1, start: "2026-12-01T07:00", hours: 2, employee: "Max" }],
      ["schedule_appointment", /calendar_events\(/, { project_match_id: 1, title: "Aufmaß", start: "2026-12-03T09:00", end: "2026-12-03T10:00", category: "Baustelle" }],
      ["add_task", /\btasks\(/, { project_match_id: 1, title: "Material bestellen", due: "2026-12-05" }],
      ["create_job", /field_service_jobs\(/, { customer_id: 7, title: "Wartung", start: "2026-12-03T08:00", end: "2026-12-03T10:00" }],
    ];
    for (const [name, read, args] of cases) {
      fresh();
      hero.failNext(read, RATE_LIMIT);
      await expect(run(name, args), name).rejects.toThrow(RATE_LIMIT);
      expect(hero.s.mutations, name).toHaveLength(0);
      // and without the failure the same call writes exactly once (so the arguments above are good)
      await run(name, args);
      expect(hero.s.mutations, name).toHaveLength(1);
    }
  });

  // BUG (src/domain.ts, create_job, `const made = (await ctx.hero.gql(… field_service_job(id: $i) …`):
  // the read-back after create_field_service_job is not protected. If it fails, the caller gets "HERO:
  // Internal server error" although the job exists, and jobs cannot be deleted. (A retry with the same
  // title and start is refused as a duplicate; with a corrected title it leaves two jobs.) If the read-back
  // comes back empty, the tool throws a TypeError ("Cannot read properties of null").
  it("create_job: the job is created, reading it back fails: the answer still says the job exists", async () => {
    hero.failNext(/\{ field_service_job\(id/, SERVER_ERROR);
    const res = await run("create_job", { customer_id: 7, title: "Wartung", start: "2026-12-03T08:00", end: "2026-12-03T10:00" }).catch((e) => ({ fehler: String(e.message) }));
    expect(hero.s.jobs).toHaveLength(1); // this much is right today
    expect(res).toMatchObject({ id: hero.s.jobs[0].id });
  });
});

describe("get_project and get_customer", () => {
  beforeEach(() => {
    hero.s.tasks.push({ id: 1, project_match_id: 1, title: "Fliesen bestellen", due_date: "2026-12-04T16:00:00Z" });
    hero.s.events.push({ id: 2, project_match_id: 1, title: "Aufmaß", start: "2026-12-03T09:00:00+01:00", end: "2026-12-03T10:00:00+01:00", partners: [MAX] });
    hero.s.times.push({ id: 3, project_match_id: 1, partner_id: MAX.id, start: "2026-11-30T07:00:00+01:00", end: "2026-11-30T09:00:00+01:00", duration_in_seconds: 7200, status_code: 100 });
    hero.s.receipts.push({ id: 4, internalNumber: "B-4", number: "L-9", listStatus: "OPEN", netValue: 100, value: 119, customerCompanyName: "Baustoff AG", receiptPositions: [{ projectMatchId: 1, valueExclVat: 100 }] });
    hero.invoice(1000, { date: "2026-11-10" });
  });
  const EXTRAS: [string, any, string][] = [
    ["tasks", /\btasks\(/, "aufgaben_offen"],
    ["appointments", /calendar_events\(/, "termine_kommend"],
    ["hours", /tracking_times\(/, "stunden_gebucht"],
    ["open invoices", READ.invoices, "offene_rechnungen"],
    ["receipts", /Receipt_Receipts/, "eingangsbelege"],
  ];

  it("get_project: when one of the extra reads fails, the file comes back without that part and with all the others", async () => {
    const full = await run("get_project", { nr_or_id: 1 });
    expect(full).toMatchObject({ project_match_id: 1, stufe: "Angebot", aufgaben_offen: [{ titel: "Fliesen bestellen" }], termine_kommend: [{ titel: "Aufmaß" }], stunden_gebucht: 2, offene_rechnungen: [{ restbetrag: 1190 }], eingangsbelege: [{ receipt_id: 4 }], materialkosten_netto: 100 });
    for (const [what, read, key] of EXTRAS) {
      hero.failNext(read, SERVER_ERROR);
      const res = await run("get_project", { nr_or_id: 1 });
      expect(res, what).toMatchObject({ project_match_id: 1, project_nr: "P-1", stufe: "Angebot" });
      expect(res, what).not.toHaveProperty(key);
      for (const [, , other] of EXTRAS) if (other !== key) expect(res, `${what}: ${other}`).toHaveProperty(other);
    }
  });

  it("get_project: when the Stornos cannot be read there is no file (a cancelled invoice must not be shown as owed)", async () => {
    hero.failNext(READ.cancelled, SERVER_ERROR);
    await expect(run("get_project", { nr_or_id: 1 })).rejects.toThrow(SERVER_ERROR);
  });

  it("get_customer: when the open invoices cannot be read, the contact comes back without them", async () => {
    expect(await run("get_customer", { customer_id: 7 })).toMatchObject({ offene_posten: { anzahl: 1, summe_brutto: 1190 } });
    hero.failNext(READ.invoices, TIMEOUT);
    const res = await run("get_customer", { customer_id: 7 });
    expect(res).toMatchObject({ id: 7, full_name: "Anna Muster", project_matches: [{ project_nr: "P-1" }] });
    expect(res).not.toHaveProperty("offene_posten");
  });
});

describe("list_open_invoices", () => {
  let open: Row;
  beforeEach(() => {
    open = hero.invoice(1000, { date: "2026-11-10" });
    hero.doc("dunning", 0, { ref: open.id, nr: "M-1", date: "2026-11-28" });
    hero.cancel(hero.invoice(2000, { date: "2026-11-11" }));
  });

  it("the Mahnungen cannot be read: the list comes back complete, only without them", async () => {
    expect((await run("list_open_invoices", {})).posten).toMatchObject([{ document_id: open.id, mahnungen: 1, letzte_mahnung: "M-1 vom 2026-11-28" }]);
    hero.failNext(READ.reminders, SERVER_ERROR);
    const res = await run("list_open_invoices", {});
    expect(res).toMatchObject({ anzahl: 1, summe: 1190, posten: [{ document_id: open.id, restbetrag: 1190 }] });
    expect(res.posten[0]).not.toHaveProperty("mahnungen");
  });

  it("the Stornos cannot be read: an error, never a list that shows a cancelled invoice as open", async () => {
    hero.failNext(READ.cancelled, SERVER_ERROR);
    await expect(run("list_open_invoices", {})).rejects.toThrow(SERVER_ERROR);
  });
});

describe("more calendar entries than one read returns (200)", () => {
  const fill = (n: number) => { hero.s.events = Array.from({ length: n }, (_, i) => ({ id: i + 1, title: `Termin ${i + 1}`, start: "2026-12-04T08:00:00+01:00", end: "2026-12-04T09:00:00+01:00", all_day: false, partners: [MAX] })); };
  const range = { start: "2026-12-04", end: "2026-12-05" };

  it("find_free_slots refuses, because free times would not be reliable; one entry fewer and it answers", async () => {
    fill(200);
    await expect(run("find_free_slots", { employees: ["Max"], duration_hours: 2, ...range })).rejects.toThrow(/mehr Einträge, als auf einmal gelesen werden; freie Zeiten wären so nicht verlässlich\. Den Zeitraum verkürzen/);
    fill(199);
    await expect(run("find_free_slots", { employees: ["Max"], duration_hours: 2, ...range })).resolves.toMatchObject({ freie_tage: [{ tag: "2026-12-04", frei: ["09:00–16:00"] }] });
  });

  it("get_schedule still shows the plan, with a warning that later days may be incomplete", async () => {
    fill(200);
    const res = await run("get_schedule", range);
    expect(res.tage[0].eintraege).toHaveLength(200);
    expect(res.hinweis).toMatch(/^ACHTUNG: Der Zeitraum enthält mehr Einträge, als auf einmal gelesen werden \(200 je Art\); spätere Tage können unvollständig sein/);
    fill(199);
    expect(await run("get_schedule", range)).not.toHaveProperty("hinweis");
  });
});
