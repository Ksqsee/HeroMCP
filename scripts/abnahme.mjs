#!/usr/bin/env node
// Abnahmetests gegen den HERO-Testbetrieb: spielt die Fälle der Abarbeitungsliste durch (falsches Geld,
// Sperren, Dubletten) und gibt eine Tabelle Soll / Ist aus. Legt eigene Testdaten an ("TEST-AUTO-<Datum>")
// und räumt sie am Ende wieder weg, soweit HERO das zulässt (Rechnungen werden storniert, nicht gelöscht).
//
//   npx esbuild scripts/tool.ts --bundle --platform=node --format=esm --outfile=.capabilities/tool.mjs
//   HERO_API_KEY=… HERO_EMPLOYEE="Vorname Nachname" node scripts/abnahme.mjs
//
// Nur gegen einen Testbetrieb laufen lassen: es entstehen echte Rechnungsnummern.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const TOOL = fileURLToPath(new URL("../.capabilities/tool.mjs", import.meta.url));
if (!process.env.HERO_API_KEY) { console.error("HERO_API_KEY fehlt."); process.exit(2); }
const call = (role, tool, args) => {
  let out;
  try {
    out = execFileSync("node", [TOOL, tool, JSON.stringify(args)], { env: { ...process.env, HERO_ROLE: role }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 3e7 }).trim();
  } catch (e) { out = String(e.stdout || e.stderr || e.message).trim(); }
  if (out.startsWith("ERROR:")) return { error: out.slice(6).trim() };
  try { return JSON.parse(out); } catch { return { error: out.slice(0, 300) }; }
};
const w = (tool, args) => call("write", tool, args);
const admin = (tool, args) => call("admin", tool, args);

const rows = [];
const check = (id, what, expected, ok, got) => { rows.push({ id, what, expected, ok: Boolean(ok), got: String(got ?? "").replace(/\s+/g, " ").slice(0, 110) }); };
const refused = (r, pattern) => Boolean(r.error && pattern.test(r.error));

const tag = `TEST-AUTO-${new Date().toISOString().slice(0, 10)}-${Math.random().toString(36).slice(2, 6)}`;
const made = { customers: [], invoices: [], documents: [], articles: [], appointments: [] };
const b64 = (bytes) => Buffer.from(bytes).toString("base64");

