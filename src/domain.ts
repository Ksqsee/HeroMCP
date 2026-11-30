// @ts-nocheck
// Domain tools taken over unchanged from the earlier hero-mcp Worker (mcp-hub monorepo, servers/hero,
// v2.1.0): dashboard, search, offers, invoices, timesheets, jobs, uploads … Only the parts that talked
// to HERO directly were replaced: ctx.hero is this repo's Hero client (see domainContext in tools.ts).
// shortcut: compiled JS without types; when the original TypeScript source is at hand, swap it in.

/** Errors the caller can act on; `detail` holds HERO's raw error for the message. */
export class HeroError extends Error {
  constructor(message, detail) {
    super(message);
    this.detail = detail;
    this.name = "HeroError";
  }
}

async function sha256hex(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// servers/hero/src/input-fields.generated.ts
var INPUT_FIELDS = {
  "AddressInput": {
    "id": null,
    "street": null,
    "city": null,
    "zipcode": null,
    "country_id": null,
    "full_address": null,
    "basic_address": null,
    "maps_link": null,
    "latitude": null,
    "longitude": null,
    "created": null,
    "modified": null,
    "line_1": null,
    "line_2": null,
    "state_id": null
  },
  "CalendarEventInput": {
    "category_id": null,
    "project_match_id": null,
    "title": null,
    "description": null,
    "start": null,
    "end": null,
    "all_day": null,
    "deleted": null,
    "color": null,
    "is_done": null,
    "is_recurring": null,
    "provider": null,
    "id": null,
    "modified": null,
    "created": null,
    "partner_ids": null,
    "resource_ids": null,
    "partner_id": null,
    "type": null,
    "localized_type": null
  },
  "CustomerDocumentInput": {
    "nr": null,
    "status_code": null,
    "type": null,
    "document_type_id": null,
    "project_match_id": null,
    "company_id": null,
    "contact_id": null,
    "partner_id": null,
    "customer_invoice_id": null,
    "file_upload_id": null,
    "file_upload_folder_id": null,
    "date": null,
    "value": null,
    "vat": null,
    "currency": null,
    "published_customer_document_draft_id": null,
    "selected_document_id": null,
    "source": null,
    "source_id": null,
    "created": null,
    "modified": null,
    "status_name": null,
    "metadata": null,
    "localized_type": null,
    "booking_relevant": null,
    "link_view": null,
    "is_gaeb": null,
    "id": null,
    "show_vat": null,
    "use_next_number": null
  },
  "CustomerInput": {
    "user_id": null,
    "type": null,
    "title": null,
    "title_custom": null,
    "first_name": null,
    "last_name": null,
    "company_name": null,
    "company_legal_form": null,
    "phone_home": null,
    "phone_mobile": null,
    "phone_fax": null,
    "url": null,
    "address_id": null,
    "reachability": null,
    "source": null,
    "position": null,
    "category": null,
    "company_id": null,
    "created": null,
    "modified": null,
    "nr": null,
    "parent_customer_id": null,
    "email": null,
    "offer_options": null,
    "is_deleted": null,
    "full_name": null,
    "phone_home_formatted": null,
    "phone_mobile_formatted": null,
    "is_invoice_recipient": null,
    "reachability_string": null,
    "initial_name": null,
    "category_name": null,
    "contact_match_id": null,
    "is_contact_person": null,
    "id": null,
    "address": "AddressInput",
    "partner_notes": null,
    "birth_date": null
  },
  "Documents_AddExistingServiceActionInput": {
    "supplyServiceId": null,
    "quantity": null,
    "source": null,
    "insertAfter": null
  },
  "Documents_AddExistingWageGroupActionInput": {
    "serviceUid": null,
    "wageGroupId": null,
    "timeMinutes": null,
    "activity": null
  },
  "Documents_AddPositionsFromDocumentActionInput": {
    "documentId": null,
    "selectedPositions": null,
    "titlePerDocument": null,
    "flowType": null,
    "fixedItemNumbers": null
  },
  "Documents_AddProductPositionActionInput": {
    "name": null,
    "description": null,
    "nr": null,
    "unit_type": null,
    "image_url": null,
    "quantity": null,
    "list_price": null,
    "base_price": null,
    "net_price": null,
    "vat_percent": null
  },
  "Documents_AddProductPositionByIdActionInput": {
    "product_id": null,
    "quantity": null
  },
  "Documents_AddTextActionInput": {
    "text": null,
    "pagebreak": null
  },
  "Documents_AddTitleActionInput": {
    "text": null,
    "tier": null,
    "pagebreak": null,
    "insertAfter": null
  },
  "Documents_ClearDocumentDiscountActionInput": {
    "_": null
  },
  "Documents_ClearPositionsActionInput": {
    "_": null
  },
  "Documents_CopySalesMetadataActionInput": {
    "documentId": null
  },
  "Documents_CreateDocumentInput": {
    "document_type_id": null,
    "project_match_id": null,
    "filename": null,
    "publish": null
  },
  "Documents_CreateSupplyServiceActionInput": {
    "name": null,
    "unit_type": null,
    "net_price_per_unit": null,
    "vat_percent": null,
    "quantity": null,
    "description": null,
    "nr": null,
    "ean": null,
    "manufacturer": null,
    "manufacturer_nr": null,
    "source": null,
    "insert_after": null,
    "is_fixed_net_price": null,
    "productPositions": "Documents_UpdateSupplyServiceProductPositionsInput",
    "wagePositions": "Documents_UpdateSupplyServiceWagePositionInput"
  },
  "Documents_DeleteSupplyProductActionInput": {
    "uid": null
  },
  "Documents_DeleteSupplyServiceActionInput": {
    "uid": null
  },
  "Documents_DocumentBuilderActionInput": {
    "set_recipient": "Documents_SetRecipientActionInput",
    "add_product_position": "Documents_AddProductPositionActionInput",
    "add_product_position_by_id": "Documents_AddProductPositionByIdActionInput",
    "add_text": "Documents_AddTextActionInput",
    "set_options": "Documents_SetOptionsActionInput",
    "add_title": "Documents_AddTitleActionInput",
    "add_existing_service": "Documents_AddExistingServiceActionInput",
    "update_supply_service": "Documents_UpdateSupplyServiceActionInput",
    "delete_supply_service": "Documents_DeleteSupplyServiceActionInput",
    "delete_supply_product": "Documents_DeleteSupplyProductActionInput",
    "add_existing_wage_group": "Documents_AddExistingWageGroupActionInput",
    "update_supply_product": "Documents_UpdateSupplyProductActionInput",
    "create_supply_service": "Documents_CreateSupplyServiceActionInput",
    "add_positions_from_document": "Documents_AddPositionsFromDocumentActionInput",
    "set_reference_documents": "Documents_SetReferenceDocumentsActionInput",
    "clear_positions": "Documents_ClearPositionsActionInput",
    "copy_sales_metadata": "Documents_CopySalesMetadataActionInput",
    "set_document_discount": "Documents_SetDocumentDiscountActionInput",
    "clear_document_discount": "Documents_ClearDocumentDiscountActionInput"
  },
  "Documents_SetDocumentDiscountActionInput": {
    "valueType": null,
    "value": null,
    "label": null
  },
  "Documents_SetOptionsActionInput": {
    "projectAddressDisplay": null,
    "subjectDisplay": null,
    "customBoxText": null
  },
  "Documents_SetRecipientActionInput": {
    "company_name": null,
    "company_legal_form": null,
    "title": null,
    "title_custom": null,
    "first_name": null,
    "last_name": null,
    "street": null,
    "city": null,
    "zipcode": null,
    "country": null,
    "address_line_1": null,
    "address_line_2": null
  },
  "Documents_SetReferenceDocumentsActionInput": {
    "referenceDocumentIds": null,
    "referenceDocuments": null
  },
  "Documents_SupplyProductBaseDataInput": {
    "id": null,
    "product_id": null,
    "company_id": null,
    "file_upload_id": null,
    "supply_catalog_id": null,
    "supplier_id": null,
    "name": null,
    "ean": null,
    "matchcode": null,
    "description": null,
    "manufacturer": null,
    "manufacturer_nr": null,
    "manufacturer_type_name": null,
    "quantity_min": null,
    "quantity_interval": null,
    "price_quantity": null,
    "delivery_time": null,
    "unit_type": null,
    "is_deleted": null,
    "category": null,
    "external_url": null,
    "image_src": null,
    "modified": null,
    "created": null,
    "file_upload_uuid": null
  },
  "Documents_SupplyProductSalesPriceInput": {
    "id": null,
    "supply_sales_price_id": null,
    "net_price_per_unit": null,
    "label": null,
    "hasDifferentPrice": null,
    "modified": null,
    "created": null
  },
  "Documents_SupplyProductVersionInput": {
    "id": null,
    "product_id": null,
    "company_id": null,
    "supply_operator_id": null,
    "internal_identifier": null,
    "nr": null,
    "base_price": null,
    "list_price": null,
    "vat_percent": null,
    "is_deleted": null,
    "default_sales_price_id": null,
    "price_quantity": null,
    "quantity_min": null,
    "quantity_interval": null,
    "delivery_time": null,
    "modified": null,
    "created": null,
    "base_data": "Documents_SupplyProductBaseDataInput",
    "default_sales_price": null,
    "attributes": null,
    "sales_prices": "Documents_SupplyProductSalesPriceInput"
  },
  "Documents_UpdateSupplyProductActionInput": {
    "uid": null,
    "name": null,
    "description": null,
    "nr": null,
    "unit_type": null,
    "ean": null,
    "manufacturer": null,
    "manufacturer_nr": null,
    "net_price_per_unit": null,
    "vat_percent": null,
    "quantity": null
  },
  "Documents_UpdateSupplyServiceActionInput": {
    "uid": null,
    "name": null,
    "description": null,
    "nr": null,
    "unitType": null,
    "vatPercent": null,
    "quantity": null,
    "productPositions": "Documents_UpdateSupplyServiceProductPositionsInput",
    "wagePositions": "Documents_UpdateSupplyServiceWagePositionInput"
  },
  "Documents_UpdateSupplyServiceProductPositionsInput": {
    "id": null,
    "name": null,
    "description": null,
    "nr": null,
    "unitType": null,
    "netPricePerUnit": null,
    "vatPercent": null,
    "quantity": null
  },
  "Documents_UpdateSupplyServiceWagePositionInput": {
    "id": null,
    "name": null,
    "activity": null,
    "unitType": null,
    "wagePerHour": null,
    "vatPercent": null,
    "timeMinutes": null
  },
  "Employees_TrackingTimeInput": {
    "uuid": null,
    "project_match_id": null,
    "company_id": null,
    "tracking_region_id": null,
    "partner_id": null,
    "tracking_times_category_id": null,
    "tracking_workday_id": null,
    "status_code": null,
    "start": null,
    "end": null,
    "comment": null,
    "created": null,
    "modified": null,
    "field_service_job_id": null,
    "duration_in_seconds": null,
    "is_autogenerated": null,
    "id": null,
    "category": null,
    "category_name": null
  },
  "FieldService_ChecklistInput": {
    "company_id": null,
    "field_service_job_id": null,
    "project_match_id": null,
    "author_partner_id": null,
    "partner_id": null,
    "status": null,
    "name": null,
    "data": null,
    "created": null,
    "id": null,
    "modified": null
  },
  "FieldService_JobInput": {
    "company_id": null,
    "customer_id": null,
    "contact_id": null,
    "project_match_id": null,
    "address_id": null,
    "type": null,
    "status_code": null,
    "start": null,
    "end": null,
    "title": null,
    "description": null,
    "created": null,
    "localized_type": null,
    "status_name": null,
    "display_nr": null,
    "id": null,
    "modified": null,
    "address": "AddressInput",
    "partners": null,
    "service_object_id": null
  },
  "LogbookEntryInput": {
    "target": null,
    "target_id": null,
    "target_project_match_id": null,
    "custom_text": null,
    "type_code": null,
    "target_users": null,
    "role_visibility": null
  },
  "PaymentInput": {
    "paid_date": null,
    "value": null,
    "invoice_discount_value": null,
    "created": null,
    "id": null,
    "modified": null
  },
  "ProjectInput": {
    "type": null,
    "customer_id": null,
    "address_id": null,
    "current_project_status_id": null,
    "created": null,
    "modified": null,
    "display_name": null,
    "name": null,
    "partner_source": null,
    "measure_id": null,
    "measure_short": null,
    "id": null,
    "customer": "CustomerInput",
    "address": "AddressInput"
  },
  "ProjectMatchInput": {
    "project_type": null,
    "measure_id": null,
    "customer_id": null,
    "address_id": null,
    "company_id": null,
    "company_branch_id": null,
    "partner_id": null,
    "current_project_match_status_id": null,
    "marked_company": null,
    "marked_later": null,
    "created": null,
    "modified": null,
    "contact_id": null,
    "name": null,
    "partner_source": null,
    "relative_id": null,
    "partner_notes": null,
    "display_id": null,
    "project_nr": null,
    "volume": null,
    "project_title": null,
    "is_deleted": null,
    "project_id": null,
    "id": null,
    "current_project_match_status": "ProjectMatchStatusInput",
    "project": "ProjectInput",
    "contact": "CustomerInput",
    "type_id": null,
    "step_id": null,
    "ppl_price": null
  },
  "ProjectMatchStatusInput": {
    "status_code": null,
    "maturity_date": null,
    "maturity_time": null,
    "previous_project_match_status_id": null,
    "show_as_skipped": null,
    "created": null,
    "modified": null,
    "name": null,
    "short_name": null,
    "step_id": null,
    "id": null
  },
  "TaskInput": {
    "author_user_id": null,
    "company_id": null,
    "target_user_id": null,
    "title": null,
    "comment": null,
    "target_project_match_id": null,
    "due_date": null,
    "done_date": null,
    "created": null,
    "modified": null,
    "start": null,
    "end": null,
    "is_deleted": null,
    "id": null
  }
};


var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function checkVariables(query, variables) {
  for (const m of query.matchAll(/\$(\w+)\s*:\s*\[?(\w+)/g)) {
    const [, varName, typeName] = m;
    const value = variables[varName];
    if (value === void 0 || value === null) continue;
    checkValue(typeName, value, `$${varName}`);
  }
}
function checkValue(typeName, value, path) {
  const fields = INPUT_FIELDS[typeName];
  if (!fields) return;
  if (Array.isArray(value)) {
    value.forEach((v, i) => checkValue(typeName, v, `${path}[${i}]`));
    return;
  }
  if (typeof value !== "object") return;
  for (const [key, inner] of Object.entries(value)) {
    if (!(key in fields)) {
      const near = Object.keys(fields).filter(
        (f) => f.replace(/_/g, "").includes(key.replace(/_/g, "").slice(0, 5).toLowerCase())
      );
      throw new HeroError(
        `${typeName} hat kein Feld '${key}' (bei ${path}).` + (near.length ? ` Gemeint: ${near.slice(0, 4).join(", ")}?` : "")
      );
    }
    const nestedType = fields[key];
    if (nestedType && inner !== null && inner !== void 0) {
      checkValue(nestedType, inner, `${path}.${key}`);
    }
  }
}

// servers/hero/src/tenant.ts
function norm(s) {
  return (s || "").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]/g, "");
}
var DISCOVERY = `query {
  company { id name measures { id name short } }
  user { id email partner { id full_name } }
  project_types(is_active: true) {
    id name is_default is_active
    project_status_steps { id name status_code sort_order is_active }
  }
  document_types(show_deleted: false) { id name base_type is_active }
  all_document_types: document_types(show_deleted: true) { id base_type }
  calendar_event_categories(show_deleted: false) { id name }
}`;
async function discoverConfig(hero) {
  const d = await hero.gql(DISCOVERY);
  const types = (d.project_types ?? []).filter((t) => t.is_active !== false);
  const defType = types.find((t) => t.is_default) ?? types.slice().sort(
    (a, b) => (b.project_status_steps?.length ?? 0) - (a.project_status_steps?.length ?? 0)
  )[0] ?? null;
  const steps = {};
  const stepNames = {};
  for (const s of defType?.project_status_steps ?? []) {
    if (s.is_active === false) continue;
    steps[norm(s.name)] = s.id;
    stepNames[String(s.id)] = s.name;
  }
  const documentTypes = {};
  const documentTypeNames = [];
  for (const t of d.document_types ?? []) {
    if (t.is_active === false) continue;
    documentTypes[norm(t.name)] = t.id;
    if (t.base_type && !(norm(t.base_type) in documentTypes)) {
      documentTypes[norm(t.base_type)] = t.id;
    }
    documentTypeNames.push(t.name);
  }
  const calendarCategories = {};
  for (const c of d.calendar_event_categories ?? []) calendarCategories[norm(c.name)] = c.id;
  const measures = {};
  for (const m of d.company?.measures ?? []) {
    measures[norm(m.name)] = m.id;
    if (m.short) measures[norm(m.short)] = m.id;
  }
  const measureId = measures[norm("PRJ")] ?? measures[norm("Projekt")] ?? d.company?.measures?.[0]?.id ?? null;
  return {
    companyId: d.company?.id ?? null,
    companyName: d.company?.name ?? "unbekannt",
    projectTypeId: defType?.id ?? null,
    steps,
    stepNames,
    documentTypes,
    documentTypeNames,
    calendarCategories,
    measureId,
    measures,
    // Invoices by HERO's base_type, deleted types included (old invoices still get paid), cancellations excluded.
    documentTypeList: (d.document_types ?? []).filter((t) => t.is_active !== false).map((t) => ({ id: t.id, name: t.name, base_type: t.base_type })),
    invoiceTypeIds: (d.all_document_types ?? []).filter((t) => t.base_type === "invoice").map((t) => t.id),
    partnerId: d.user?.partner?.id ?? null,
    partnerName: d.user?.partner?.full_name ?? d.user?.email ?? "unbekannt",
    fetchedAt: Date.now()
  };
}
var TTL_SECONDS = 60 * 60 * 12;
async function getConfig(kv, hero, apiKey) {
  const cacheKey = `cfg:${(await sha256hex(apiKey)).slice(0, 32)}`;
  const cached = await kv.get(cacheKey, "json");
  if (cached) return cached;
  const cfg = await discoverConfig(hero);
  await kv.put(cacheKey, JSON.stringify(cfg), { expirationTtl: TTL_SECONDS });
  return cfg;
}
function resolveDocumentType(cfg, wanted) {
  const n = norm(wanted);
  if (cfg.documentTypes[n] !== void 0) return cfg.documentTypes[n];
  const aliases = {
    rechnung13b: (x) => x.includes("13b"),
    rechnung: (x) => x.includes("rechnung") && !x.includes("13b") && !x.includes("gutschrift"),
    angebot: (x) => x.includes("angebot") && !x.includes("bestaetigung"),
    gutschrift: (x) => x.includes("gutschrift"),
    auftragsbestaetigung: (x) => x.includes("auftragsbest"),
    lieferschein: (x) => x.includes("lieferschein"),
    allgemein: (x) => x.includes("allgemein") || x.includes("sonstig")
  };
  // By HERO's base_type first: matching names alone took "Stornorechnung" for "rechnung" and
  // "Wartungsangebot" for "angebot". Among one base type, a name starting with the word wins.
  const base = { rechnung: "invoice", rechnung13b: "invoice", angebot: "offer", auftragsbestaetigung: "confirmation", lieferschein: "delivery_note", allgemein: "generic" }[n];
  if (base && cfg.documentTypeList) {
    const word = n === "rechnung13b" ? "rechnung" : n;
    const fits = cfg.documentTypeList
      .filter((t) => t.base_type === base && (n === "rechnung13b") === norm(t.name).includes("13b"))
      .sort((a, b) => Number(norm(b.name).startsWith(word)) - Number(norm(a.name).startsWith(word)) || a.name.length - b.name.length);
    if (fits.length) return fits[0].id;
  }
  const match = aliases[n];
  if (match) {
    for (const key of Object.keys(cfg.documentTypes)) {
      if (match(key)) return cfg.documentTypes[key];
    }
  }
  throw new HeroError(
    `Dokumenttyp '${wanted}' gibt es bei ${cfg.companyName} nicht. Verf\xFCgbar: ${cfg.documentTypeNames.join(", ")}`
  );
}

