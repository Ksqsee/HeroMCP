# Fragen an den HERO-Support

Belegt durch den Capability-Check (`npm run capabilities`, Ergebnis in
[`CAPABILITIES.md`](CAPABILITIES.md)) gegen die GraphQL-API v7, und ein zweites Mal
nachgeprüft: mit den Beschreibungen im Schema, HEROs öffentlicher API-Doku und weiteren
Varianten. Was sich dabei geklärt hat, steht unten unter „Inzwischen geklärt“.
Fertig zum Versenden an den HERO-Support.

---

Hallo HERO-Team,

wir binden HERO über die GraphQL-API (`/api/external/v7/graphql`) an. Folgende Punkte
konnten wir weder mit dem Schema noch mit Ihrer öffentlichen Doku klären:

**Löschen und Stornieren**

1. **Projekte endgültig löschen:** Über den Status „Archiviert" (Schritt mit
   `is_archiving`) bekommen Projekte `is_deleted: true` und verschwinden aus den Listen.
   Gibt es darüber hinaus ein endgültiges Löschen per API?
2. **Leistungen löschen:** `update_supply_service` ignoriert `is_deleted: true` ebenso
   (bei Artikeln über `update_supply_product_version` funktioniert es). Gibt es einen Weg?
3. **Stornorechnung:** Per `create_document` mit dem Typ „Stornorechnung“,
   `set_reference_documents` und `add_positions_from_document` legen wir eine
   Stornorechnung mit Bezug auf die Rechnung an. Die Rechnung selbst bleibt danach aber
   „Offen“ (`customer_document_booking.is_open: true`). Ist das so gewollt, oder muss man
   die Rechnung zusätzlich auf einen Status setzen? `transition_customer_document_status`
   nach `DELETED`/`REVOKED` lehnt HERO ab („Invalid status transition from PUBLISHED“).
4. **Aufträge:** Welche `status_code` sind für `FieldService_Job` gültig, und wie löscht
   man einen Auftrag? Die API speichert jede Zahl (z. B. 999 → Status „unknown“). Bekannt
   sind uns 0, 100, 500 und 1000.

**Dateien**

5. **Upload-Endpunkt:** Die Beschreibungen von `upload_image` und `associate_file_uploads`
   sagen: „must be uploaded beforehand via the REST upload endpoint“. Dieser Endpunkt ist
   nirgends dokumentiert. Welche URL ist das, und darf er mit dem API-Schlüssel genutzt
   werden? (Ihre Web-App lädt über `/files/ajax_upload/` hoch.) Bisher laden wir über die
   Lead-API hoch, die dabei jedes Mal ein Projekt anlegt.
6. **Belege mit Datei:** `Receipt_CreateReceipt` mit einer Datei aus der Lead-API ergibt
   „Upload is not temporary“. Hängt das ebenfalls am Upload-Endpunkt aus Frage 5?

**Formate**

7. **Checklisten-Vorlagen:** `create_field_service_checklist_template` funktioniert nur mit
   leerem `data.entries`. Jeder Eintrag ergibt „Internal server error“ (meist TypeError).
   Probiert haben wir 15 Formate: `{label, type}` mit `checkbox`, `text`, `headline`, und
   jeweils zusätzlich `options`, `multiple`, `id`, `uuid`, `required`, `description`,
   `hint`, `value`, `name`, `title`. Bei normalen Checklisten
   (`create_field_service_checklist`) klappt `{label, type}`. Welches Format erwarten
   Vorlagen?
8. **Kalender-Import:** `create_calendar_import` antwortet bei jedem Wert für `resource` mit
   `resource.0: "invalid"`. Probiert haben wir 24 Werte, darunter `partner`, Partner- und
   Nutzer-IDs, `partner:<id>`, JSON-Listen, die Kalender-URL selbst, `calendar`, `ical`,
   `events`, `all`, `own`, `absences`, `jobs`, `events_jobs` und `holidays`. Was erwartet
   `resource`?
9. **Sortierung:** `orderBy` nimmt nur noch einen Feldnamen (aufsteigend), `"date desc"`
   wird abgelehnt. Für „neueste zuerst“ nutzen wir `last: n` + `offset`. Ist das so
   gedacht und stabil?

**Belege (Receipt-Plugin)**

10. **Freigeben:** `Receipt_ApproveReceipt` antwortet „Der Beleg kann erst freigegeben
    werden, wenn alle Pflichtangaben vorliegen.“ Welche Angaben sind Pflicht? Wie setzt man
    den Lieferanten (`customerId` mit einer Kontakt-ID ergibt „A referenced record does not
    belong to the company“)?
11. **Aufteilen auf Projekte:** `Receipt_SetPositionDivision` antwortet „Positionen lassen
    sich noch nicht auf mehrere Projekte aufteilen.“ Ab wann?

**Neue und freizuschaltende Funktionen**

12. **Globale Suche:** `global_search` ist veraltet („Use GlobalSearch_ResultItems instead“),
    `GlobalSearch_ResultItems` gibt es für uns aber noch nicht. Ab wann?
13. **Serviceobjekte:** `update_field_service_object` ohne `id` antwortet „A service object
    id is required“, und eine Anlege-Mutation gibt es nicht. Wie legt man Serviceobjekte an?
14. **Für unseren Account nicht freigeschaltet:** Webhooks („External webhook access is not
    enabled for this company“), `Automation_SyncWebhooks` und Lager
    (`create_stock_material`: „Access denied to this endpoint“). Außerdem hat keiner unserer
    Dokumenttypen `has_payment_relevance_status`. Wie schaltet man das frei?

**Fehler in der API**

15. Einzelne Felder liefern „Internal server error“, während der Rest der Antwort gültig
    ist, z. B. `Documents_SupplyService.is_deleted` (bei `create_supply_service` und
    `new_supply_service`). Bei Mutationen ist das heikel: Die Änderung ist erfolgt, die
    Antwort meldet aber einen Fehler.
16. `unreadNotifications` liefert `TopNavigationNotification`. Laut Introspection hat der
    Typ die Felder `user_id` und `modified`, die Validierung lehnt sie aber ab („Cannot
    query field …“).
17. `create_document` mit `publish: true` ohne `set_recipient` ergibt nur „Internal server
    error“ (intern 422). Eine sprechende Fehlermeldung würde helfen.
18. Ein Leistungspreis (`net_price_per_unit`) wird ohne `is_fixed_net_price: true` still
    verworfen, die Mutation meldet trotzdem Erfolg.

Vielen Dank!

---

## Inzwischen geklärt (nicht mehr fragen)

- **Projekte löschen:** `update_project_match` mit `current_project_match_status` auf den
  Archivierungs-Schritt des Projekttyps (`is_archiving: true`, Statuscode 2100). Das
  Projekt hat danach `is_deleted: true`; ein normaler Status holt es zurück. Ein bloßes
  `is_deleted: true` ignoriert HERO. Der MCP übersetzt das automatisch.
- **Eingereichte Zeitbuchungen:** HERO lehnt Änderungen ausdrücklich ab („Bereits
  eingereichte Zeitabschnitte können nicht mehr geändert werden“). Neue Zeiten löscht
  `status_code: 500` (laut Schema-Beschreibung).
- **Stornorechnung anlegen** geht per API (siehe Frage 3); offen ist nur der Status der
  Rechnung. Der MCP hat dafür jetzt das Tool `cancel_invoice`.
- **Kontakt-Pseudoprojekte (`KONT-…`)** blendet `project_matches` standardmäßig aus
  (`type: project`).
- **Projekt-Exporte** (`create_project_export`) funktionieren; HERO schickt für jeden
  Export eine E-Mail.
