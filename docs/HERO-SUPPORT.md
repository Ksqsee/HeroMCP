# Fragen an den HERO-Support

Diese Punkte hat der Capability-Check (`npm run capabilities`, Ergebnis in
[`CAPABILITIES.md`](CAPABILITIES.md)) gegen die GraphQL-API v7 belegt, aber nicht
lösen können. Jede Frage nennt, was probiert wurde und was HERO geantwortet hat.
Fertig zum Versenden an den HERO-Support.

---

Hallo HERO-Team,

wir binden HERO über die GraphQL-API (`/api/external/v7/graphql`) an. Folgende Punkte
konnten wir nicht klären:

**Löschen und Stornieren**

1. **Projekte löschen:** Es gibt keine Lösch-Mutation, und `update_project_match` mit
   `is_deleted: true` antwortet erfolgreich, ändert aber nichts. Gibt es einen Weg?
2. **Leistungen löschen:** `update_supply_service` ignoriert `is_deleted: true` ebenso
   (Artikel über `update_supply_product_version` funktionieren). Gibt es einen Weg?
3. **Veröffentlichte Rechnungen:** `delete_document` → „Internal server error“;
   `transition_customer_document_status` nach `DELETED`/`REVOKED` → „Invalid status
   transition from PUBLISHED“. Wie storniert man eine Rechnung per API (Stornorechnung mit
   Bezug auf die Rechnung)?
4. **Aufträge:** Welche `status_code` sind für `FieldService_Job` gültig, und wie löscht
   man einen Auftrag? Die API speichert jede Zahl (z. B. 999 → Status „unknown“).
5. **Eingereichte Zeiten:** `update_tracking_time` mit `status_code: 500` löscht neue
   Zeiten, bei einer eingereichten Zeit (Status 100) ändert sich kommentarlos nichts.

**Formate**

6. **Checklisten-Vorlagen:** `create_field_service_checklist_template` funktioniert nur
   mit leerem `data`. Jeder Eintrag (`{label, type}`, mit `options`, `id`/`uuid`, Typen
   `checkbox`/`text`/`headline`) führt zu „Internal server error“. Welches Format erwartet
   `data.entries` bei Vorlagen? (Bei `create_field_service_checklist` klappt `{label, type}`.)
7. **Kalender-Import:** `create_calendar_import` antwortet bei jedem Wert für `resource`
   mit `resource.0: "invalid"` (probiert: `partner`, Partner-/Nutzer-IDs, `partner:<id>`,
   JSON, die Kalender-URL selbst, `calendar`, `ical`, `events`). Was erwartet `resource`?
8. **Sortierung:** `orderBy` nimmt nur noch einen Feldnamen (aufsteigend); `"date desc"`
   wird abgelehnt. Für „neueste zuerst“ nutzen wir `last: n` + `offset`. Ist das so
   gedacht und stabil, oder gibt es eine Richtungsangabe?

**Belege (Receipt-Plugin)**

9. **Datei anhängen:** `Receipt_CreateReceipt` mit `fileUploadUuid` → „Upload is not
   temporary“. Uploads per API gehen nur über die Lead-API, die die Datei sofort ablegt.
   Wie lädt man eine temporäre Datei für einen Beleg hoch?
10. **Freigeben:** `Receipt_ApproveReceipt` → „Der Beleg kann erst freigegeben werden,
    wenn alle Pflichtangaben vorliegen.“ Welche Angaben sind Pflicht, und wie setzt man
    den Lieferanten (`customerId` zeigt nicht auf Kontakte)?
11. **Aufteilen auf Projekte:** `Receipt_SetPositionDivision` → „Positionen lassen sich
    noch nicht auf mehrere Projekte aufteilen.“ Ab wann?

**Neue und freizuschaltende Funktionen**

12. **Globale Suche:** `global_search` ist veraltet („Use GlobalSearch_ResultItems
    instead“), `GlobalSearch_ResultItems` gibt es für uns aber noch nicht. Ab wann?
13. **Serviceobjekte:** `update_field_service_object` ohne `id` → „A service object id is
    required“, und es gibt keine Anlege-Mutation. Wie legt man Serviceobjekte an?
14. **Für unseren Account nicht freigeschaltet:** Webhooks („External webhook access is not
    enabled for this company“), `Automation_SyncWebhooks` und Lager
    (`create_stock_material`: „Access denied to this endpoint“), außerdem hat keiner unserer
    Dokumenttypen `has_payment_relevance_status`. Wie schaltet man das frei?

**Fehler in der API**

15. Einzelne Felder liefern „Internal server error“, während der Rest der Antwort gültig
    ist, z. B. `Documents_SupplyService.is_deleted` (bei `create_supply_service` und
    `new_supply_service`). Bei Mutationen ist das heikel: Die Änderung ist erfolgt, die
    Antwort meldet aber einen Fehler.
16. `unreadNotifications` liefert `TopNavigationNotification`; laut Introspection hat der
    Typ `user_id` und `modified`, die Validierung lehnt diese Felder aber ab („Cannot query
    field …“).
17. `create_document` mit `publish: true` ohne `set_recipient` → nur „Internal server error“
    (intern 422). Eine sprechende Fehlermeldung würde helfen.
18. Ein Leistungspreis (`net_price_per_unit`) wird ohne `is_fixed_net_price: true` still
    verworfen; die Mutation meldet trotzdem Erfolg.

Vielen Dank!