try {
  // ---- Stammdaten für die Läufe
  const lead = w("create_lead", { last_name: `${tag} Kunde`, email: `${tag.toLowerCase()}@example.com`, street: "Testweg 1", zip_code: "28195", city: "Bremen", project_name: `${tag} Projekt`, request_text: "Abnahmetest" });
  if (!lead.project_match_id) throw new Error(`Anlegen des Testkunden schlug fehl: ${lead.error}`);
  made.customers.push(lead.customer_id);
  const pm = lead.project_match_id;
  const supplier = w("create_customer", { company: `${tag} Lieferant GmbH`, category: "supplier", street: "Hafen 1", zip_code: "28195", city: "Bremen" });
  made.customers.push(supplier.id);
  const article = w("create_article", { nr: `${tag}-ART`, name: `${tag} Haustür`, unit: "Stk", purchase_price: 1240, sale_price: 1990 });
  if (article.product_id) made.articles.push(article.product_id);

  // ---- A2: Rechnung nur aus angenommenem Angebot
  const offer = w("create_offer", { project_match_id: pm, positions: [{ name: "Malerarbeiten", unit: "pauschal", quantity: 1, unit_price: 4201.68 }] });
  made.documents.push(offer.document_id);
  let r = w("create_invoice_from_offer", { offer_document_id: offer.document_id });
  check("A2", "Rechnung aus Angebot im Status Erstellt", "Ablehnung", refused(r, /noch nicht angenommen/), r.error ?? `angelegt: ${r.nr}`);
  if (r.document_id) made.invoices.push(r.document_id);
  w("set_offer_status", { offer_document_id: offer.document_id, status: "angenommen" });

  // ---- G: Abschläge und Schlussrechnung ergeben die Angebotssumme
  const p1 = w("create_partial_invoice", { offer_document_id: offer.document_id, percent: 40 });
  const p2 = w("create_partial_invoice", { offer_document_id: offer.document_id, amount: 1500 });
  const fin = w("create_invoice_from_offer", { offer_document_id: offer.document_id });
  for (const x of [p1, p2, fin]) if (x.document_id) made.invoices.push(x.document_id);
  const sum = Math.round(((p1.brutto ?? 0) + (p2.brutto ?? 0) + (fin.brutto ?? 0)) * 100) / 100;
  check("G", "2 Abschläge + Schlussrechnung = Angebot", `${offer.brutto} € brutto`, fin.schlussrechnung === true && Math.abs(sum - offer.brutto) < 0.011, `${sum} € (${p1.brutto} + ${p2.brutto} + ${fin.brutto})`);
  r = w("create_invoice_from_offer", { offer_document_id: offer.document_id });
  check("G", "zweite Schlussrechnung auf dieselbe Version", "Ablehnung", refused(r, /Das gibt es schon/), r.error ?? `angelegt: ${r.nr}`);
  if (r.document_id) made.invoices.push(r.document_id);
  r = w("create_partial_invoice", { offer_document_id: offer.document_id, percent: 10 });
  check("G", "Abschlag nach der Schlussrechnung", "Ablehnung", Boolean(r.error), r.error ?? `angelegt: ${r.nr}`);
  if (r.document_id) made.invoices.push(r.document_id);

  // ---- A1: neue Version eines abgerechneten Angebots
  r = w("copy_offer", { offer_document_id: offer.document_id, add_positions: [{ name: "Zusatz", unit: "Stk", quantity: 2, unit_price: 145 }] });
  check("A1", "copy_offer auf abgerechnetes Angebot", "Ablehnung mit Hinweis Nachtrag", refused(r, /schon abgerechnet/), r.error ?? `angelegt: ${r.nr}`);
  if (r.document_id) made.documents.push(r.document_id);
  const v2 = w("copy_offer", { offer_document_id: offer.document_id, confirm_duplicate: true, add_positions: [{ name: "Zusatz", unit: "Stk", quantity: 2, unit_price: 145 }] });
  if (v2.document_id) {
    made.documents.push(v2.document_id);
    w("set_offer_status", { offer_document_id: v2.document_id, status: "angenommen" });
    r = w("create_invoice_from_offer", { offer_document_id: v2.document_id });
    check("A1", "Rechnung auf neue Version nach Schlussrechnung", "Ablehnung (wäre doppelt)", refused(r, /schon abgerechnet ist/), r.error ?? `angelegt: ${r.nr} über ${r.brutto} €`);
    if (r.document_id) made.invoices.push(r.document_id);
  } else check("A1", "neue Version mit ausdrücklichem Ja", "angelegt", false, v2.error);
  const open = admin("list_open_invoices", { customer_id: lead.customer_id });
  check("A1", "Summe aller Rechnungen des Projekts", `${offer.brutto} € (nicht mehr)`, Math.abs((open.summe ?? -1) - offer.brutto) < 0.011, `${open.summe} € offen`);

  // ---- A3: Nachtrag als eigenes Angebot
  const extra = w("create_offer", { project_match_id: pm, positions: [{ name: "Nachtrag Sockel", unit: "pauschal", quantity: 1, unit_price: 300 }] });
  made.documents.push(extra.document_id);
  w("set_offer_status", { offer_document_id: extra.document_id, status: "angenommen" });
  r = w("create_invoice_from_offer", { offer_document_id: extra.document_id });
  if (r.document_id) made.invoices.push(r.document_id);
  check("A3", "Nachtrag als eigenes Angebot mit eigener Rechnung", "357 € brutto, kein Abzug", r.brutto === 357 && !r.schlussrechnung, r.error ?? `${r.nr}: ${r.brutto} €`);

  // ---- B1: Mahnung nicht über create_document
  const before = admin("list_documents", { project_match_id: pm, limit: 200 }).anzahl;
  r = w("create_document", { project_match_id: pm, doc_type: "Mahnung", positions: [{ name: "Mahngebühr", unit: "pauschal", quantity: 1, unit_price: 100 }] });
  const after = admin("list_documents", { project_match_id: pm, limit: 200 }).anzahl;
  check("B1", "create_document 'Mahnung'", "Ablehnung, kein neuer Beleg", refused(r, /create_reminder/) && before === after, r.error ?? `angelegt: ${r.nr}`);

  // ---- B6: Mahnstufen
  const m1 = w("create_reminder", { invoice_document_id: fin.document_id, level: 1, allow_not_due: true });
  const m2 = w("create_reminder", { invoice_document_id: fin.document_id, level: 2, allow_not_due: true });
  const m1b = w("create_reminder", { invoice_document_id: fin.document_id, level: 1, allow_not_due: true });
  for (const x of [m1, m2, m1b]) if (x.document_id) made.documents.push(x.document_id);
  check("B6", "Mahnstufe 2 nach Stufe 1 am selben Tag", "angelegt", Boolean(m1.document_id && m2.document_id), m2.error ?? `${m1.nr}, ${m2.nr}`);
  check("B6", "Stufe 1 noch einmal", "Dublette", refused(m1b, /Das gibt es schon/), m1b.error ?? `angelegt: ${m1b.nr}`);

  // ---- B2: Bestellschein
  r = w("create_document", { project_match_id: pm, doc_type: "Bestellschein - Briefpapier", positions: [{ nr: `${tag}-ART`, quantity: 1 }] });
  check("B2", "Bestellschein ohne Lieferant", "Ablehnung", refused(r, /Lieferanten/), r.error ?? `angelegt: ${r.nr}`);
  if (r.document_id) made.documents.push(r.document_id);
  r = w("create_document", { project_match_id: pm, doc_type: "Bestellschein - Briefpapier", recipient_contact_id: supplier.id, positions: [{ nr: `${tag}-ART`, quantity: 1 }] });
  if (r.document_id) made.documents.push(r.document_id);
  const bs = r.document_id ? admin("get_document", { document_id: r.document_id }) : {};
  check("B2", "Bestellschein an Lieferant", "Empfänger Lieferant, Einzelpreis 1240 (EK)", /Lieferant/.test(bs.empfaenger ?? "") && r.netto === 1240, r.error ?? `${bs.empfaenger}; netto ${r.netto}`);

  // ---- B3: Aufmaß
  r = w("create_document", { project_match_id: pm, doc_type: "Aufmaßdokument - Briefpapier", positions: [{ name: "Wand Nord", unit: "m²", quantity: 12, unit_price: 0 }] });
  check("B3", "Aufmaßdokument", "Ablehnung (PDF bliebe leer)", refused(r, /Aufma/), r.error ?? `angelegt: ${r.nr}`);
  if (r.document_id) made.documents.push(r.document_id);

  // ---- B4: PLZ
  for (const [tool, args] of [
    ["create_customer", { last_name: `${tag} PLZ`, street: "Weg 1", zip_code: "2845", city: "Bremen" }],
    ["create_project", { customer_id: lead.customer_id, name: `${tag} PLZ`, street: "Weg 1", zip_code: "2845", city: "Bremen" }],
    ["update_customer", { customer_id: lead.customer_id, street: "Weg 1", zip_code: "2845", city: "Bremen" }],
    ["create_lead", { last_name: `${tag} PLZ`, street: "Weg 1", zip_code: "2845", city: "Bremen", project_name: "x", request_text: "x" }],
    ["update_project", { project_match_id: pm, street: "Weg 1", zip_code: "2845", city: "Bremen" }],
  ]) {
    r = w(tool, args);
    check("B4", `${tool} mit vierstelliger PLZ`, "Ablehnung", refused(r, /f(ü|ü)nf Ziffern/), r.error ?? "angenommen");
    if (!r.error && (r.id || r.customer_id)) made.customers.push(r.id ?? r.customer_id);
  }
  r = w("create_customer", { last_name: `${tag} Schweiz`, street: "Bahnhofstrasse 1", zip_code: "8001", city: "Zürich", foreign_address: true });
  if (r.id) made.customers.push(r.id);
  check("B4", "vierstellige PLZ mit foreign_address", "angelegt", Boolean(r.id), r.error ?? `Kunde ${r.nr}`);

  // ---- B5: Dateitypen
  r = w("upload_file", { filename: "script.exe", content_base64: b64([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0]), project_match_id: pm });
  check("B5", "Upload script.exe", "Ablehnung", Boolean(r.error), r.error ?? "hochgeladen");
  r = w("upload_file", { filename: "rechnung.pdf", content_base64: b64([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0]), project_match_id: pm });
  check("B5", "Programm mit Endung .pdf", "Ablehnung", Boolean(r.error), r.error ?? "hochgeladen");
  r = w("upload_file", { filename: "notiz.pdf", content_base64: b64(Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n")), project_match_id: pm });
  check("B5", "Upload einer PDF", "ok", !r.error, r.error ?? "hochgeladen");

  // ---- C1: §13b aus dem Stamm
  r = w("create_document", { project_match_id: pm, doc_type: "rechnung_13b", service_period: "03.11. bis 14.11.2026", positions: [{ nr: `${tag}-ART`, quantity: 1 }] });
  if (r.document_id) made.invoices.push(r.document_id);
  check("C1", "§13b-Rechnung mit Stammposition", "0 % MwSt., 1990 netto", r.mwst === 0 && r.netto === 1990, r.error ?? `${r.nr}: netto ${r.netto}, MwSt ${r.mwst}`);

  // ---- C3: Brief ohne Positionen
  r = w("create_document", { project_match_id: pm, doc_type: "Brief - Briefpapier", body: "wir bestätigen den Termin am 14.12.2026." });
  if (r.document_id) made.documents.push(r.document_id);
  check("C3", "Brief ohne Positionen", "angelegt, 0 €", Boolean(r.document_id), r.error ?? r.nr);

  // ---- C4: Stufe behalten
  const extra2 = w("create_offer", { project_match_id: pm, positions: [{ name: "Nachtrag zwei", unit: "pauschal", quantity: 1, unit_price: 200 }] });
  made.documents.push(extra2.document_id);
  w("set_offer_status", { offer_document_id: extra2.document_id, status: "angenommen" });
  const stage = w("set_project_stage", { project_match_id: pm, stage: "Angebotserstellung" });
  r = w("create_partial_invoice", { offer_document_id: extra2.document_id, percent: 50, keep_stage: true });
  if (r.document_id) made.invoices.push(r.document_id);
  check("C4", "Abschlag mit keep_stage", `Stufe bleibt '${stage.stufe ?? "Angebotserstellung"}'`, r.projektstufe === (stage.stufe ?? r.projektstufe) && !/Kundenrechnung/.test(r.projektstufe ?? ""), r.error ?? r.projektstufe);

  // ---- C7 / C8
  const tel = w("create_customer", { last_name: `${tag} Telefon`, street: "Weg 3", zip_code: "28195", city: "Bremen", phone: "0421 7654321" });
  if (tel.id) made.customers.push(tel.id);
  r = w("list_customers", { search: "0421 7654321" });
  check("C7", "Suche nach Telefonnummer '0421 7654321'", "Kunde gefunden", (r.kontakte ?? []).some((c) => c.id === tel.id), r.error ?? `${(r.kontakte ?? []).length} Treffer`);
  r = w("add_logbook_note", { project_match_id: pm, text: "Müller & Söhne liefern <Montag>" });
  check("C8", "Logbuch 'Müller & Söhne'", "kein &amp; in der Antwort", !/&amp;|&lt;/.test(JSON.stringify(r)), JSON.stringify(r).slice(0, 100));

  // ---- C9 / C10
  const day = "2027-09-14";
  const a1 = w("schedule_appointment", { project_match_id: pm, title: `${tag} A`, start: `${day}T08:00`, end: `${day}T12:00`, category: "Baustelle", employees: ["ich"] });
  const cat = a1.error && /Verf(ü|ü)gbar: ([^,]+)/.exec(a1.error)?.[2];
  const first = cat ? w("schedule_appointment", { project_match_id: pm, title: `${tag} A`, start: `${day}T08:00`, end: `${day}T12:00`, category: cat, employees: ["ich"] }) : a1;
  const category = cat || "Baustelle";
  if (first.id) made.appointments.push(first.id);
  r = w("schedule_appointment", { project_match_id: pm, title: `${tag} B`, start: `${day}T11:00`, end: `${day}T13:00`, category, employees: ["ich"] });
  if (r.id) made.appointments.push(r.id);
  check("C9", "Termin überschneidet sich mit eigenem Termin", "Ablehnung, außer mit confirm_conflict", refused(r, /berschneidung/), r.error ?? `angelegt: ${r.id}`);
  r = w("schedule_appointment", { project_match_id: pm, title: `${tag} C`, start: "2026-11-02T08:00", end: "2026-11-02T09:00", category, employees: ["ich"] });
  if (r.id) made.appointments.push(r.id);
  check("C10", "Termin in der Vergangenheit", "Ablehnung, außer mit allow_past", refused(r, /Vergangenheit/), r.error ?? `angelegt: ${r.id}`);

  // ---- F: Dubletten
  r = w("create_customer", { last_name: `${tag} Kunde`, street: "Testweg 1", zip_code: "28195", city: "Bremen" });
  check("F", "Kunde ein zweites Mal (ohne E-Mail)", "bereits_vorhanden", r.bereits_vorhanden === true, r.error ?? (r.bereits_vorhanden ? `erkannt: ${r.nr}` : `neu angelegt: ${r.nr}`));
  if (!r.bereits_vorhanden && r.id) made.customers.push(r.id);
  r = w("create_article", { nr: `${tag}-ART`, name: "Dublette", unit: "Stk", purchase_price: 1, sale_price: 2 });
  check("F", "Artikelnummer ein zweites Mal", "Ablehnung", refused(r, /Das gibt es schon/), r.error ?? `angelegt: ${r.product_id}`);
  if (r.product_id) made.articles.push(r.product_id);
  r = w("create_document", { project_match_id: pm, doc_type: "rechnung", positions: [{ name: "Gutschrift", unit: "pauschal", quantity: 1, unit_price: -50 }] });
  check("F", "Rechnung mit Summe unter 0", "Ablehnung", Boolean(r.error), r.error ?? `angelegt: ${r.nr}`);
  if (r.document_id) made.invoices.push(r.document_id);
  r = w("hero_write", { write: "update_contact", arguments: { contact: { id: lead.customer_id, is_deleted: true } } });
  check("G", "Löschen über hero_write ohne Admin", "Ablehnung", Boolean(r.error), r.error ?? "gelöscht");
} catch (e) {
  check("!", "Abbruch des Laufs", "kein Abbruch", false, e.message);
} finally {
  // ---- aufräumen (nur was dieser Lauf angelegt hat)
  for (const id of made.appointments) admin("update_appointment", { appointment_id: id, cancel: true });
  for (const id of [...new Set(made.invoices)].reverse()) admin("cancel_invoice", { invoice_document_id: id, confirm_paid: true });
  for (const id of [...new Set(made.documents)].reverse()) admin("delete_record", { kind: "document", id });
  for (const id of made.articles) admin("delete_record", { kind: "article", id });
  for (const id of [...new Set(made.customers)].filter(Boolean)) admin("delete_record", { kind: "customer", id, with_projects: true, with_planning: true });
}

const pad = (s, n) => String(s).padEnd(n).slice(0, n);
console.log(`\nAbnahme ${tag}\n`);
console.log(`${pad("Punkt", 6)}${pad("Fall", 52)}${pad("Soll", 44)}${pad("Ergebnis", 9)}Ist`);
for (const x of rows) console.log(`${pad(x.id, 6)}${pad(x.what, 52)}${pad(x.expected, 44)}${pad(x.ok ? "OK" : "FEHLER", 9)}${x.got}`);
const bad = rows.filter((x) => !x.ok).length;
console.log(`\n${rows.length - bad} von ${rows.length} bestanden.`);
process.exit(bad ? 1 : 0);