// shared/src/types.ts
var str = (description) => ({ type: "string", description });
var int = (description) => ({ type: "integer", description });
var num = (description) => ({ type: "number", description });
var bool = (description) => ({ type: "boolean", description });
function req(args, name) {
  const v = args[name];
  if (v === void 0 || v === null || v === "") {
    throw new Error(`Pflichtargument '${name}' fehlt.`);
  }
  return v;
}

// servers/hero/src/tools/read.ts
var MAX_LIMIT = 200;
var clamp = (n, def) => Math.min(MAX_LIMIT, Math.max(1, Number.isFinite(Number(n)) ? Number(n) : def));
var DELETED_STATUS = 1e3;
// HERO's document "value" is net, while payments are gross: what is owed is value + vat.
var gross = (doc) => Math.round(((doc?.value ?? 0) + (doc?.vat ?? 0)) * 100) / 100;
function invoiceTypeIds(cfg) {
  if (cfg.invoiceTypeIds?.length) return cfg.invoiceTypeIds;
  const ids = /* @__PURE__ */ new Set();
  for (const [name, id] of Object.entries(cfg.documentTypes)) {
    if (name.includes("rechnung") && !name.includes("gutschrift")) ids.add(id);
  }
  return [...ids];
}
async function resolveProject(ctx, nrOrId) {
  if (typeof nrOrId === "number") return nrOrId;
  const raw = String(nrOrId).trim();
  if (/^\d+$/.test(raw)) return Number(raw);
  const d = await ctx.hero.gql(
    `query ($r: String) { project_matches(relative_id: $r, first: 1) { id } }`,
    { r: raw }
  );
  const hit = d.project_matches?.[0];
  if (!hit) throw new HeroError(`Kein Projekt '${raw}' gefunden.`);
  return hit.id;
}
async function resolveJobStatus(ctx, wanted) {
  const verified = { offen: 0, zugewiesen: 100, erledigt: 500 };
  const n = norm(wanted);
  if (/^\d+$/.test(wanted)) return [Number(wanted)];
  if (verified[n] !== void 0) return [verified[n]];
  const d = await ctx.hero.gql(`query { field_service_jobs(first: 200) { status_code status_name } }`);
  const seen = /* @__PURE__ */ new Map();
  for (const j of d.field_service_jobs ?? []) {
    if (j.status_name != null) seen.set(norm(j.status_name), j.status_code);
  }
  for (const [name, code] of seen) if (name === n || name.startsWith(n)) return [code];
  throw new HeroError(
    `Status '${wanted}' unbekannt. Verifiziert: offen, zugewiesen, erledigt. Bei diesem Mandanten kommen au\xDFerdem vor: ${[...seen.keys()].join(", ") || "(keine Auftr\xE4ge)"}. Ein status_code als Zahl geht auch.`
  );
}
var readTools = [
  {
    name: "dashboard",
    title: "Gesch\xE4fts\xFCberblick",
    description: "Gesch\xE4fts\xFCberblick in EINEM Aufruf: offene Posten (Summe + Liste), Termine der n\xE4chsten 7 Tage, offene und zugewiesene Auftr\xE4ge. Ideal als Einstieg ('was ist heute los?'). stichtag optional 'YYYY-MM-DD' (Default: heute).",
    inputSchema: {
      type: "object",
      properties: { stichtag: str("Bezugstag 'YYYY-MM-DD'. Default: heute.") },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    async handler(args, ctx) {
      const today = args.stichtag ? /* @__PURE__ */ new Date(`${args.stichtag}T00:00:00Z`) : /* @__PURE__ */ new Date();
      if (Number.isNaN(today.getTime())) throw new Error("stichtag muss 'YYYY-MM-DD' sein.");
      const start = today.toISOString().slice(0, 10);
      const end = new Date(today.getTime() + 7 * 864e5).toISOString().slice(0, 10);
      const typeIds = invoiceTypeIds(ctx.cfg);
      const d = await ctx.hero.gql(
        `query ($t: [Int], $s: DateTime, $e: DateTime) {
           rechnungen: customer_documents(document_type_ids: $t, last: 100, orderBy: "date") {
             id nr value vat date status_code status_name
             contact { full_name company_name }
             customer_document_booking { is_open due_date balance payments { value paid_date } } }
           termine: calendar_events(start: $s, end: $e, first: 50) {
             id title start end all_day category { name }
             project_match { id project_nr name } }
           auftraege: field_service_jobs(status: [0, 100], first: 50) {
             id display_nr title status_code status_name start end
             customer { full_name company_name } } }`,
        { t: typeIds.length ? typeIds : null, s: `${start}T00:00:00Z`, e: `${end}T23:59:59Z` }
      );
      const offen = (d.rechnungen ?? []).filter((r) => r.status_code !== DELETED_STATUS).map((r) => {
        const b = r.customer_document_booking;
        const bezahlt = (b?.payments ?? []).reduce((s, p) => s + (p.value ?? 0), 0);
        const rest = Math.round((gross(r) - bezahlt) * 100) / 100;
        const faellig = b?.due_date ?? null;
        const tageUeberfaellig = faellig && rest > 0 ? Math.floor((today.getTime() - new Date(faellig).getTime()) / 864e5) : null;
        return {
          document_id: r.id,
          nr: r.nr,
          kunde: r.contact?.company_name || r.contact?.full_name || null,
          betrag: gross(r),
          netto: r.value,
          bezahlt,
          restbetrag: rest,
          faellig_am: faellig,
          tage_ueberfaellig: tageUeberfaellig,
          ist_offen: b?.is_open ?? rest > 0
        };
      }).filter((r) => r.ist_offen && r.restbetrag > 5e-3);
      return {
        stichtag: start,
        offene_posten: {
          anzahl: offen.length,
          summe: Math.round(offen.reduce((s, r) => s + r.restbetrag, 0) * 100) / 100,
          davon_ueberfaellig: offen.filter((r) => (r.tage_ueberfaellig ?? -1) > 0).length,
          posten: offen.slice(0, 25)
        },
        termine_7_tage: (d.termine ?? []).map((t) => ({
          id: t.id,
          titel: t.title,
          start: t.start,
          ende: t.end,
          ganztags: t.all_day,
          kategorie: t.category?.name ?? null,
          projekt: t.project_match ? `${t.project_match.project_nr} ${t.project_match.name ?? ""}`.trim() : null
        })),
        auftraege_offen: (d.auftraege ?? []).map((j) => ({
          id: j.id,
          nr: j.display_nr,
          titel: j.title,
          status: j.status_name,
          start: j.start,
          kunde: j.customer?.company_name || j.customer?.full_name || null
        }))
      };
    }
  },
  {
    name: "search",
    title: "Universalsuche",
    description: "Universalsuche \xFCber Kontakte, Projekte, Dokumente und Auftr\xE4ge in EINEM Request. Erster Griff, wenn nur ein Name, eine Nummer oder ein Stichwort bekannt ist.",
    inputSchema: {
      type: "object",
      properties: { term: str("Suchbegriff \u2014 Name, Firma, Projektnummer, Dokumentnummer \u2026") },
      required: ["term"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    async handler(args, ctx) {
      const term = req(args, "term");
      const d = await ctx.hero.gql(
        `query ($t: String) {
           kontakte: global_search(category: contacts, term: $t, first: 8)
             { ... on Customer { id full_name company_name email phone_mobile type } }
           projekte: global_search(category: project_matches, term: $t, first: 8)
             { ... on ProjectMatch { id project_nr name
                 current_project_match_status { step_id name } } }
           dokumente: global_search(category: documents, term: $t, first: 8)
             { ... on CustomerDocument { id nr type value date status_name } }
           auftraege: global_search(category: jobs, term: $t, first: 8)
             { ... on FieldService_Job { id display_nr title status_name start } } }`,
        { t: term }
      );
      return {
        kontakte: d.kontakte ?? [],
        projekte: (d.projekte ?? []).map((p) => ({
          id: p.id,
          project_nr: p.project_nr,
          name: p.name,
          stufe: p.current_project_match_status?.name ?? null
        })),
        dokumente: d.dokumente ?? [],
        auftraege: d.auftraege ?? []
      };
    }
  },
  {
    name: "get_project",
    title: "Projektakte",
    description: "Projektakte: Stufe, Kunde, Adresse, Dokumente und Dateien. Akzeptiert Projektnummer ('PRJ-153') oder project_match_id.",
    inputSchema: {
      type: "object",
      properties: { nr_or_id: str("Projektnummer wie 'PRJ-153' oder die project_match_id.") },
      required: ["nr_or_id"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    async handler(args, ctx) {
      const id = await resolveProject(ctx, req(args, "nr_or_id"));
      const d = await ctx.hero.gql(
        `query ($i: Int) { project_match(project_match_id: $i) {
           id project_nr name project_id volume
           current_project_match_status { step_id name }
           customer { id full_name company_name email phone_mobile }
           address { street zipcode city }
           customer_documents(first: 30) { id nr type value vat date status_code status_name }
           file_uploads(first: 30) { uuid filename type created } } }`,
        { i: id }
      );
      const p = d.project_match;
      if (!p) throw new HeroError(`Projekt ${id} nicht gefunden.`);
      return {
        ...p,
        stufe: p.current_project_match_status?.name ?? null,
        dokumente_aktiv: (p.customer_documents ?? []).filter(
          (x) => x.status_code !== DELETED_STATUS
        )
      };
    }
  },
  {
    name: "list_customers",
    title: "Kontakte auflisten",
    description: "Kontakte suchen oder auflisten (Name, Firma, E-Mail, Telefon, Adresse).",
    inputSchema: {
      type: "object",
      properties: {
        search_term: str("Freitextsuche \xFCber Name, Firma, E-Mail. Leer = die neuesten."),
        limit: int("Maximale Trefferzahl (1\u2013200, Default 25).")
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    async handler(args, ctx) {
      const d = await ctx.hero.gql(
        `query ($s: String, $n: Int) {
           contacts(search: $s, first: $n, show_deleted: false) {
             id nr full_name first_name last_name company_name email
             phone_mobile phone_home category is_deleted
             address { street zipcode city } } }`,
        // HERO counts deleted contacts into "first" unless told not to; filtering afterwards left the page empty.
        { s: args.search_term || null, n: clamp(args.limit, 25) }
      );
      return { kontakte: (d.contacts ?? []).filter((c) => !c.is_deleted) };
    }
  },
  {
    name: "get_customer",
    title: "Kontakt mit Projekten",
    description: "Ein Kontakt mit allen Adressen und seinen Projekten.",
    inputSchema: {
      type: "object",
      properties: { customer_id: int("Die Kontakt-ID aus list_customers oder search.") },
      required: ["customer_id"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    async handler(args, ctx) {
      const d = await ctx.hero.gql(
        `query ($i: [Int]) {
           contacts(ids: $i, first: 1) {
             id nr full_name title first_name last_name company_name email
             phone_mobile phone_home category address_id
             address { id street zipcode city }
             customer_addresses { id title address_id address { street zipcode city } }
             project_matches { id project_nr name volume created
               current_project_match_status { step_id name } } } }`,
        { i: [req(args, "customer_id")] }
      );
      const c = d.contacts?.[0];
      if (!c) throw new HeroError(`Kontakt ${args.customer_id} nicht gefunden.`);
      return c;
    }
  },
  {
    name: "list_documents",
    title: "Dokumente",
    description: "Dokumente (Angebote, Rechnungen, \u2026) mit Status und Wert, neueste zuerst: eines Projekts, oder ohne project_match_id die neuesten aller Projekte. only_active=true blendet gel\xF6schte aus.",
    inputSchema: {
      type: "object",
      properties: {
        project_match_id: int("Die Projekt-ID (nicht die Projektnummer). Leer = alle Projekte."),
        only_active: bool("Nur nicht-gel\xF6schte Dokumente. Default true."),
        limit: int("Maximale Trefferzahl (1\u2013200, Default 100).")
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    async handler(args, ctx) {
      const d = await ctx.hero.gql(
        `query ($p: [Int], $n: Int) {
           customer_documents(project_match_ids: $p, last: $n, orderBy: "date") {
             id nr type value vat date status_code status_name project_match_id
             document_type { id name base_type }
             file_upload { uuid filename } } }`,
        // Deleted documents count into "last"; ask for the most HERO allows and cut after filtering.
        { p: args.project_match_id ? [args.project_match_id] : null, n: MAX_LIMIT }
      );
      const only = args.only_active !== false;
      const docs = (d.customer_documents ?? []).filter(
        (x) => !only || x.status_code !== DELETED_STATUS
      ).slice(0, clamp(args.limit, 100));
      return { dokumente: docs, anzahl: docs.length };
    }
  },
  {
    name: "list_articles",
    title: "Artikelstamm",
    description: "Artikelstamm mit Preisen. Liefert product_id (String!), Nummer, Name, EK (base_price), VK (list_price) und den Lagerbestand, falls der Artikel Lagermaterial ist.",
    inputSchema: {
      type: "object",
      properties: {
        search_term: str("Freitextsuche \xFCber Name, Nummer, Hersteller."),
        limit: int("Maximale Trefferzahl (1\u2013200, Default 25).")
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    async handler(args, ctx) {
      const d = await ctx.hero.gql(
        `query ($s: String, $n: Int) {
           supply_product_versions(search: $s, first: $n) {
             product_id nr base_price list_price vat_percent price_quantity is_deleted
             base_data { name description unit_type manufacturer ean category }
             stock_materials { id total_stock min_stock unit_type } } }`,
        // HERO has no show_deleted here and counts deleted articles into "first": fetch the most HERO
        // allows and cut after filtering, so deleted ones cannot crowd out the live ones.
        { s: args.search_term || null, n: MAX_LIMIT }
      );
      return {
        artikel: (d.supply_product_versions ?? []).filter((a) => !a.is_deleted).slice(0, clamp(args.limit, 25)).map((a) => ({
          product_id: a.product_id,
          nr: a.nr,
          name: a.base_data?.name ?? null,
          einheit: a.base_data?.unit_type ?? null,
          hersteller: a.base_data?.manufacturer ?? null,
          ek: a.base_price,
          vk: a.list_price,
          mwst: a.vat_percent,
          bestand: a.stock_materials?.[0]?.total_stock ?? null
        }))
      };
    }
  },
  {
    name: "get_stock",
    title: "Lagerbestand",
    description: "Lagerbestand eines Artikels, gelesen \xFCber den Artikel. product_id ist ein String (HERO nutzt hier keine Zahl) \u2014 aus list_articles \xFCbernehmen.",
    inputSchema: {
      type: "object",
      properties: { product_id: str("product_id aus list_articles (String, keine Zahl).") },
      required: ["product_id"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    async handler(args, ctx) {
      const d = await ctx.hero.gql(
        `query ($p: [String]) {
           supply_product_versions(product_ids: $p, first: 1) {
             product_id nr base_data { name unit_type }
             stock_materials { id name item_number category unit_type
               total_stock min_stock target_stock
               open_order_items_amount open_consignment_items_amount } } }`,
        { p: [req(args, "product_id")] }
      );
      const a = d.supply_product_versions?.[0];
      if (!a) throw new HeroError(`Artikel '${args.product_id}' nicht gefunden.`);
      if (!a.stock_materials?.length) {
        return { product_id: a.product_id, name: a.base_data?.name, hinweis: "Kein Lagerartikel." };
      }
      return { product_id: a.product_id, name: a.base_data?.name, lager: a.stock_materials };
    }
  },
  {
    name: "list_jobs",
    title: "Field-Service-Auftr\xE4ge",
    description: "Field-Service-Auftr\xE4ge (Wartung, Reparatur, Notdienst). status akzeptiert offen/zugewiesen/erledigt (verifiziert) oder einen status_code als Zahl; andere Namen werden gegen die tats\xE4chlichen Statuswerte des Mandanten aufgel\xF6st.",
    inputSchema: {
      type: "object",
      properties: {
        status: str("offen | zugewiesen | erledigt | <status_code als Zahl>"),
        project_match_id: int("Nur Auftr\xE4ge zu diesem Projekt."),
        search_term: str("Freitext \xFCber den Auftragstitel."),
        limit: int("Maximale Trefferzahl (1\u2013200, Default 25).")
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    async handler(args, ctx) {
      const status = args.status ? await resolveJobStatus(ctx, String(args.status)) : null;
      const d = await ctx.hero.gql(
        `query ($st: [Int], $p: Int, $s: String, $n: Int) {
           field_service_jobs(status: $st, project_match_id: $p, search: $s, last: $n,
                              orderBy: "start") {
             id display_nr title description type localized_type status_code status_name
             start end project_match_id
             customer { id full_name company_name }
             address { street zipcode city }
             partners { id full_name } } }`,
        {
          st: status,
          p: args.project_match_id ?? null,
          s: args.search_term || null,
          n: clamp(args.limit, 25)
        }
      );
      return { auftraege: d.field_service_jobs ?? [] };
    }
  },
  {
    name: "get_checklists",
    title: "Checklisten eines Auftrags",
    description: "Checklisten eines Auftrags inklusive der vor Ort in der Mobile-App ausgef\xFCllten Antworten (Feld 'data').",
    inputSchema: {
      type: "object",
      properties: { job_id: int("Die Auftrags-ID aus list_jobs.") },
      required: ["job_id"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    async handler(args, ctx) {
      const d = await ctx.hero.gql(
        `query ($j: Int) {
           job_checklists(job_id: $j, first: 50) {
             id name status data created modified
             partner { id full_name } } }`,
        { j: req(args, "job_id") }
      );
      return { checklisten: d.job_checklists ?? [] };
    }
  },
  {
    name: "list_calendar",
    title: "Termine",
    description: "Termine im Zeitraum. start/end als ISO MIT Offset ('2026-07-20T00:00:00+02:00'); ohne Offset antwortet HERO mit einem Serverfehler.",
    inputSchema: {
      type: "object",
      properties: {
        start: str("Beginn des Zeitraums, ISO mit Offset."),
        end: str("Ende des Zeitraums, ISO mit Offset."),
        project_match_id: int("Nur Termine zu diesem Projekt."),
        limit: int("Maximale Trefferzahl (1\u2013200, Default 100).")
      },
      required: ["start", "end"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    async handler(args, ctx) {
      const d = await ctx.hero.gql(
        `query ($s: DateTime, $e: DateTime, $p: Int, $n: Int) {
           calendar_events(start: $s, end: $e, project_match_id: $p, first: $n, orderBy: "start") {
             id title description start end all_day is_done color
             category { id name }
             project_match { id project_nr name }
             partners { id full_name } } }`,
        {
          s: req(args, "start"),
          e: req(args, "end"),
          p: args.project_match_id ?? null,
          n: clamp(args.limit, 100)
        }
      );
      return { termine: d.calendar_events ?? [] };
    }
  },
  {
    name: "list_time",
    title: "Erfasste Zeiten",
    description: "Erfasste Arbeitszeiten eines Projekts (Datum, Dauer, Kommentar, Mitarbeiter). start/end als 'YYYY-MM-DD'. Dauer steht in duration_in_seconds.",
    inputSchema: {
      type: "object",
      properties: {
        project_match_id: int("Die Projekt-ID."),
        start: str("Von-Datum 'YYYY-MM-DD'."),
        end: str("Bis-Datum 'YYYY-MM-DD'.")
      },
      required: ["project_match_id"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    async handler(args, ctx) {
      const d = await ctx.hero.gql(
        `query ($p: Int, $s: Date, $e: Date) {
           tracking_times(project_match_id: $p, start: $s, end: $e, first: 200,
                          show_all_partners: true, orderBy: "start") {
             id start end duration_in_seconds comment status_code
             partner { id full_name }
             tracking_times_category { id name } } }`,
        {
          p: req(args, "project_match_id"),
          s: args.start || null,
          e: args.end || null
        }
      );
      const zeiten = d.tracking_times ?? [];
      const sekunden = zeiten.reduce((s, t) => s + (t.duration_in_seconds ?? 0), 0);
      return {
        zeiten,
        summe_sekunden: sekunden,
        summe_stunden: Math.round(sekunden / 3600 * 100) / 100
      };
    }
  },
  {
    name: "list_open_invoices",
    title: "Offene Posten",
    description: "Debitoren-Offene-Posten: wer schuldet was und h\xE4ngt wie weit hinterher. Restbetrag wird aus Rechnungswert minus erfassten Zahlungen gerechnet.",
    inputSchema: {
      type: "object",
      properties: { overdue_only: bool("Nur \xFCberf\xE4llige Rechnungen. Default false.") },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    async handler(args, ctx) {
      const typeIds = invoiceTypeIds(ctx.cfg);
      const d = await ctx.hero.gql(
        `query ($t: [Int]) {
           customer_documents(document_type_ids: $t, last: 200, orderBy: "date") {
             id nr value vat date status_code status_name
             project_match_id
             contact { id full_name company_name email }
             customer_document_booking { is_open status_name due_date paid_date balance
               payments { id value paid_date } } } }`,
        { t: typeIds.length ? typeIds : null }
      );
      const now = Date.now();
      // HERO's own is_open wins, as in dashboard: an invoice set to "Bezahlt" without a recorded payment is not open.
      const posten = (d.customer_documents ?? []).filter((r) => r.status_code !== DELETED_STATUS && r.customer_document_booking?.is_open !== false).map((r) => {
        const b = r.customer_document_booking;
        const bezahlt = (b?.payments ?? []).reduce((s, p) => s + (p.value ?? 0), 0);
        const rest = Math.round((gross(r) - bezahlt) * 100) / 100;
        const tage = b?.due_date ? Math.floor((now - new Date(b.due_date).getTime()) / 864e5) : null;
        return {
          document_id: r.id,
          nr: r.nr,
          project_match_id: r.project_match_id,
          kunde: r.contact?.company_name || r.contact?.full_name || null,
          email: r.contact?.email ?? null,
          datum: r.date,
          betrag: gross(r),
          netto: r.value,
          bezahlt,
          restbetrag: rest,
          faellig_am: b?.due_date ?? null,
          tage_ueberfaellig: tage,
          status: b?.status_name ?? r.status_name
        };
      }).filter((r) => r.restbetrag > 5e-3).filter((r) => !args.overdue_only || (r.tage_ueberfaellig ?? -1) > 0);
      return {
        anzahl: posten.length,
        summe: Math.round(posten.reduce((s, r) => s + r.restbetrag, 0) * 100) / 100,
        posten
      };
    }
  },
  {
    name: "get_payment_status",
    title: "Zahlungsstatus",
    description: "Zahlungsstatus einer Rechnung: offen oder bezahlt, Restbetrag, F\xE4lligkeit und die erfassten Zahlungen. Das ist der R\xFCcklesepfad f\xFCr record_payment.",
    inputSchema: {
      type: "object",
      properties: { document_id: int("Die Dokument-ID der Rechnung.") },
      required: ["document_id"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    async handler(args, ctx) {
      const d = await ctx.hero.gql(
        `query ($i: [Int]) {
           customer_documents(ids: $i, first: 1) {
             id nr type value vat date status_code status_name
             contact { id full_name company_name }
             customer_document_booking { id is_open status status_name due_date paid_date
               discount_rate discount_date balance
               payments { id value paid_date created } } } }`,
        { i: [req(args, "document_id")] }
      );
      const doc = d.customer_documents?.[0];
      if (!doc) throw new HeroError(`Dokument ${args.document_id} nicht gefunden.`);
      const b = doc.customer_document_booking;
      const bezahlt = (b?.payments ?? []).reduce((s, p) => s + (p.value ?? 0), 0);
      return {
        document_id: doc.id,
        nr: doc.nr,
        kunde: doc.contact?.company_name || doc.contact?.full_name || null,
        betrag: gross(doc),
        netto: doc.value,
        bezahlt,
        restbetrag: Math.round((gross(doc) - bezahlt) * 100) / 100,
        ist_offen: b?.is_open ?? null,
        faellig_am: b?.due_date ?? null,
        bezahlt_am: b?.paid_date ?? null,
        status: b?.status_name ?? doc.status_name,
        zahlungen: b?.payments ?? [],
        hinweis: b ? void 0 : "F\xFCr dieses Dokument existiert kein Buchungssatz (nicht zahlungsrelevant)."
      };
    }
  },
  {
    name: "list_receipts",
    title: "Belege (Eingangsseite)",
    description: "Eingangsbelege (Lieferantenrechnungen) inklusive Zahlungsstand, neueste zuerst. Suche \xFCber Nummer, Lieferant oder Projekt. Anlegen geht \xFCber hero_write (Receipt_CreateReceipt).",
    inputSchema: {
      type: "object",
      properties: {
        search_term: str("Freitext: Belegnummer, Lieferant, Projekt."),
        limit: int("Maximale Trefferzahl (1\u2013200, Default 50).")
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    async handler(args, ctx) {
      // HERO's receipt plugin (Receipt_Receipts); the older "receipts" query is slated for removal.
      const d = await ctx.hero.gql(
        `query ($n: Int, $f: Receipt_ReceiptFiltersInput) {
           Receipt_Receipts(first: $n, filters: $f, sortings: RECEIPT_DATE_DESC) { totalCount
             edges { node { id number internalNumber type category statusCode listStatus receiptDate dueDate paidDate
               netValue value paidSum openAmount customerCompanyName currency } } } }`,
        { n: clamp(args.limit, 50), f: args.search_term ? { searchTerm: { contains: String(args.search_term) } } : null }
      );
      const c = d.Receipt_Receipts;
      return {
        anzahl: c?.totalCount ?? 0,
        belege: (c?.edges ?? []).map((e) => ({ ...e.node, id: Number(e.node.id) }))
      };
    }
  },
  {
    name: "download_document",
    title: "PDF-Link eines Dokuments",
    description: "Vorsignierter, zeitbegrenzter PDF-Link eines Dokuments \u2014 der Empf\xE4nger braucht keinen Token. Existiert kein PDF, ist das Dokument noch Entwurf oder im Publishing (~5\u20138 s).",
    inputSchema: {
      type: "object",
      properties: {
        document_id: int("Die Dokument-ID."),
        minutes: int("G\xFCltigkeit des Links in Minuten (Default 5).")
      },
      required: ["document_id"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    async handler(args, ctx) {
      const id = req(args, "document_id");
      const seconds = Math.max(60, Math.min(60 * 60 * 24, (Number(args.minutes) || 5) * 60));
      const d = await ctx.hero.gql(
        `query ($i: [Int]) { customer_documents(ids: $i, first: 1) {
           id nr status_name file_upload { uuid filename } } }`,
        { i: [id] }
      );
      const doc = d.customer_documents?.[0];
      if (!doc) throw new HeroError(`Dokument ${id} nicht gefunden.`);
      if (!doc.file_upload?.uuid) {
        throw new HeroError(
          `Dokument ${doc.nr ?? id} hat kein PDF (Status: ${doc.status_name}). Entw\xFCrfe und noch laufendes Publishing haben keine Datei.`
        );
      }
      const u = await ctx.hero.gql(
        `query ($u: [String!], $s: Int) { file_uploads(uuids: $u, first: 1) {
           uuid filename temporary_url(expires: $s) } }`,
        { u: [doc.file_upload.uuid], s: seconds }
      );
      return {
        nr: doc.nr,
        filename: u.file_uploads?.[0]?.filename ?? doc.file_upload.filename,
        url: u.file_uploads?.[0]?.temporary_url,
        gueltig_bis_minuten: seconds / 60
      };
    }
  },
  {
    name: "download_file",
    title: "Link f\xFCr eine Datei",
    description: "Vorsignierter, zeitbegrenzter Link f\xFCr eine beliebige Datei per uuid.",
    inputSchema: {
      type: "object",
      properties: {
        file_upload_uuid: str("Die uuid aus get_project oder upload_file."),
        minutes: int("G\xFCltigkeit des Links in Minuten (Default 5).")
      },
      required: ["file_upload_uuid"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true },
    async handler(args, ctx) {
      const seconds = Math.max(60, Math.min(60 * 60 * 24, (Number(args.minutes) || 5) * 60));
      const d = await ctx.hero.gql(
        `query ($u: [String!], $s: Int) { file_uploads(uuids: $u, first: 1) {
           uuid filename type size temporary_url(expires: $s) } }`,
        { u: [req(args, "file_upload_uuid")], s: seconds }
      );
      const f = d.file_uploads?.[0];
      if (!f) throw new HeroError(`Datei ${args.file_upload_uuid} nicht gefunden.`);
      return { ...f, url: f.temporary_url, gueltig_bis_minuten: seconds / 60 };
    }
  }
];

// servers/hero/src/tools/write.ts
var UNITS = [
  "Stk",
  "Std",
  "lfm",
  "m",
  "m\xB2",
  "m\xB3",
  "h",
  "kg",
  "g",
  "ml",
  "cm",
  "mm",
  "km",
  "Tag",
  "Woche",
  "Satz",
  "Paar",
  "Set",
  "Sack",
  "%"
];
var UNIT_ALIASES = {
  pauschal: "Satz",
  psch: "Satz",
  st\u00FCck: "Stk",
  stueck: "Stk",
  stk: "Stk",
  st: "Stk",
  stunde: "Std",
  stunden: "Std",
  std: "Std",
  qm: "m\xB2",
  m2: "m\xB2",
  m3: "m\xB3",
  cbm: "m\xB3",
  lfdm: "lfm",
  laufmeter: "lfm",
  tage: "Tag",
  wochen: "Woche"
};
function unit(raw) {
  const exact = UNITS.find((u) => u.toLowerCase() === String(raw).toLowerCase());
  if (exact) return exact;
  const alias = UNIT_ALIASES[norm(raw)];
  if (alias) return alias;
  throw new HeroError(
    `Einheit '${raw}' gibt es bei HERO nicht. Erlaubt: ${UNITS.join(" ")}. ('Pauschal' hei\xDFt bei HERO 'Satz'.)`
  );
}
var JOB_TYPES = ["maintenance", "repair", "emergency", "other"];
var CHECKLIST_TYPES = ["checkbox", "text", "image", "signature", "select"];
var POSITION_SCHEMA = {
  type: "array",
  description: "Positionen als Objekte. Betr\xE4ge sind Netto-Einzelpreise. F\xFCr Abschlags-/Schlussrechnungen d\xFCrfen Betr\xE4ge negativ sein.",
  items: {
    type: "object",
    properties: {
      name: { type: "string", description: "Positionsbezeichnung." },
      unit: { type: "string", description: `Einheit \u2014 eine aus: ${UNITS.join(" ")}` },
      quantity: { type: "number", description: "Menge." },
      unit_price: { type: "number", description: "Netto-Einzelpreis." },
      description: { type: "string", description: "Optionaler Langtext." },
      vat_percent: { type: "number", description: "MwSt.-Satz, Default 19 (bei Rechnung \xA713b: 0)." }
    },
    required: ["name", "unit", "quantity", "unit_price"],
    additionalProperties: false
  }
};
function buildPositions(positions) {
  if (!Array.isArray(positions) || positions.length === 0) {
    throw new HeroError("positions darf nicht leer sein.");
  }
  return positions.map((p, i) => {
    if (!p || typeof p !== "object") throw new HeroError(`Position ${i + 1} ist kein Objekt.`);
    if (!p.name) throw new HeroError(`Position ${i + 1}: 'name' fehlt.`);
    if (typeof p.quantity !== "number") throw new HeroError(`Position ${i + 1}: 'quantity' muss eine Zahl sein.`);
    if (typeof p.unit_price !== "number") throw new HeroError(`Position ${i + 1}: 'unit_price' muss eine Zahl sein.`);
    return {
      add_product_position: {
        name: p.name,
        description: p.description ?? "",
        unit_type: unit(p.unit),
        quantity: p.quantity,
        net_price: p.unit_price,
        vat_percent: p.vat_percent ?? 19
      }
    };
  });
}
async function recipientFor(ctx, projectMatchId) {
  const d = await ctx.hero.gql(
    `query ($i: Int) { project_match(project_match_id: $i) {
       id customer { title first_name last_name company_name
         address { street zipcode city } } } }`,
    { i: projectMatchId }
  );
  const c = d.project_match?.customer;
  if (!c) throw new HeroError(`Projekt ${projectMatchId} hat keinen Kunden \u2014 Dokument nicht m\xF6glich.`);
  return {
    company_name: c.company_name ?? "",
    title: c.title ?? "",
    first_name: c.first_name ?? "",
    last_name: c.last_name ?? "",
    street: c.address?.street ?? "",
    zipcode: c.address?.zipcode ?? "",
    city: c.address?.city ?? ""
  };
}
async function createDocument(ctx, documentTypeId, projectMatchId, actions, publish) {
  const r = await ctx.hero.gql(
    `mutation ($i: Documents_CreateDocumentInput!, $a: [Documents_DocumentBuilderActionInput!]!) {
       create_document(input: $i, actions: $a) { customer_document_id } }`,
    {
      i: { document_type_id: documentTypeId, project_match_id: projectMatchId, publish },
      a: actions
    }
  );
  const id = r.create_document?.customer_document_id;
  if (!id) throw new HeroError("create_document lieferte keine customer_document_id.", r);
  let doc = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    await sleep(attempt === 0 ? 1500 : 2500);
    const d = await ctx.hero.gql(
      `query ($i: [Int]) { customer_documents(ids: $i, first: 1) {
         id nr type value vat date status_code status_name file_upload { uuid filename } } }`,
      { i: [id] }
    );
    doc = d.customer_documents?.[0] ?? doc;
    if (!publish || doc?.file_upload?.uuid) break;
  }
  return {
    document_id: id,
    nr: doc?.nr ?? null,
    wert: doc?.value ?? null,
    mwst: doc?.vat ?? null,
    status: doc?.status_name ?? null,
    pdf_bereit: Boolean(doc?.file_upload?.uuid),
    hinweis: doc?.file_upload?.uuid ? "PDF-Link \xFCber download_document." : "Publishing l\xE4uft noch (asynchron). In ein paar Sekunden download_document aufrufen."
  };
}
var writeTools = [
  {
    name: "cancel_invoice",
    title: "Rechnung stornieren",
    description: "Storniert eine ver\xF6ffentlichte Rechnung: legt eine Stornorechnung mit Verweis auf die Rechnung und ihren Positionen an. Endg\xFCltig \u2014 vorher ausdr\xFCcklich best\xE4tigen lassen. Hinweis: HERO setzt die Rechnung selbst dabei nicht auf bezahlt/erledigt; ihr Status bleibt, wie er ist.",
    inputSchema: {
      type: "object",
      properties: { invoice_document_id: int("Die document_id der Rechnung (aus list_documents oder search).") },
      required: ["invoice_document_id"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    async handler(args, ctx) {
      const id = req(args, "invoice_document_id");
      const d = await ctx.hero.gql(
        `query ($i: [Int]) { customer_documents(ids: $i, first: 1) {
           id nr type project_match_id published_customer_document_draft { data } } }`,
        { i: [id] }
      );
      const inv = d.customer_documents?.[0];
      if (!inv) throw new HeroError(`Dokument ${id} nicht gefunden.`);
      if (inv.type !== "invoice") throw new HeroError(`${inv.nr || id} ist keine Rechnung (Typ ${inv.type}); storniert werden k\xF6nnen nur Rechnungen.`);
      // Positions are copied by their uids from the published invoice's document tree.
      const uids = [];
      const walk = (n) => {
        if (Array.isArray(n)) return n.forEach(walk);
        if (!n || typeof n !== "object") return;
        if (n.uid && ["product", "service"].includes(n.type)) uids.push(n.uid);
        Object.values(n).forEach(walk);
      };
      const data = inv.published_customer_document_draft?.data;
      walk(typeof data === "string" ? JSON.parse(data) : data);
      if (!uids.length) throw new HeroError(`${inv.nr || id} hat keine ver\xF6ffentlichten Positionen (Entwurf?). Nur ver\xF6ffentlichte Rechnungen lassen sich stornieren.`);
      const storno = (ctx.cfg.documentTypeList ?? [])
        .filter((t) => t.base_type === "reversal_invoice")
        .sort((a, b) => Number(norm(b.name).startsWith("storno")) - Number(norm(a.name).startsWith("storno")))[0];
      if (!storno) throw new HeroError("Dieser HERO-Account hat keinen aktiven Dokumenttyp f\xFCr Stornorechnungen.");
      const actions = [
        { set_recipient: await recipientFor(ctx, inv.project_match_id) },
        { set_reference_documents: { referenceDocumentIds: [inv.id], referenceDocuments: inv.nr } },
        { add_positions_from_document: { documentId: inv.id, selectedPositions: uids } }
      ];
      const res = await createDocument(ctx, storno.id, inv.project_match_id, actions, true);
      return { ...res, storniert: inv.nr, hinweis: `Stornorechnung zu ${inv.nr}. ${res.hinweis}` };
    }
  },
  {
    name: "create_customer",
    title: "Kontakt anlegen",
    description: "Kontakt mit Adresse anlegen. Wird \xFCber die Stammdaten dedupliziert \u2014 ein bereits vorhandener Kontakt wird zur\xFCckgegeben statt doppelt angelegt. Liefert id UND address_id; die address_id braucht create_project zwingend.",
    inputSchema: {
      type: "object",
      properties: {
        email: str("E-Mail \u2014 Grundlage der Deduplizierung."),
        first_name: str("Vorname."),
        last_name: str("Nachname. Bei HERO Pflicht (au\xDFer es gibt einen Firmennamen)."),
        street: str("Stra\xDFe und Hausnummer."),
        zip_code: str("PLZ. Achtung: 4-stellige PLZ deutet HERO IMMER als Schweiz."),
        city: str("Ort."),
        salutation: str("Anrede, z. B. 'Herr' oder 'Frau'."),
        company: str("Firmenname."),
        phone: str("Mobilnummer.")
      },
      required: ["email", "first_name", "last_name", "street", "zip_code", "city"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    async handler(args, ctx) {
      const contact = {
        email: req(args, "email"),
        first_name: req(args, "first_name"),
        last_name: req(args, "last_name"),
        title: args.salutation ?? "Herr",
        category: "customer",
        address: {
          street: req(args, "street"),
          zipcode: req(args, "zip_code"),
          city: req(args, "city")
        }
      };
      if (args.company) contact.company_name = args.company;
      if (args.phone) contact.phone_mobile = args.phone;
      const d = await ctx.hero.gql(
        `mutation ($c: CustomerInput) { create_contact(findExisting: true, contact: $c) {
           id nr email full_name company_name address_id } }`,
        { c: contact }
      );
      const c = d.create_contact;
      if (!c?.address_id) {
        throw new HeroError("Kontakt angelegt, aber ohne address_id \u2014 create_project w\xFCrde scheitern.", c);
      }
      return c;
    }
  },
  {
    name: "create_project",
    title: "Projekt anlegen",
    description: "Projekt auf einen Kunden anlegen. Startet immer auf der ersten Stufe \u2014 eine beim Anlegen mitgegebene Stufe ignoriert HERO. Projekte sind bei HERO NICHT l\xF6schbar.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: int("Kontakt-ID aus create_customer, get_customer oder search."),
        name: str("Projektname, z. B. 'Fenstertausch Musterstra\xDFe'.")
      },
      required: ["customer_id"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async handler(args, ctx) {
      const customerId = req(args, "customer_id");
      const c = await ctx.hero.gql(
        `query ($i: [Int]) { contacts(ids: $i, first: 1) { id address_id full_name } }`,
        { i: [customerId] }
      );
      const kunde = c.contacts?.[0];
      if (!kunde) throw new HeroError(`Kontakt ${customerId} nicht gefunden.`);
      if (!kunde.address_id) {
        throw new HeroError(
          `Kontakt ${customerId} hat keine Adresse. HERO braucht address_id f\xFCr ein Projekt \u2014 erst eine Adresse am Kontakt hinterlegen.`
        );
      }
      const pm = {
        customer_id: customerId,
        address_id: kunde.address_id,
        name: args.name ?? ""
      };
      if (ctx.cfg.projectTypeId) pm.type_id = ctx.cfg.projectTypeId;
      if (ctx.cfg.measureId) pm.measure_id = ctx.cfg.measureId;
      const d = await ctx.hero.gql(
        `mutation ($pm: ProjectMatchInput) { create_project_match(project_match: $pm) {
           id project_nr project_id name
           current_project_match_status { step_id name } } }`,
        { pm }
      );
      const p = d.create_project_match;
      return { ...p, stufe: p?.current_project_match_status?.name ?? null, kunde: kunde.full_name };
    }
  },
  {
    name: "create_offer",
    title: "Angebot anlegen",
    description: "Angebot \xFCber den Document-Builder anlegen. Der Empf\xE4nger wird frisch aus HERO gelesen. \u26A0 Ein ver\xF6ffentlichtes Angebot verschiebt das Projekt automatisch auf die Stufe 'Angebot verschickt'. H\xF6chstens EIN Titel: ab zwei Titeln zeigt HEROs PDF je Titel 0,00 \u20AC.",
    inputSchema: {
      type: "object",
      properties: {
        project_match_id: int("Die Projekt-ID."),
        positions: POSITION_SCHEMA,
        title: str("Optionaler Titel \xFCber den Positionen (h\xF6chstens einer)."),
        intro: str("Optionaler Einleitungstext."),
        discount_percent: num("Nachlass in Prozent auf das Gesamtdokument.")
      },
      required: ["project_match_id", "positions"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async handler(args, ctx) {
      const pm = req(args, "project_match_id");
      const actions = [{ set_recipient: await recipientFor(ctx, pm) }];
      if (args.title) actions.push({ add_title: { text: args.title, tier: 0 } });
      if (args.intro) actions.push({ add_text: { text: args.intro } });
      actions.push(...buildPositions(args.positions));
      if (args.discount_percent) {
        actions.push({
          set_document_discount: {
            valueType: "PERCENT",
            value: args.discount_percent,
            label: "Nachlass"
          }
        });
      }
      return createDocument(ctx, resolveDocumentType(ctx.cfg, "angebot"), pm, actions, true);
    }
  },
  {
    name: "create_invoice_from_offer",
    title: "Rechnung aus Angebot",
    description: "Rechnung mit exakt den Positionen des Angebots \u2014 centgenau, inklusive Referenz auf das Angebot. Positionen werden aus dem ver\xF6ffentlichten Angebotsentwurf \xFCbernommen, nicht neu getippt.",
    inputSchema: {
      type: "object",
      properties: {
        offer_document_id: int("Dokument-ID des Angebots."),
        project_match_id: int("Die Projekt-ID.")
      },
      required: ["offer_document_id", "project_match_id"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async handler(args, ctx) {
      const offerId = req(args, "offer_document_id");
      const pm = req(args, "project_match_id");
      const d = await ctx.hero.gql(
        `query ($i: [Int]) { customer_documents(ids: $i, first: 1) {
           id nr published_customer_document_draft { data } } }`,
        { i: [offerId] }
      );
      const doc = d.customer_documents?.[0];
      if (!doc) throw new HeroError(`Angebot ${offerId} nicht gefunden.`);
      const data = doc.published_customer_document_draft?.data;
      if (!data) {
        throw new HeroError(
          `Angebot ${doc.nr ?? offerId} ist nicht ver\xF6ffentlicht \u2014 es gibt keine \xFCbernehmbaren Positionen.`
        );
      }
      const uids = [];
      (function walk(o) {
        if (Array.isArray(o)) return o.forEach(walk);
        if (o && typeof o === "object") {
          if (o.type === "product" && o.uid) uids.push(o.uid);
          Object.values(o).forEach(walk);
        }
      })(data);
      if (!uids.length) throw new HeroError(`Angebot ${doc.nr ?? offerId} enth\xE4lt keine Positionen.`);
      const actions = [
        { set_recipient: await recipientFor(ctx, pm) },
        {
          add_positions_from_document: {
            documentId: offerId,
            selectedPositions: uids,
            flowType: "copy",
            fixedItemNumbers: true
          }
        },
        {
          set_reference_documents: {
            referenceDocumentIds: [offerId],
            referenceDocuments: doc.nr
          }
        }
      ];
      return createDocument(ctx, resolveDocumentType(ctx.cfg, "rechnung"), pm, actions, true);
    }
  },
  {
    name: "create_document",
    title: "Dokument anlegen",
    description: "Beliebiges Dokument anlegen: rechnung, angebot, gutschrift, auftragsbestaetigung, lieferschein, allgemein, rechnung_13b \u2014 oder jeder Dokumenttyp-Name dieses Mandanten. Abschlags- und Schlussrechnungen sind 'rechnung' mit passenden (auch negativen) Positionen.",
    inputSchema: {
      type: "object",
      properties: {
        project_match_id: int("Die Projekt-ID."),
        doc_type: str("Dokumenttyp \u2014 K\xFCrzel oder der Name aus der HERO-Konfiguration."),
        positions: POSITION_SCHEMA,
        title: str("Optionaler Titel \xFCber den Positionen."),
        intro: str("Optionaler Einleitungstext.")
      },
      required: ["project_match_id", "doc_type", "positions"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async handler(args, ctx) {
      const pm = req(args, "project_match_id");
      const typeId = resolveDocumentType(ctx.cfg, req(args, "doc_type"));
      const actions = [{ set_recipient: await recipientFor(ctx, pm) }];
      if (args.title) actions.push({ add_title: { text: args.title, tier: 0 } });
      if (args.intro) actions.push({ add_text: { text: args.intro } });
      // §13b (reverse charge): the customer owes the VAT, so the invoice itself shows 0 %.
      const reverseCharge = (ctx.cfg.documentTypeList ?? []).some((t) => t.id === typeId && norm(t.name).includes("13b"));
      const positions = reverseCharge ? args.positions.map((p) => ({ vat_percent: 0, ...p })) : args.positions;
      actions.push(...buildPositions(positions));
      return createDocument(ctx, typeId, pm, actions, true);
    }
  },
  {
    name: "create_timesheet",
    title: "Stundenzettel",
    description: "Stundenzettel als PDF aus den bereits erfassten Zeiten eines Projekts. Baut ein Dokument vom Typ 'allgemein' mit je einer Position pro Zeiteintrag (Menge = Stunden). date_from/date_to als 'YYYY-MM-DD'.",
    inputSchema: {
      type: "object",
      properties: {
        project_match_id: int("Die Projekt-ID."),
        date_from: str("Von-Datum 'YYYY-MM-DD'."),
        date_to: str("Bis-Datum 'YYYY-MM-DD'."),
        title: str("\xDCberschrift, Default 'Stundenzettel'.")
      },
      required: ["project_match_id"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async handler(args, ctx) {
      const pm = req(args, "project_match_id");
      const d = await ctx.hero.gql(
        `query ($p: Int, $s: Date, $e: Date) {
           tracking_times(project_match_id: $p, start: $s, end: $e, first: 200,
                          show_all_partners: true, orderBy: "start") {
             id start end duration_in_seconds comment
             partner { full_name } } }`,
        { p: pm, s: args.date_from || null, e: args.date_to || null }
      );
      const zeiten = d.tracking_times ?? [];
      if (!zeiten.length) {
        throw new HeroError(
          `F\xFCr Projekt ${pm} sind im Zeitraum keine Zeiten erfasst \u2014 es gibt nichts zu drucken.`
        );
      }
      const positions = zeiten.map((t) => {
        const stunden = Math.round((t.duration_in_seconds ?? 0) / 3600 * 100) / 100;
        const tag = String(t.start ?? "").slice(0, 10);
        const wer = t.partner?.full_name ?? "";
        return {
          add_product_position: {
            name: `${tag}${wer ? ` \xB7 ${wer}` : ""}`,
            description: t.comment ?? "",
            unit_type: "Std",
            quantity: stunden,
            net_price: 0,
            vat_percent: 19
          }
        };
      });
      const summe = Math.round(zeiten.reduce((s, t) => s + (t.duration_in_seconds ?? 0), 0) / 3600 * 100) / 100;
      const actions = [
        { set_recipient: await recipientFor(ctx, pm) },
        { add_title: { text: args.title ?? "Stundenzettel", tier: 0 } },
        {
          add_text: {
            text: `Erfasste Zeiten${args.date_from ? ` vom ${args.date_from}` : ""}${args.date_to ? ` bis ${args.date_to}` : ""} \u2014 Summe ${summe} Stunden.`
          }
        },
        ...positions
      ];
      const res = await createDocument(ctx, resolveDocumentType(ctx.cfg, "allgemein"), pm, actions, true);
      return { ...res, eintraege: zeiten.length, summe_stunden: summe };
    }
  },
  {
    name: "create_job",
    title: "Auftrag anlegen",
    description: "Field-Service-Auftrag (Wartung, Reparatur, Notdienst) anlegen. job_type ist eine geschlossene Liste \u2014 HERO speichert jeden anderen Wert still als 'unknown', deshalb wird hier vorher gepr\xFCft. start/end als ISO MIT Offset. Auftr\xE4ge sind nicht l\xF6schbar.",
    inputSchema: {
      type: "object",
      properties: {
        customer_id: int("Kontakt-ID des Auftraggebers."),
        title: str("Titel des Auftrags."),
        start: str("Beginn, ISO mit Offset ('2026-08-10T08:00:00+02:00')."),
        end: str("Ende, ISO mit Offset."),
        project_match_id: int("Optional: Projekt, zu dem der Auftrag geh\xF6rt."),
        job_type: str(`Einer von: ${JOB_TYPES.join(", ")}. Default maintenance.`),
        description: str("Beschreibung / Arbeitsauftrag.")
      },
      required: ["customer_id", "title", "start", "end"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async handler(args, ctx) {
      const type = args.job_type ?? "maintenance";
      if (!JOB_TYPES.includes(type)) {
        throw new HeroError(
          `job_type '${type}' ist ung\xFCltig. Erlaubt: ${JOB_TYPES.join(", ")}. HERO w\xFCrde den Wert still als 'unknown' speichern.`
        );
      }
      const job = {
        customer_id: req(args, "customer_id"),
        title: req(args, "title"),
        type,
        description: args.description ?? "",
        start: req(args, "start"),
        end: req(args, "end")
      };
      if (args.project_match_id) job.project_match_id = args.project_match_id;
      if (ctx.cfg.partnerId) job.partners = [ctx.cfg.partnerId];
      const d = await ctx.hero.gql(
        `mutation ($j: FieldService_JobInput) { create_field_service_job(job: $j) {
           id display_nr title type status_code status_name start end project_match_id } }`,
        { j: job }
      );
      return d.create_field_service_job;
    }
  },
  {
    name: "create_checklist",
    title: "Checkliste anlegen",
    description: "Checkliste an einen Auftrag ODER ein Projekt h\xE4ngen (genau eins von beiden). Die Punkte sind die Struktur \u2014 abgehakt wird in der Mobile-App, nicht \xFCber die API. Eine falsche Form leert HERO beim Anlegen still, deshalb wird das Ergebnis zur\xFCckgelesen und gepr\xFCft.",
    inputSchema: {
      type: "object",
      properties: {
        name: str("Name der Checkliste."),
        items: {
          type: "array",
          description: "Die Punkte der Checkliste, in Reihenfolge.",
          items: {
            type: "object",
            properties: {
              label: { type: "string", description: "Beschriftung des Punkts." },
              type: { type: "string", description: `Einer von: ${CHECKLIST_TYPES.join(", ")}. Default checkbox.` },
              options: {
                type: "array",
                items: { type: "string" },
                description: "Nur bei type 'select': die Auswahlm\xF6glichkeiten."
              },
              multiple: { type: "boolean", description: "Mehrfachauswahl (select) bzw. mehrere Bilder (image)." }
            },
            required: ["label"],
            additionalProperties: false
          }
        },
        job_id: int("Auftrags-ID \u2014 entweder diese oder project_match_id."),
        project_match_id: int("Projekt-ID \u2014 entweder diese oder job_id.")
      },
      required: ["name", "items"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async handler(args, ctx) {
      const jobId = args.job_id ?? null;
      const pmId = args.project_match_id ?? null;
      if (Boolean(jobId) === Boolean(pmId)) {
        throw new HeroError("Genau eins angeben: job_id ODER project_match_id.");
      }
      const items = req(args, "items");
      if (!Array.isArray(items) || !items.length) throw new HeroError("items darf nicht leer sein.");
      const entries = items.map((it, i) => {
        const type = it.type ?? "checkbox";
        if (!CHECKLIST_TYPES.includes(type)) {
          throw new HeroError(
            `Punkt ${i + 1}: type '${type}' ung\xFCltig. Erlaubt: ${CHECKLIST_TYPES.join(", ")}.`
          );
        }
        if (!it.label) throw new HeroError(`Punkt ${i + 1}: 'label' fehlt.`);
        const e = { type, label: it.label };
        if (type === "select") {
          e.options = (it.options ?? []).map(String);
          e.multiple = Boolean(it.multiple);
        }
        if (type === "image") e.multiple = Boolean(it.multiple);
        return e;
      });
      const d = await ctx.hero.gql(
        `mutation ($jid: Int, $pm: Int, $c: FieldService_ChecklistInput) {
           create_field_service_checklist(job_id: $jid, project_match_id: $pm, checklist: $c) {
             id name data status created } }`,
        { jid: jobId, pm: pmId, c: { name: req(args, "name"), data: { entries } } }
      );
      const cl = d.create_field_service_checklist;
      const saved = cl?.data?.entries?.length ?? 0;
      if (saved !== entries.length) {
        throw new HeroError(
          `Checkliste angelegt (id ${cl?.id}), aber HERO hat die Punkte verworfen: ${saved} von ${entries.length} gespeichert. Die Checkliste ist damit leer und muss in der Web-App bef\xFCllt werden.`,
          cl?.data
        );
      }
      return cl;
    }
  },
  {
    name: "create_article",
    title: "Artikel anlegen",
    description: "Artikel in den Stamm aufnehmen. Setzt sales_prices UND default_sales_price \u2014 ohne die kalkuliert HERO jedes Angebot mit dem EINKAUFSpreis, und Angebote gehen zum Selbstkostenpreis raus. Das ist die teuerste Falle der HERO-API und hier eingebaut.",
    inputSchema: {
      type: "object",
      properties: {
        nr: str("Artikelnummer (eindeutig)."),
        name: str("Artikelbezeichnung."),
        unit: str(`Einheit \u2014 eine aus: ${UNITS.join(" ")}`),
        purchase_price: num("Einkaufspreis netto."),
        sale_price: num("Verkaufspreis netto \u2014 landet korrekt im Angebot."),
        description: str("Beschreibung / Langtext."),
        manufacturer: str("Hersteller."),
        ean: str("EAN.")
      },
      required: ["nr", "name", "unit", "purchase_price", "sale_price"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async handler(args, ctx) {
      const name = req(args, "name");
      const vk = req(args, "sale_price");
      const d = await ctx.hero.gql(
        `mutation ($p: Documents_SupplyProductVersionInput!) {
           create_supply_product_version(supply_product_version: $p) {
             product_id nr base_price list_price vat_percent
             base_data { name unit_type } } }`,
        {
          p: {
            nr: req(args, "nr"),
            base_price: req(args, "purchase_price"),
            list_price: vk,
            vat_percent: 19,
            price_quantity: 1,
            default_sales_price: vk,
            sales_prices: [{ net_price_per_unit: vk, label: "VK" }],
            base_data: {
              name,
              description: args.description ?? "",
              ean: args.ean ?? "",
              unit_type: unit(req(args, "unit")),
              manufacturer: args.manufacturer ?? "",
              matchcode: name.toUpperCase().slice(0, 40)
            }
          }
        }
      );
      return d.create_supply_product_version;
    }
  },
  {
    name: "schedule_appointment",
    title: "Termin anlegen",
    description: "Termin am Projekt anlegen. start/end als ISO MIT Offset \u2014 ohne Offset antwortet HERO mit einem Serverfehler. category (Pflicht) ist der Name einer Terminkategorie dieses Mandanten.",
    inputSchema: {
      type: "object",
      properties: {
        project_match_id: int("Die Projekt-ID."),
        title: str("Titel des Termins."),
        start: str("Beginn, ISO mit Offset ('2026-08-10T09:00:00+02:00')."),
        end: str("Ende, ISO mit Offset."),
        category: str("Name der Terminkategorie (siehe Fehlermeldung f\xFCr die verf\xFCgbaren).")
      },
      required: ["project_match_id", "title", "start", "end"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async handler(args, ctx) {
      const cats = ctx.cfg.calendarCategories;
      let categoryId = null;
      if (args.category) {
        categoryId = cats[norm(String(args.category))] ?? null;
        if (categoryId === null) {
          throw new HeroError(
            `Terminkategorie '${args.category}' unbekannt. Verf\xFCgbar: ${Object.keys(cats).join(", ")}`
          );
        }
      } else {
        // HERO requires one; guessing (it used to take whichever came first, e.g. "Schlechtwetter") files it wrongly.
        throw new HeroError(`Bitte eine Terminkategorie angeben. Verf\xFCgbar: ${Object.keys(cats).join(", ")}`);
      }
      const event = {
        project_match_id: req(args, "project_match_id"),
        title: req(args, "title"),
        start: req(args, "start"),
        end: req(args, "end"),
        all_day: false
      };
      if (categoryId !== null) event.category_id = categoryId;
      if (ctx.cfg.partnerId) event.partner_ids = [ctx.cfg.partnerId];
      const d = await ctx.hero.gql(
        `mutation ($e: CalendarEventInput) { create_calendar_event(calendar_event: $e) {
           id title start end all_day category { id name } } }`,
        { e: event }
      );
      return d.create_calendar_event;
    }
  },
  {
    name: "add_task",
    title: "Aufgabe anlegen",
    description: "Aufgabe an ein Projekt h\xE4ngen. HERO hat kein create_task \u2014 update_task ohne id legt an (Upsert). due als ISO mit Offset.",
    inputSchema: {
      type: "object",
      properties: {
        project_match_id: int("Die Projekt-ID."),
        title: str("Titel der Aufgabe."),
        due: str("F\xE4llig am, ISO mit Offset."),
        comment: str("Kommentar / Details. (HERO nennt das Feld comment, nicht description.)")
      },
      required: ["project_match_id", "title", "due"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async handler(args, ctx) {
      const d = await ctx.hero.gql(
        `mutation ($t: TaskInput) { update_task(task: $t) {
           id title comment due_date target_project_match_id } }`,
        {
          t: {
            title: req(args, "title"),
            comment: args.comment ?? "",
            due_date: req(args, "due"),
            target_project_match_id: req(args, "project_match_id")
          }
        }
      );
      return d.update_task;
    }
  },
  {
    name: "log_time",
    title: "Arbeitszeit buchen",
    description: "Arbeitszeit auf ein Projekt buchen. Wie bei Aufgaben legt update_ ohne id an. start/end als ISO MIT Offset. Die Dauer rechnet HERO selbst (duration_in_seconds).",
    inputSchema: {
      type: "object",
      properties: {
        project_match_id: int("Die Projekt-ID."),
        start: str("Beginn, ISO mit Offset."),
        end: str("Ende, ISO mit Offset."),
        comment: str("Was wurde gemacht.")
      },
      required: ["project_match_id", "start", "end"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async handler(args, ctx) {
      const t = {
        project_match_id: req(args, "project_match_id"),
        start: req(args, "start"),
        end: req(args, "end"),
        comment: args.comment ?? ""
      };
      if (ctx.cfg.partnerId) t.partner_id = ctx.cfg.partnerId;
      const d = await ctx.hero.gql(
        `mutation ($t: Employees_TrackingTimeInput) { update_tracking_time(tracking_time: $t) {
           id start end duration_in_seconds comment partner { id full_name } } }`,
        { t }
      );
      return d.update_tracking_time;
    }
  },
  {
    name: "add_logbook_note",
    title: "Logbucheintrag",
    description: "Logbucheintrag / Kommentar am Projekt. Erscheint als 'Kommentar von <Nutzer>'.",
    inputSchema: {
      type: "object",
      properties: {
        project_match_id: int("Die Projekt-ID."),
        text: str("Der Text des Eintrags.")
      },
      required: ["project_match_id", "text"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async handler(args, ctx) {
      const d = await ctx.hero.gql(
        `mutation ($l: LogbookEntryInput!) { add_logbook_entry(logbook_entry: $l) {
           id created } }`,
        {
          l: {
            target: "project_match",
            target_id: req(args, "project_match_id"),
            custom_text: req(args, "text")
          }
        }
      );
      return d.add_logbook_entry;
    }
  },
  {
    name: "record_payment",
    title: "Zahlung erfassen",
    description: "Zahlung auf eine Rechnung erfassen und anschlie\xDFend zur\xFCcklesen, damit klar ist, ob sie wirklich verbucht wurde. date als 'YYYY-MM-DD'.",
    inputSchema: {
      type: "object",
      properties: {
        document_id: int("Dokument-ID der Rechnung."),
        amount: num("Betrag brutto."),
        date: str("Zahlungsdatum 'YYYY-MM-DD'.")
      },
      required: ["document_id", "amount", "date"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async handler(args, ctx) {
      const id = req(args, "document_id");
      const amount = req(args, "amount");
      await ctx.hero.gql(
        `mutation ($d: Int!, $p: PaymentInput!) { create_payment(document_id: $d, payment: $p) {
           id nr } }`,
        { d: id, p: { paid_date: req(args, "date"), value: amount } }
      );
      await sleep(1e3);
      const d = await ctx.hero.gql(
        `query ($i: [Int]) { customer_documents(ids: $i, first: 1) {
           id nr value vat
           customer_document_booking { is_open due_date paid_date balance
             payments { id value paid_date } } } }`,
        { i: [id] }
      );
      const doc = d.customer_documents?.[0];
      const b = doc?.customer_document_booking;
      const bezahlt = (b?.payments ?? []).reduce((s, p) => s + (p.value ?? 0), 0);
      return {
        document_id: id,
        nr: doc?.nr ?? null,
        erfasst: amount,
        bezahlt_gesamt: bezahlt,
        restbetrag: Math.round((gross(doc) - bezahlt) * 100) / 100,
        ist_offen: b?.is_open ?? null,
        zahlungen: b?.payments ?? []
      };
    }
  },
  {
    name: "create_lead",
    title: "Lead einliefern",
    description: "Externen Lead \xFCber die Lead API einliefern. Erzeugt Kunde UND Projekt. \u26A0 Nicht idempotent: der Kunde wird dedupliziert, das Projekt NICHT \u2014 zweimal aufrufen hei\xDFt zwei Projekte, und Projekte sind bei HERO nicht l\xF6schbar.",
    inputSchema: {
      type: "object",
      properties: {
        email: str("E-Mail des Interessenten."),
        last_name: str("Nachname. Pflicht \u2014 fehlt er, antwortet HERO mit HTTP 500."),
        zip_code: str("PLZ. \u26A0 4-stellig deutet HERO IMMER als Schweiz."),
        measure: str("Ma\xDFnahme, z. B. 'PRJ'. Unbekannte Werte landen still auf 'Unbekannt'."),
        first_name: str("Vorname."),
        street: str("Stra\xDFe und Hausnummer."),
        city: str("Ort."),
        comment: str("Freitext zum Anliegen.")
      },
      required: ["email", "last_name", "zip_code"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async handler(args, ctx) {
      const body = {
        measure: args.measure ?? "PRJ",
        customer: {
          email: req(args, "email"),
          last_name: req(args, "last_name"),
          first_name: args.first_name ?? ""
        },
        address: {
          zipcode: req(args, "zip_code"),
          street: args.street ?? "",
          city: args.city ?? ""
        },
        project_match: { comment: args.comment ?? "" }
      };
      const res = await ctx.hero.lead(body);
      if (res?.status && res.status !== "success") {
        throw new HeroError(`Lead abgelehnt: ${JSON.stringify(res).slice(0, 400)}`);
      }
      return {
        ...res,
        hinweis: "Die Lead API liefert die project_id, nicht die project_match_id. F\xFCr project_match-Tools erst \xFCber search oder get_project aufl\xF6sen."
      };
    }
  },
  {
    name: "upload_file",
    title: "Datei hochladen",
    description: "Datei nach HERO hochladen und optional an ein Projekt h\xE4ngen. Inhalt entweder als url (wird geladen) oder als content_base64. Liefert die file_upload_uuid, die alle Datei-Konsumenten von HERO brauchen. \u26A0 HERO kennt nur einen Upload-Weg (die Lead API), der dabei zwangsl\xE4ufig ein Eingangs-Projekt anlegt; dieses Projekt ist nicht l\xF6schbar.",
    inputSchema: {
      type: "object",
      properties: {
        filename: str("Dateiname inklusive Endung, z. B. 'aufmass.pdf'."),
        url: str("\xD6ffentlich erreichbare URL der Datei. Alternative zu content_base64."),
        content_base64: str("Dateiinhalt base64-kodiert. Alternative zu url."),
        project_match_id: int("Optional: Projekt, an das die Datei geh\xE4ngt wird.")
      },
      required: ["filename"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    async handler(args, ctx) {
      const { blob, filename } = await loadFile(args);
      const uuid = await leadUpload(ctx, blob, filename, "documents[]");
      if (args.project_match_id) {
        await ctx.hero.gql(
          `mutation ($u: String!, $t: Int!) {
             upload_image(file_upload_uuid: $u, target: project_match, target_id: $t) {
               id uuid filename url } }`,
          { u: uuid, t: args.project_match_id }
        );
      }
      return {
        file_upload_uuid: uuid,
        filename,
        angehaengt_an_projekt: args.project_match_id ?? null,
        hinweis: "Der Upload hat systembedingt ein Eingangs-Projekt in HERO erzeugt."
      };
    }
  },
  {
    name: "attach_pdf",
    title: "Fremd-PDF anh\xE4ngen",
    description: "Ein fremdes PDF als eigenst\xE4ndiges Dokument an ein Projekt h\xE4ngen (nicht \xFCber den Document-Builder erzeugt, sondern hochgeladen). Inhalt als url oder content_base64.",
    inputSchema: {
      type: "object",
      properties: {
        filename: str("Dateiname inklusive .pdf."),
        project_match_id: int("Die Projekt-ID."),
        url: str("\xD6ffentlich erreichbare URL des PDFs. Alternative zu content_base64."),
        content_base64: str("PDF-Inhalt base64-kodiert. Alternative zu url."),
        doc_type: str("Dokumenttyp, Default 'allgemein'.")
      },
      required: ["filename", "project_match_id"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    async handler(args, ctx) {
      const pm = req(args, "project_match_id");
      const typeId = resolveDocumentType(ctx.cfg, args.doc_type ?? "allgemein");
      const { blob, filename } = await loadFile(args);
      const uuid = await leadUpload(ctx, blob, filename, "documents[]");
      const d = await ctx.hero.gql(
        `mutation ($doc: CustomerDocumentInput!, $u: String!, $t: LinkTargetEnum!, $id: Int!) {
           upload_document(document: $doc, file_upload_uuid: $u, target: $t, target_id: $id) {
             id nr type status_name file_upload { uuid filename } } }`,
        {
          doc: { document_type_id: typeId, project_match_id: pm, use_next_number: true },
          u: uuid,
          t: "project_match",
          id: pm
        }
      );
      return { ...d.upload_document, file_upload_uuid: uuid };
    }
  }
];
async function loadFile(args) {
  const filename = req(args, "filename");
  const hasUrl = Boolean(args.url);
  const hasB64 = Boolean(args.content_base64);
  if (hasUrl === hasB64) {
    throw new HeroError("Genau eins angeben: url ODER content_base64.");
  }
  if (hasUrl) {
    const res = await fetch(String(args.url));
    if (!res.ok) throw new HeroError(`Datei nicht ladbar: HTTP ${res.status} von ${args.url}`);
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 2e7) throw new HeroError("Datei gr\xF6\xDFer als 20 MB.");
    return { blob: new Blob([buf]), filename };
  }
  const raw = String(args.content_base64).replace(/^data:[^,]*,/, "");
  let bin;
  try {
    bin = atob(raw);
  } catch {
    throw new HeroError("content_base64 ist kein g\xFCltiges Base64.");
  }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  if (bytes.byteLength > 2e7) throw new HeroError("Datei gr\xF6\xDFer als 20 MB.");
  return { blob: new Blob([bytes]), filename };
}
async function leadUpload(ctx, blob, filename, field) {
  const form = new FormData();
  form.set("measure", "PRJ");
  form.set("customer[email]", "upload-inbox@example.com");
  form.set("customer[last_name]", "Upload-Eingang");
  form.set("address[zipcode]", "20095");
  form.set("project_match[comment]", `Datei-Upload: ${filename}`);
  form.set(field, blob, filename);
  const res = await ctx.hero.leadMultipart(form);
  if (res?.status !== "success") {
    throw new HeroError(`Upload fehlgeschlagen: ${JSON.stringify(res).slice(0, 300)}`);
  }
  // HERO used to keep lead files as loose file_uploads; now it files them as a document of the
  // inbox project. Look in both places, and only at this file name, so parallel uploads don't mix.
  let uploads = [];
  for (let attempt = 0; attempt < 3 && !uploads.length; attempt++) {
    await sleep(2e3);
    const d = await ctx.hero.gql(
      `query { contacts(search: "upload-inbox@example.com", first: 1) {
         project_matches { file_uploads(first: 50) { uuid filename created }
           customer_documents { file_upload { uuid filename created } } } } }`
    );
    uploads = (d.contacts?.[0]?.project_matches ?? [])
      .flatMap((pm) => [...(pm.file_uploads ?? []), ...(pm.customer_documents ?? []).map((c) => c.file_upload)])
      .filter((f) => f?.uuid && f.filename === filename);
  }
  if (!uploads.length) throw new HeroError("Upload gemeldet, aber keine Datei auffindbar.");
  uploads.sort((a, b) => String(b.created).localeCompare(String(a.created)));
  return uploads[0].uuid;
}


export const domainTools = [...readTools, ...writeTools];
export { checkVariables, getConfig, gross, resolveDocumentType };
