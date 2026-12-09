// The write side of the capability check: one case per HERO write operation, then every MCP tool.
// Cases run in order (create, change, then clean up), sharing the ids they create through `fx`.
// Any HERO write operation without a case is reported as untested, so none can slip through.
import type { Schema } from "../src/hero";
import { type Called, fx, judge, record, sleep, type Status, tool, toolNames, write } from "./capabilities";

/** Operations that send e-mail run only with --with-mails, so routine runs don't fill anyone's inbox. */
const WITH_MAILS = process.argv.includes("--with-mails");

const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
const at = (offset: number, hour: number) => `${day(offset)}T${String(hour).padStart(2, "0")}:00:00+01:00`;
const done = new Set<string>();

type Args = Record<string, unknown>;
interface Opts {
  /** Store ids from the result for later cases. */
  keep?: (result: any) => void;
  /** When the call "works" (default: a non-null result). */
  worked?: (result: any) => boolean;
  /** Extra evidence for the report. */
  note?: string;
  /** Name in the report, when one operation is tested twice (e.g. as a soft delete). */
  label?: string;
}

/** Run one HERO write operation; args as a function returning undefined means an earlier step it needs failed. */
async function step(name: string, args: Args | (() => Args | undefined), opts: Opts = {}): Promise<Called | undefined> {
  done.add(name);
  const a = typeof args === "function" ? args() : args;
  if (!a) {
    record("write", name, { status: "untested", note: "needs data an earlier step should have created (see above)" });
    return undefined;
  }
  const c = await write(name, a);
  const r = judge(c, opts.worked);
  if (r.status === "works") opts.keep?.(c.data?.result);
  record("write", opts.label ?? name, opts.note ? { ...r, note: `${opts.note} ${r.note}` } : r);
  await sleep(150);
  return c;
}

const skip = (name: string, status: Status, note: string) => (done.add(name), record("write", name, { status, note }));
const need = <T>(...v: T[]) => v.every((x) => x !== undefined && x !== null);
const gql = async (query: string, variables: Args = {}) => (await tool("graphql_query", { query, variables })).data ?? {};

const PDF = btoa("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
// A 2×2 red PNG.
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==";

/** Upload a small file through HERO's lead API (the only way to get a file uuid) and return its uuid. */
async function uploadFile(filename: string, content_base64: string): Promise<string | undefined> {
  const r = await tool("upload_file", { filename, content_base64 });
  return r.ok ? r.data?.file_upload_uuid : undefined;
}
const uploadPdf = (filename: string) => uploadFile(filename, PDF);

export async function mutationCases(schema: Schema) {
  const setup = await gql(`{ company { measures { id short } } user { id partner { id } } document_types(show_deleted: false) { id name base_type }
    calendar_event_categories(show_deleted: false) { id } notifications(first: 3) { id } tracking_times_categories(first: 1) { id } }`);
  fx.partnerId = setup.user?.partner?.id;
  fx.userId = setup.user?.id;
  const measureId = setup.company?.measures?.find((m: any) => m.short === "PRJ")?.id ?? setup.company?.measures?.[0]?.id;
  const docType = (base: string) => setup.document_types?.find((t: any) => t.base_type === base)?.id;
  const categoryId = setup.calendar_event_categories?.[0]?.id;

  // --- Contacts --------------------------------------------------------------------------------
  await step("create_contact", { contact: { company_name: "MCP-Check GmbH", category: "customer", type: "commercial", email: "mcp-check@example.com" } }, { keep: (r) => (fx.contactId = r.id) });
  await step("update_contact", () => need(fx.contactId) && { contact: { id: fx.contactId, phone_home: "040 123456" } });
  await step("update_contact_accounting", () => need(fx.contactId) && { contact_id: fx.contactId, accounting: { iban: "DE89370400440532013000", bank_name: "Testbank" } });
  await step("create_customer_address", () => need(fx.contactId) && { customer_address: { customer_id: fx.contactId, title: "Baustelle", address: { street: "Teststraße 2", zipcode: "20095", city: "Hamburg" } } }, { keep: (r) => (fx.customerAddressId = r.id) });
  await step("update_customer_address", () => need(fx.customerAddressId) && { customer_address: { id: fx.customerAddressId, customer_id: fx.contactId, title: "Baustelle Nord" } });

  // --- Projects --------------------------------------------------------------------------------
  await step("create_project_match", () => need(fx.contactId) && { project_match: { customer_id: fx.contactId, name: "MCP-Check Projekt", measure_id: measureId } }, { keep: (r) => (fx.projectId = r.id) });
  await step("update_project_match", () => need(fx.projectId) && { project_match: { id: fx.projectId, name: "MCP-Check Projekt (geändert)" } }, {
    worked: (r) => r?.name === "MCP-Check Projekt (geändert)",
  });
  await step("add_project_match_assignments", () => need(fx.projectId, fx.userId) && { project_match_id: fx.projectId, assigned_user_ids: [fx.userId] });
  await step("update_project_match_assignments", () => need(fx.projectId, fx.userId) && { project_match_id: fx.projectId, assigned_user_ids: [fx.userId] });
  await step("delete_project_match_assignments", () => need(fx.projectId, fx.userId) && { project_match_id: fx.projectId, assigned_user_ids: [fx.userId] });
  await step("add_logbook_entry", () => need(fx.projectId) && { logbook_entry: { target: "project_match", target_id: fx.projectId, custom_text: "MCP-Check Logbuch" } });
  await step("add_weather_logbook_entry", () => need(fx.projectId) && { project_match_id: fx.projectId });
  // HERO e-mails the account owner for every export: only on request (verified working on 2026-11-30).
  if (WITH_MAILS) await step("create_project_export", () => need(fx.projectId) && { match_id: fx.projectId, options: ["details"] }, { worked: (r) => r === true });
  else skip("create_project_export", "untested", "not run by default: HERO e-mails the account owner for every export (worked on 2026-11-30; run with --with-mails)");

  // --- Tasks, times, appointments --------------------------------------------------------------
  await step("update_task", () => need(fx.projectId) && { task: { title: "MCP-Check Aufgabe", target_project_match_id: fx.projectId, due_date: at(3, 10) } }, {
    keep: (r) => (fx.taskId = r.id),
    note: "(no id: creates)",
  });
  await step("update_tracking_time", () => need(fx.projectId) && { tracking_time: { project_match_id: fx.projectId, partner_id: fx.partnerId, start: at(0, 8), end: at(0, 9), comment: "MCP-Check" } }, {
    keep: (r) => (fx.timeId = r.id),
    note: "(no id: creates)",
  });
  await step("create_calendar_event", () => need(fx.projectId) && { calendar_event: { project_match_id: fx.projectId, title: "MCP-Check Termin", start: at(2, 9), end: at(2, 10), category_id: categoryId } }, {
    keep: (r) => (fx.eventId = r.id),
    note: "[deprecated by HERO]",
  });
  await step("update_calendar_event", () => need(fx.eventId) && { calendar_event: { id: fx.eventId, title: "MCP-Check Termin (geändert)", start: at(2, 9), end: at(2, 11), category_id: categoryId } }, {
    note: "[deprecated by HERO]",
  });

  // --- Field service ---------------------------------------------------------------------------
  await step("create_field_service_job", () => need(fx.contactId) && { job: { customer_id: fx.contactId, project_match_id: fx.projectId, title: "MCP-Check Auftrag", start: at(4, 8), end: at(4, 12), type: "maintenance" } }, {
    keep: (r) => ((fx.jobId = r.id), (fx.serviceObjectId = r.service_object_id || fx.serviceObjectId)),
  });
  await step("update_field_service_job", () => need(fx.jobId) && { job: { id: fx.jobId, title: "MCP-Check Auftrag (geändert)" } });
  await step("add_field_service_job_assignment", () => need(fx.jobId, fx.partnerId) && { job_id: fx.jobId, partner_id: fx.partnerId });
  await step("remove_field_service_job_assignment", () => need(fx.jobId, fx.partnerId) && { job_id: fx.jobId, partner_id: fx.partnerId });
  await step("create_field_service_checklist", () => need(fx.jobId) && { job_id: fx.jobId, checklist: { name: "MCP-Check Liste", data: { entries: [{ label: "Tür schließt", type: "checkbox" }] } } }, {
    keep: (r) => (fx.checklistId = r.id),
  });
  await step("update_field_service_checklist", () => need(fx.checklistId) && { checklist: { id: fx.checklistId, name: "MCP-Check Liste (geändert)" } });
  await step("create_field_service_checklist_template", { checklist_template: { name: "MCP-Check Vorlage", data: { entries: [{ label: "Sichtprüfung", type: "checkbox" }] } } }, {
    keep: (r) => (fx.checklistTemplateId = r.id),
    note: "with an entry:",
  });
  if (!fx.checklistTemplateId)
    await step("create_field_service_checklist_template", { checklist_template: { name: "MCP-Check Vorlage", data: { entries: [] } } }, {
      keep: (r) => (fx.checklistTemplateId = r.id),
      label: "create_field_service_checklist_template (empty)",
      note: "without entries; with entries HERO fails on every format tried (label/type, +options, +id/uuid, text, headline):",
    });
  await step("update_field_service_checklist_template", () => need(fx.checklistTemplateId) && { checklist_template: { id: fx.checklistTemplateId, name: "MCP-Check Vorlage (geändert)" } });
  await step("update_field_service_object", () =>
    fx.serviceObjectId ? { service_object: { id: fx.serviceObjectId, name: "MCP-Check Objekt" } } : { service_object: { name: "MCP-Check Objekt", customer_id: fx.contactId, project_match_id: fx.projectId } }, {
    keep: (r) => (fx.serviceObjectId ??= r.id),
    note: fx.serviceObjectId ? "" : "(no id: creates)",
  });

  // --- Documents -------------------------------------------------------------------------------
  await step("create_document", () => need(fx.projectId, docType("offer")) && {
    input: { document_type_id: docType("offer"), project_match_id: fx.projectId, publish: false },
    actions: [{ add_product_position: { name: "MCP-Check Position", unit_type: "Stk", quantity: 1, net_price: 10, vat_percent: 19 } }],
  }, { keep: (r) => (fx.draftId = r.customer_document_id), note: "(draft, not published)" });
  const publish = (base: string, label: string) =>
    step("create_document", () => need(fx.projectId, docType(base)) && {
      input: { document_type_id: docType(base), project_match_id: fx.projectId, publish: true },
      actions: [
        { set_recipient: { company_name: "MCP-Check GmbH", title: "", first_name: "", last_name: "", street: "Teststraße 1", zipcode: "20095", city: "Hamburg" } },
        { add_product_position: { name: "MCP-Check Position", unit_type: "Stk", quantity: 1, net_price: 100, vat_percent: 19 } },
      ],
    }, { label, keep: (r) => (fx[`${base}Id`] = r.customer_document_id) });
  await publish("offer", "create_document (offer, published)");
  await sleep(3000); // publishing renders the PDF in the background
  await step("create_document_note", () => need(fx.offerId) && { document_id: fx.offerId, note: "MCP-Check Notiz" });
  await step("update_document_note", () => need(fx.offerId) && { document_id: fx.offerId, note: "MCP-Check Notiz (geändert)" });
  await step("delete_document_note", () => need(fx.offerId) && { document_id: fx.offerId }, { worked: (r) => r === true });

  await step("submit_document_signature", () => need(fx.offerId) && {
    document_id: fx.offerId,
    signature_node: { uid: crypto.randomUUID(), title: "Unterschrift", type: "signature", mime: "image/png", signature: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", signatureDate: day(0) },
  });
  await publish("invoice", "create_document (invoice, published)");
  await sleep(3000);
  await step("transition_payment_relevance_status", () => need(fx.invoiceId) && { document_id: fx.invoiceId, target_status: "NOT_RELEVANT" }, { note: "invoice:" });
  await step("create_payment", () => need(fx.invoiceId) && { document_id: fx.invoiceId, payment: { value: 119, paid_date: day(0) } });
  await step("transition_customer_document_status", () => need(fx.offerId) && { document_id: fx.offerId, target_status_code: "WON" }, { note: "offer → WON:" });

  // --- Files -----------------------------------------------------------------------------------
  fx.fileUuid = await uploadPdf("mcp-check.pdf");
  await step("upload_document", () => need(fx.fileUuid, fx.projectId) && {
    document: { document_type_id: docType("generic"), project_match_id: fx.projectId, use_next_number: true },
    file_upload_uuid: fx.fileUuid,
    target: "project_match",
    target_id: fx.projectId,
  }, { keep: (r) => (fx.uploadedDocId = r.id) });
  fx.fileUuid2 = await uploadPdf("mcp-check-2.pdf");
  await step("associate_file_uploads", () => need(fx.fileUuid2, fx.projectId) && { associations: [{ file_upload_uuid: fx.fileUuid2, target: "project_match", target_id: fx.projectId }] }, {
    keep: (r) => (fx.fileId = r?.[0]?.id),
  });
  fx.fileUuid3 = await uploadPdf("mcp-check-3.pdf");
  await step("upload_image", () => need(fx.fileUuid3, fx.projectId) && { file_upload_uuid: fx.fileUuid3, target: "project_match", target_id: fx.projectId }, {
    note: "(a PDF as image)",
  });
  fx.pngUuid = await uploadFile("mcp-check.png", PNG);
  await step("upload_image", () => need(fx.pngUuid, fx.projectId) && { file_upload_uuid: fx.pngUuid, target: "project_match", target_id: fx.projectId }, {
    keep: (r) => (fx.imageId = r.id),
    label: "upload_image (PNG)",
  });
  await step("update_file_upload", () => need(fx.fileId) && { id: fx.fileId, filename: "mcp-check-umbenannt.pdf" });
  await step("rotate_image", () => need(fx.imageId) && { id: fx.imageId, direction: "right" });

  // --- Articles, services, stock ---------------------------------------------------------------
  await step("create_supply_product_version", { supply_product_version: { nr: "MCP-CHECK-1", base_price: 5, list_price: 9.9, vat_percent: 19, base_data: { name: "MCP-Check Artikel", unit_type: "Stk" } } }, {
    keep: (r) => (fx.productId = r.product_id),
  });
  await step("update_supply_product_version", () => need(fx.productId) && { supply_product_version: { product_id: fx.productId, list_price: 12.5, base_data: { name: "MCP-Check Artikel" } } }, {
    worked: (r) => r?.list_price === 12.5,
  });
  await step("create_supply_service", { supply_service: { name: "MCP-Check Leistung", nr: "MCP-L-1", unit_type: "Std", net_price_per_unit: 55, is_fixed_net_price: true, vat_percent: 19 } }, {
    keep: (r) => (fx.serviceId = r.id),
    worked: (r) => r?.id != null,
  });
  await step("update_supply_service", () => need(fx.serviceId) && { supply_service: { id: fx.serviceId, name: "MCP-Check Leistung", net_price_per_unit: 60, is_fixed_net_price: true } }, {
    worked: (r) => r?.net_price_per_unit === 60,
  });
  await step("create_stock_material", { stock_material: { name: "MCP-Check Material", unit_type: "Stk", min_stock: 1 } }, { keep: (r) => (fx.stockId = r.id) });
  await step("update_stock_material", () => need(fx.stockId) && { stock_material: { id: fx.stockId, name: "MCP-Check Material", min_stock: 2 } });

  // --- Receipts (incoming invoices) ------------------------------------------------------------
  // A receipt wants a temporary upload, a supplier (a contact of category "supplier") and, to be
  // approved, a book account on every position.
  const supplier = (await write("create_contact", { findExisting: true, contact: { company_name: "MCP-Check Lieferant GmbH", category: "supplier", type: "commercial", email: "mcp-check-lieferant@example.com" } })).data?.result?.id;
  fx.supplierId = supplier;
  const bookAccount = (await gql(`{ bookaccounts(first: 1) { id } }`)).bookaccounts?.[0]?.id;
  fx.receiptFileUuid = await uploadPdf("mcp-check-beleg.pdf");
  await step("Receipt_CreateReceipt", () => need(supplier, fx.receiptFileUuid) && {
    input: {
      category: "INVOICE", number: "MCP-CHECK-ER-1", customerId: supplier, receiptDate: day(0), serviceDate: day(0), dueDate: day(14),
      statedTotalGross: 119, statedTotalNet: 100, statedTotalVat: 19, currency: "EUR", fileUploadUuid: fx.receiptFileUuid,
      receiptPositions: [{ value: 119, vat: 19, vatIncl: true, description: "MCP-Check Material", bookAccountId: bookAccount, projectMatchId: fx.projectId }],
    },
  }, { keep: (r) => (fx.receiptId = Number(r.id)), note: "(with file, supplier and book account)" });
  await step("Receipt_UpdateReceipt", () => need(fx.receiptId) && { input: { id: fx.receiptId, number: "MCP-CHECK-ER-1b" } });
  if (fx.receiptId && !fx.receiptPositionId) {
    const p = await gql(`query($i:Int!){ Receipt_Receipt(id:$i){ receiptPositions { id } } }`, { i: Number(fx.receiptId) });
    fx.receiptPositionId = p.Receipt_Receipt?.receiptPositions?.[0]?.id;
  }
  await step("Receipt_SetPositionDivision", () =>
    fx.receiptPositionId ? { input: { positionId: Number(fx.receiptPositionId), fractions: [{ projectMatchId: fx.projectId, quantity: 1 }] } } : undefined);
  await step("Receipt_ApproveReceipt", () => need(fx.receiptId) && { input: { receiptId: fx.receiptId } });

  // --- Absences, wage groups -------------------------------------------------------------------
  await step("Absence_CreateAbsence", () => need(fx.partnerId) && { input: { partnerId: String(fx.partnerId), start: day(30), end: day(31), type: "vacation", comment: "MCP-Check" } }, {
    keep: (r) => (fx.absenceId = r.id),
  });
  await step("Absence_UpdateAbsence", () => need(fx.absenceId) && { input: { absenceId: String(fx.absenceId), start: day(30), end: day(32), type: "vacation" } });
  await step("Absence_ChangeAbsenceStatus", () => need(fx.absenceId) && { input: { absenceId: String(fx.absenceId), status: 0 } });
  await step("create_absence", { absence: { start: day(40), end: day(40), start_budget: "full_day", end_budget: "full_day", status: "draft", type: "vacation", comment: "MCP-Check" } }, {
    keep: (r) => (fx.legacyAbsenceId = r.id),
  });
  await step("update_absence", () => need(fx.legacyAbsenceId) && { absence: { id: fx.legacyAbsenceId, start: day(40), end: day(41), start_budget: "full_day", end_budget: "full_day", status: "draft", type: "vacation" } });
  await step("WageGroup_SaveWageGroup", { input: { name: "MCP-Check Lohngruppe", wageCostPrice: 30, wagePerHour: 55 } }, { keep: (r) => (fx.wageGroupId = r.id) });

  // --- Folders, custom fields, templates, calendar imports, project types ----------------------
  await step("FileUploadFolder_CreateFileUploadFolder", { name: "MCP-Check Ordner" }, { keep: (r) => (fx.folderId = r.id) });
  await step("FileUploadFolder_UpdateFileUploadFolder", () => need(fx.folderId) && { id: String(fx.folderId), name: "MCP-Check Ordner (geändert)" });
  // HERO cannot delete a custom field schema, so an existing one is reused instead of adding one per run.
  fx.cfSchemaId = (await gql(`{ custom_fields_schemas(last: 1) { schemaId } }`)).custom_fields_schemas?.[0]?.schemaId;
  if (fx.cfSchemaId) skip("create_custom_field_schema", "untested", "not run: a schema exists and HERO cannot delete schemas (worked on 2026-11-30)");
  else await step("create_custom_field_schema", { relates: "project" }, { keep: (r) => (fx.cfSchemaId = r.schemaId ?? r.id) });
  await step("add_custom_fields_to_schema", () => need(fx.cfSchemaId) && { schemaId: String(fx.cfSchemaId), properties: [{ label: "MCP-Check Feld", position: 1, type: "text" }] }, {
    keep: (r) => (fx.cfPropertyUuid = r.properties?.find?.((p: any) => p.label?.startsWith("MCP-Check"))?.uuid),
  });
  if (fx.cfSchemaId && !fx.cfPropertyUuid) {
    const s = await gql(`{ custom_fields_schemas(last: 5) { schemaId properties { uuid label } } }`);
    fx.cfPropertyUuid = s.custom_fields_schemas?.find((x: any) => String(x.schemaId) === String(fx.cfSchemaId))?.properties?.find((p: any) => p.label?.startsWith("MCP-Check"))?.uuid;
  }
  await step("update_custom_fields_in_schema", () => need(fx.cfSchemaId, fx.cfPropertyUuid) && { schemaId: String(fx.cfSchemaId), properties: [{ uuid: fx.cfPropertyUuid, label: "MCP-Check Feld (geändert)" }] });
  await step("set_custom_field_value", () => need(fx.cfSchemaId, fx.cfPropertyUuid, fx.projectId) && { schemaId: String(fx.cfSchemaId), relationId: fx.projectId, properties: [{ propertyUuid: fx.cfPropertyUuid, value: "42" }] });
  await step("create_email_template", { email_template: { name: "MCP-Check Vorlage", subject: "MCP-Check", body: "<p>Test</p>", context: "project_match", file_upload_id: 0 } }, {
    keep: (r) => (fx.emailTemplateId = r.id),
  });
  await step("update_email_template", () => need(fx.emailTemplateId) && { email_template: { id: fx.emailTemplateId, name: "MCP-Check Vorlage", subject: "MCP-Check (geändert)", body: "<p>Test</p>", context: "project_match", file_upload_id: 0 } });
  // A public calendar HERO can fetch (German holidays); example.com is refused as unreachable.
  const ICS = "https://calendar.google.com/calendar/ical/de.german%23holiday%40group.v.calendar.google.com/public/basic.ics";
  await step("create_calendar_import", { calendar_import: { title: "MCP-Check Import", resource: "partner", url: ICS }, partner_ids: [fx.partnerId] }, {
    note: "16 resource formats tried (partner, ids, URL, JSON …), all \"invalid\"; probably a company resource id, and this account has none (the API cannot create one):",
    keep: (r) => (fx.calendarImportUid = r.uid),
  });
  await step("update_calendar_import", () => need(fx.calendarImportUid) && { calendar_import: { uid: fx.calendarImportUid, title: "MCP-Check Import (geändert)", resource: "partner", url: ICS } });
  await step("create_project_type", { project_type: { name: "MCP-Check Typ", name_plural: "MCP-Check Typen", is_active: true } }, { keep: (r) => (fx.projectTypeId = r.id) });
  await step("update_project_type", () => need(fx.projectTypeId) && { project_type: { id: fx.projectTypeId, name: "MCP-Check Typ", name_plural: "MCP-Check Typen", is_active: false } }, {
    note: "(deactivated again)",
  });

  // --- Account-level and outward-facing --------------------------------------------------------
  const me = await gql(`{ company { name } user { email partner { first_name last_name } } }`);
  await step("update_company", () => need(me.company?.name) && { data: { name: me.company.name } }, { note: "(same name, no change)" });
  await step("update_user_data", () => need(me.user?.partner) && { user_data: { first_name: me.user.partner.first_name, last_name: me.user.partner.last_name } }, { note: "(same name, no change)" });
  await step("read_notifications", () => need(setup.notifications?.[0]?.id) && { ids: [setup.notifications[0].id] });
  await step("unreadNotifications", () => need(setup.notifications?.[0]?.id) && { ids: [setup.notifications[0].id] });
  if (!WITH_MAILS) skip("send_mail", "untested", "not run by default: sends an e-mail (run with --with-mails)");
  else await step("send_mail", () => need(fx.contactId) && { email: { context: "customer", context_id: fx.contactId, recipient_email: "mcp-check@example.com", subject: "MCP-Check", body: "Test" } }, {
    note: "(context \"customer\", to example.com, which delivers nowhere)",
  });
  await step("create_calendar_share_link", { categories: "events", events: "own" });
  await step("create_webhook", { webhook: { name: "MCP-Check", target_url: "https://example.com/mcp-check", webhook_trigger: "project_match.created" } }, { keep: (r) => (fx.webhookId = r.id) });
  await step("update_webhook", () => (fx.webhookId ? { webhook: { id: fx.webhookId, name: "MCP-Check (geändert)" } } : undefined));
  await step("Automation_SyncWebhooks", {});
  skip("add_partner", "untested", "not run on purpose: adds an employee login to the company, which can cost a HERO licence");
  skip("update_partner", "untested", "not run on purpose: changes an employee's login data (no test employee to change)");
  await step("delete_company_account", { password: "-" }); // the server blocks it before it reaches HERO
  await step("set_user_password", { old: "-", new: "-" });

}

/** Runs after the read queries and tool checks, which use what the cases above created. */
export async function cleanupCases(schema: Schema) {
  // --- Clean up (each one is itself a test of a delete) ----------------------------------------
  await step("delete_checklist", () => need(fx.checklistId) && { checklist_id: fx.checklistId });
  await step("delete_calendar_event", () => need(fx.eventId) && { id: fx.eventId });
  await step("delete_calendar_import", () => need(fx.calendarImportUid) && { uid: fx.calendarImportUid }, { worked: (r) => r === true });
  await step("delete_document", () => need(fx.draftId ?? fx.uploadedDocId) && { document_id: fx.uploadedDocId ?? fx.draftId });
  await step("remove_custom_field_from_schema", () => need(fx.cfSchemaId, fx.cfPropertyUuid) && { schemaId: String(fx.cfSchemaId), propertyUuid: fx.cfPropertyUuid });
  await step("FileUploadFolder_DeleteFileUploadFolder", () => need(fx.folderId) && { id: String(fx.folderId) });
  await step("WageGroup_DeleteWageGroup", () => need(fx.wageGroupId) && { input: { id: String(fx.wageGroupId) } });
  await step("Receipt_DeleteReceipt", () => need(fx.receiptId) && { id: fx.receiptId });
  await step("delete_webhook", () => (fx.webhookId ? { webhook_id: fx.webhookId } : undefined));
  // Soft deletes inside updates (hero_delete routes them) and their effect.
  if (fx.taskId) await step("update_task", { task: { id: fx.taskId, is_deleted: true } }, { worked: (r) => r?.is_deleted === true, note: "", label: "update_task → soft delete" });
  if (fx.timeId) await step("update_tracking_time", { tracking_time: { id: fx.timeId, status_code: 500 } }, { worked: (r) => r?.status_code === 500, label: "update_tracking_time → delete (status 500)" });
  if (fx.productId)
    await step("update_supply_product_version", { supply_product_version: { product_id: fx.productId, is_deleted: true, base_data: { name: "MCP-Check Artikel" } } }, {
      worked: (r) => r?.is_deleted === true,
      label: "update_supply_product_version → soft delete",
    });
  if (fx.serviceId)
    await step("update_supply_service", { supply_service: { id: fx.serviceId, is_deleted: true } }, { worked: (r) => r?.is_deleted === true, note: "", label: "update_supply_service → soft delete" });
  if (fx.supplierId) await write("update_contact", { contact: { id: fx.supplierId, is_deleted: true } });
  if (fx.contactId) await step("update_contact", { contact: { id: fx.contactId, is_deleted: true } }, { worked: (r) => r?.is_deleted === true, note: "", label: "update_contact → soft delete" });
  if (fx.projectId) await step("update_project_match", { project_match: { id: fx.projectId, is_deleted: true } }, { worked: (r) => r?.is_deleted === true, note: "", label: "update_project_match → soft delete" });

  for (const f of schema.mutation?.fields ?? []) if (!done.has(f.name)) skip(f.name, "untested", "no test case written yet");
}

// ---------------------------------------------------------------------------------------------
// Every MCP tool, called the way Claude calls it. Reads always; writes only in the full run.
export async function toolCases(readsOnly: boolean) {
  const seen = new Set<string>();
  const check = async (name: string, args: Args, worked?: (d: any) => boolean, note = "") => {
    seen.add(name);
    const c = await tool(name, args);
    const r = judge(c, worked);
    record("tool", name, note ? { ...r, note: `${note} ${r.note}` } : r);
    await sleep(150);
    return c;
  };
  const range = { start: `${day(-200)}T00:00:00+01:00`, end: `${day(30)}T23:59:59+01:00` };

  const st = await check("status", {}, (d) => d?.connected === true && d?.mitarbeiter?.length > 0 && d?.terminkategorien?.length > 0);
  const me = st.data?.mitarbeiter?.[0];
  // In the full run each check must find what the write cases created, not just answer with a list.
  const found = (list: any[] | undefined, hit: (x: any) => boolean) => Array.isArray(list) && (readsOnly || list.some(hit));
  await check("list_projects", { search: "MCP-Check", limit: 5 }, (d) => found(d?.items, (p) => p.id === fx.projectId));
  await check("list_services", { limit: 3 }, (d) => Array.isArray(d?.items));
  await check("describe_schema", { type: "create_contact" }, (d) => d?.write === "create_contact" && d.arguments?.contact);
  await check("graphql_query", { query: "query($n:Int){ contacts(first:$n){ id } }", variables: { n: "2" } }, (d) => Array.isArray(d?.contacts), "(variable as text)");
  await check("dashboard", {}, (d) => d?.offene_posten);
  await check("list_changes", {}, (d) => Array.isArray(d?.aenderungen));
  await check("search", { term: "MCP-Check" }, (d) => d && (readsOnly || d.kontakte?.some((k: any) => k.id === fx.contactId)));
  await check("list_open_invoices", {}, (d) => typeof d?.summe === "number");
  await check("list_payments", { start: day(-30) }, (d) => typeof d?.summe === "number" && Array.isArray(d.zahlungen));
  await check("revenue_report", { start: day(-30), group_by: "kunde" }, (d) => typeof d?.gesamt?.netto === "number" && Array.isArray(d.nach_kunde));
  await check("get_schedule", { start: day(0), end: day(7) }, (d) => Array.isArray(d?.tage));
  if (me) await check("find_free_slots", { employees: [me], duration_hours: 1, start: day(1), end: day(10) }, (d) => Array.isArray(d?.freie_tage));
  seen.add("list_documents (all projects)");
  record("tool", "list_documents (all projects)", judge(await tool("list_documents", { limit: 5 }), (d) => Array.isArray(d?.dokumente)));
  await check("list_receipts", {}, (d) => found(d?.belege, (b) => b.receipt_id === fx.receiptId));
  await check("list_text_templates", { type: "text" }, (d) => d?.anzahl > 0 && d.bausteine.every((b: any) => b.id && b.typ === "text"));
  await check("list_calendar", range, (d) => found(d?.termine, (t) => t.id === fx.eventId));
  await check("list_customers", { search: "MCP-Check", limit: 5 }, (d) => found(d?.kontakte, (k) => k.id === fx.contactId));
  await check("list_articles", { search: "MCP-CHECK", limit: 5 }, (d) => found(d?.artikel, (a) => a.product_id === fx.productId));
  await check("list_jobs", { project_match_id: fx.projectId }, (d) => found(d?.auftraege, (j) => j.id === fx.jobId));
  if (fx.projectId) {
    await check("get_project", { nr_or_id: String(fx.projectId) }, (d) => d?.project_match_id === fx.projectId && Array.isArray(d.logbuch), "(id as text)");
    await check("list_documents", { project_match_id: fx.projectId }, (d) => found(d?.dokumente, (x) => x.document_id === fx.invoiceId && x.brutto != null));
    await check("list_time", { project_match_id: fx.projectId }, (d) => found(d?.zeiten, (t) => t.id === fx.timeId));
    await check("list_tasks", { project_match_id: fx.projectId }, (d) => found(d?.aufgaben, (t) => t.id === fx.taskId && t.projekt));
    await check("list_time", { start: day(-1), end: day(0) }, (d) => d?.je_projekt?.length > 0 || readsOnly, "(all projects, sums)");
  }
  if (fx.contactId) await check("get_customer", { customer_id: fx.contactId }, (d) => d?.id === fx.contactId);
  if (fx.jobId) await check("get_checklists", { job_id: fx.jobId }, (d) => found(d?.checklisten, (c) => c.id === fx.checklistId));
  if (fx.invoiceId) {
    await check("get_payment_status", { document_id: fx.invoiceId }, (d) => typeof d?.restbetrag === "number");
    await check("download_document", { document_id: fx.invoiceId }, (d) => /^https:/.test(d?.url ?? ""));
  }
  if (fx.fileUuid) {
    seen.add("download_document (file)");
    record("tool", "download_document (file)", judge(await tool("download_document", { file_upload_uuid: fx.fileUuid }), (d) => /^https:/.test(d?.url ?? "")));
  }

  if (!readsOnly) {
    const c = await check("create_customer", { email: "mcp-check-tool@example.com", first_name: "Tina", last_name: "Toolcheck", street: "Teststraße 3", zip_code: "20095", city: "Hamburg", company: "MCP-Check Tool GmbH", phone: "040 555 01 23", note: "MCP-Check" }, (d) => d?.id);
    const customerId = c.data?.id;
    const p = customerId ? await check("create_project", { customer_id: customerId, name: "MCP-Check Tool-Projekt" }, (d) => d?.project_match_id) : undefined;
    const pm = p?.data?.project_match_id ?? fx.projectId;
    const offer = await check("create_offer", { project_match_id: pm, positions: [{ name: "MCP-Check", unit: "Stk", quantity: "2", unit_price: "19,90" }] }, (d) => d?.document_id, "(numbers as text)");
    await check("create_offer", { project_match_id: pm, prices_are_gross: true, positions: [{ name: "MCP-Check brutto", unit: "pauschal", quantity: 1, unit_price: 150 }, { name: "MCP-Check brutto", unit: "Stk", quantity: 3, unit_price: 41.53 }] }, (d) => d?.brutto === 274.59, "(gross prices)");
    await sleep(2000);
    // catalogue positions, a new version of an offer, its status, partial and final invoice, reminder
    const svcNr = `MCP-CHK-${Date.now().toString(36).toUpperCase()}`;
    const svc = await check("create_service", { nr: svcNr, name: "MCP-Check Stammleistung", unit: "m²", price: 12.5 }, (d) => d?.preis_netto === 12.5);
    if (svc.data?.id) {
      const so = await check("create_offer", { project_match_id: pm, positions: [{ nr: svcNr, quantity: 10 }, { name: "MCP-Check frei", unit: "Stk", quantity: 1, unit_price: 75 }] }, (d) => d?.netto === 200 && d?.aus_dem_stamm?.length === 1, "(from the catalogue)");
      await sleep(2000);
      if (so.data?.document_id) {
        await check("get_document", { document_id: so.data.document_id }, (d) => d?.positionen?.length === 2 && d.positionen[0].nr === svcNr);
        const v2 = await check("copy_offer", { offer_document_id: so.data.document_id, remove_positions: [2], discount_percent: 10 }, (d) => d?.netto === 112.5 && d?.altes_angebot === "Abgelehnt");
        await sleep(2000);
        if (v2.data?.document_id) {
          await check("set_offer_status", { offer_document_id: v2.data.document_id, status: "versendet" }, (d) => d?.status === "Versendet");
          await check("list_offers", { status: "versendet" }, (d) => d?.angebote?.some((x: any) => x.document_id === v2.data.document_id));
          await check("create_order_confirmation", { offer_document_id: v2.data.document_id }, (d) => d?.netto === 112.5 && d?.angebot_status === "Angenommen");
          const part = await check("create_partial_invoice", { offer_document_id: v2.data.document_id, percent: 40 }, (d) => d?.netto === 45);
          await sleep(2000);
          const fin = await check("create_invoice_from_offer", { offer_document_id: v2.data.document_id, project_match_id: pm }, (d) => d?.netto === 67.5 && d?.schlussrechnung === true, "(final invoice, partial deducted)");
          if (part.data?.document_id) await check("create_reminder", { invoice_document_id: part.data.document_id, confirm_duplicate: true }, (d) => d?.zu_rechnung === part.data.nr && d?.offener_betrag > 0);
          for (const x of [part, fin]) if (x?.data?.document_id) await check("cancel_invoice", { invoice_document_id: x.data.document_id }, (d) => d?.storniert === x.data.nr, "(clean-up)");
        }
      }
      await write("update_supply_service", { supply_service: { id: svc.data.id, is_deleted: true } }).catch(() => {});
    }
    await check("set_project_stage", { project_match_id: pm, stage: "Angebotserstellung" }, (d) => /Angebotserstellung/.test(d?.stufe ?? ""));
    const lead = await check("create_lead", { last_name: "Leadcheck", first_name: "Lea", email: "mcp-check-lead@example.com", street: "Teststraße 5", zip_code: "20095", city: "Hamburg", project_name: "MCP-Check Anfrage", request_text: "MCP-Check" }, (d) => d?.project_match_id && d?.logbuch === true);
    if (lead.data?.project_match_id) await write("update_project_match", { project_match: { id: lead.data.project_match_id, is_deleted: true } }).catch(() => {});
    if (lead.data?.customer_id) await write("update_contact", { contact: { id: lead.data.customer_id, is_deleted: true } }).catch(() => {});
    // an invoice needs an accepted offer
    if (offer.data?.document_id) await check("set_offer_status", { offer_document_id: offer.data.document_id, status: "angenommen" }, (d) => d?.status === "Angenommen", "(accepted, so it can be invoiced)");
    const inv = offer.data?.document_id ? await check("create_invoice_from_offer", { offer_document_id: offer.data.document_id, project_match_id: pm }, (d) => d?.document_id) : undefined;
    if (inv?.data?.document_id) await check("record_payment", { document_id: inv.data.document_id }, (d) => d?.restbetrag === 0, "(no amount: pays the rest)");
    if (inv?.data?.document_id) await check("cancel_invoice", { invoice_document_id: inv.data.document_id, confirm_paid: true }, (d) => d?.storniert === inv.data.nr, "(paid invoice: needs confirm_paid)");
    const ls = await check("create_document", { project_match_id: pm, doc_type: "lieferschein", positions: [{ name: "MCP-Check", unit: "Stk", quantity: 1, unit_price: 1 }] }, (d) => d?.document_id);
    await check("log_time", { project_match_id: pm, start: `${day(-3)}T18:00`, hours: 1.5, comment: "MCP-Check", employee: me, confirm_duplicate: true }, (d) => d?.stunden === 1.5, "(local time, hours, employee)");
    const rc = await check("create_receipt", { supplier: "MCP-Check Lieferant GmbH", number: "MCP-CHECK-ER-T", gross: "238", description: "MCP-Check" }, (d) => d?.netto === 200 && d?.brutto === 238);
    const account = (await gql(`{ bookaccounts(first: 300) { name type } }`)).bookaccounts?.find((x: any) => x.type !== "INCOME" && /waren|material/i.test(x.name))?.name;
    if (rc.data?.receipt_id && account) await check("approve_receipt", { receipt_id: rc.data.receipt_id, book_account: account }, (d) => d?.freigegeben === true);
    const rc2 = await tool("create_receipt", { supplier: "MCP-Check Lieferant GmbH", number: "MCP-CHECK-ER-T2", gross: 119, description: "MCP-Check" });
    if (rc2.data?.receipt_id) await check("delete_record", { kind: "receipt", id: rc2.data.receipt_id }, (d) => d?.geloescht);
    if (rc.data?.lieferant_id) await write("update_contact", { contact: { id: rc.data.lieferant_id, is_deleted: true } });
    await check("create_timesheet", { project_match_id: pm }, (d) => d?.document_id);
    const job = await check("create_job", { customer_id: customerId ?? fx.contactId, project_match_id: pm, title: "MCP-Check Tool-Auftrag", start: at(5, 8), end: at(5, 9), job_type: "maintenance" }, (d) => d?.id);
    if (job.data?.id) {
      await check("update_job", { job_id: job.data.id, status: "erledigt", title: "MCP-Check Tool-Auftrag (erledigt)" }, (d) => d?.jetzt?.status === "Erledigt");
      await check("get_job", { job_id: job.data.id }, (d) => d?.titel === "MCP-Check Tool-Auftrag (erledigt)" && Array.isArray(d.checklisten));
    }
    await check("update_project", { project_match_id: pm, note: "MCP-Check Notiz", employees: [me] }, (d) => d?.notiz === "MCP-Check Notiz" && d?.zustaendig?.length > 0);
    if (job.data?.id) await check("create_checklist", { name: "MCP-Check", job_id: job.data.id, items: [{ label: "Sichtprüfung" }] }, (d) => d?.id);
    const art = await check("create_article", { nr: "MCP-CHECK-T1", name: "MCP-Check Tool-Artikel", unit: "Stk", purchase_price: 1, sale_price: 2 }, (d) => d?.product_id);
    if (art.data?.product_id) await check("update_article", { product_id: art.data.product_id, sale_price: 2.5 }, (d) => d?.jetzt?.vk_netto === 2.5);
    const svc2 = `MCP-CHK2-${Date.now().toString(36).toUpperCase()}`;
    const s2 = await check("create_service", { nr: svc2, name: "MCP-Check Leistung zum Ändern", unit: "Std", price: 50 }, (d) => d?.id, "(for update_service)");
    if (s2.data?.id) await check("update_service", { nr: svc2, price: 55 }, (d) => d?.jetzt?.preis_netto === 55);
    const cat = (await gql(`{ calendar_event_categories(show_deleted: false) { name } }`)).calendar_event_categories?.[0]?.name;
    const ev = await check("schedule_appointment", { project_match_id: pm, title: "MCP-Check Tool-Termin", start: at(6, 9), end: at(6, 10), category: cat, employees: [me] }, (d) => d?.id, "(employee by name)");
    if (ev.data?.id) await check("update_appointment", { appointment_id: ev.data.id, start: at(6, 11), end: at(6, 12), title: "MCP-Check verschoben" }, (d) => d?.jetzt?.titel === "MCP-Check verschoben" && String(d.jetzt.start).endsWith("11:00"));
    if (customerId) await check("update_customer", { customer_id: customerId, street: "Testweg 4", zip_code: "20095", city: "Hamburg", note: "MCP-Check geändert" }, (d) => d?.adresse === "Testweg 4, 20095 Hamburg" && d?.notiz === "MCP-Check geändert");
    const task = await check("add_task", { project_match_id: pm, title: "MCP-Check Tool-Aufgabe", due: at(7, 12), employee: me }, (d) => d?.id, "(employee by name)");
    if (task.data?.id) await check("update_task", { task_id: task.data.id, done: true }, (d) => d?.erledigt === true);
    await check("add_logbook_note", { project_match_id: pm, text: "MCP-Check" }, (d) => d?.id);
    const pdf = btoa("%PDF-1.4\n%%EOF\n");
    await check("upload_file", { filename: "mcp-check-tool.pdf", content_base64: pdf, project_match_id: pm }, (d) => d?.file_upload_uuid);
    seen.add("upload_file (as document)");
    record("tool", "upload_file (as document)", judge(await tool("upload_file", { filename: "mcp-check-tool-anhang.pdf", content_base64: pdf, project_match_id: pm, doc_type: "allgemein" }), (d) => d?.document_id));
    await check("hero_write", { write: "add_logbook_entry", arguments: { logbook_entry: { target: "project_match", target_id: String(pm), custom_text: "MCP-Check" } } }, (d) => d?.id, "(id as text)");
    if (ls.data?.document_id) await check("hero_delete", { write: "delete_document", arguments: { document_id: ls.data.document_id } }, (d) => d?.status_code === 1000);
    // Clean up what these tools created, as far as HERO's API allows (projects and invoices stay).
    if (ev.data?.id) await write("delete_calendar_event", { id: ev.data.id });
    if (task.data?.id) await write("update_task", { task: { id: task.data.id, is_deleted: true } });
    if (art.data?.product_id) await write("update_supply_product_version", { supply_product_version: { product_id: art.data.product_id, is_deleted: true, base_data: { name: "MCP-Check Tool-Artikel" } } });
    if (job.data?.id) await write("update_field_service_job", { job: { id: job.data.id, status_code: 1000 } });
    if (customerId) await write("update_contact", { contact: { id: customerId, is_deleted: true } });
  }

  for (const name of await toolNames()) if (!seen.has(name) && !(readsOnly && WRITE_TOOLS.has(name))) record("tool", name, { status: "untested", note: "no test case written yet" });
}

const WRITE_TOOLS = new Set(["create_receipt", "cancel_invoice", "create_customer", "create_project", "create_offer", "create_invoice_from_offer", "record_payment", "create_document", "log_time", "create_timesheet", "create_job", "create_checklist", "create_article", "delete_record", "approve_receipt", "update_project", "update_job", "update_article", "update_service", "create_service", "copy_offer", "set_offer_status", "set_project_stage", "create_partial_invoice", "create_order_confirmation", "create_reminder", "create_lead", "schedule_appointment", "update_appointment", "update_customer", "update_task", "add_task", "add_logbook_note", "upload_file", "hero_write", "hero_delete"]);
