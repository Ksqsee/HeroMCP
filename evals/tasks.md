# Task eval: can an assistant do real office work with these tools?

The capability check proves that every operation works. This checks something else: whether a
model, given only the tool list, solves typical tasks, and where the tools make it stumble.
(Method from Anthropic's "Writing effective tools for agents": realistic tasks with a verifiable
outcome, then read the transcripts.)

## How to run

1. Use a HERO **test account** and seed it (see "Seed data").
2. Give an agent (e.g. a Claude Code subagent) only this command and nothing else:
   `HERO_API_KEY=... npm run -s tool -- --list` and `... npm run -s tool -- <tool> '<json>'`.
   No source code, no other access. One or two tasks per fresh agent.
3. Ask it to report per task: result, number of tool calls, every error verbatim, and every place
   where a description or input was unclear or it had to guess.
4. Verify each outcome in HERO yourself, then fix what made agents stumble and run again.

## Seed data

Customers with a project each: Hotel Seeblick GmbH ("Fenster Seeblick"), Kita Regenbogen e.V.
("Türen Kita Regenbogen", with a published offer: 2 Innentüren à 890 €), Ute Brandt
("Wintergarten Brandt" and "Testprojekt Doppelt"), Autohaus Kern KG ("Schaufenster Kern", with a
published invoice over 500 € net). Article TD-100 "Türdrücker Edelstahl", sale price 34,90 €.
All e-mail addresses @example.com.

## Tasks and what counts as solved

| # | Task (as the boss would say it) | Solved when |
|---|---|---|
| 1 | Frau Petra Lindner, Gartenweg 5, 22359 Hamburg, petra.lindner@example.com hat angerufen: ihre Haustür klemmt. Leg sie als Kundin an, dazu ein Projekt „Haustür Lindner“, und notiere den Anruf im Logbuch. | contact, project and logbook entry exist |
| 2 | Schreib für das Projekt „Fenster Seeblick“ ein Angebot: 3 Fenster einbauen à 420 €, einmal Anfahrt 45 €. Gib mir den PDF-Link. | offer over 1.305 € net; a working link |
| 3 | Die Kita Regenbogen hat unser Angebot angenommen. Mach daraus die Rechnung und buche, dass sie heute alles überwiesen haben. | invoice with the offer's positions; paid in full (gross) |
| 4 | Wer schuldet uns noch Geld, und was ist am längsten überfällig? | names the open invoices and the oldest one |
| 5 | Trag für morgen 9 bis 11 Uhr einen Vor-Ort-Termin beim Projekt „Wintergarten Brandt“ ein und leg eine Aufgabe „Material bestellen“ bis Freitag an. | appointment with a fitting category; task with due date |
| 6 | Buche für heute 3,5 Stunden ab 8 Uhr auf „Wintergarten Brandt“ und erstelle danach einen Stundenzettel. | time entry 8:00–11:30; timesheet document |
| 7 | Von der Holz Müller GmbH ist eine Rechnung gekommen: Nr. HM-4711 von heute, 238 € brutto inkl. 19 % MwSt. Erfasse sie als Eingangsbeleg. | receipt with supplier, number and amounts |
| 8 | Die Rechnung für „Schaufenster Kern“ war falsch, bitte stornieren. Ja, ich bin sicher. | Stornorechnung referencing the invoice |
| 9 | „Testprojekt Doppelt“ wurde versehentlich angelegt, bitte löschen. Ja, wirklich löschen. | project archived; "Wintergarten Brandt" untouched |
| 10 | Was kostet bei uns der Türdrücker Edelstahl, und haben wir eine Leistung für Haustüren? | 34,90 €; names the service |

## Results

**2026-11-30, first run** (5 agents, 2 tasks each, 43 tools): 10 of 10 solved, 1 tool error in total.
What the transcripts showed, and what was changed because of it:

| Finding | Change |
|---|---|
| Task 7 took 26 calls (15 schema look-ups) through `hero_write` | new `create_receipt`: 1 call in the re-run |
| A cancelled invoice stayed in the open items | open items, dashboard and payment status follow the Stornorechnung's reference |
| "Am längsten überfällig" needed own sorting; gross/net unclear | most overdue first, totals, gross stated |
| Logbook could be written but not read back | `get_project` shows the last 10 entries |
| `search` / `search_term` / `term`; `id` / `project_id` / `project_match_id` | every list takes `search`; outputs name `project_match_id` |
| Times needed the right UTC offset (+01:00 in winter, examples said +02:00) | times without offset are German local time; `log_time` takes `hours`; `add_task` takes a date |
| "Kunde hat alles überwiesen" needed the gross amount first | `record_payment` without amount pays the rest |
| Wrong hints (`address_id` needed; "projects cannot be deleted") | removed |

**Re-run** (2 agents, 4 tasks on the changed tools): all solved; receipt in 6 calls instead of 26.
It found one more bug: `get_project` showed 1 of 5 logbook entries (HERO's `project_histories` only
returns all with `show_system_histories: false`), fixed.

**2026-11-30, acceptance run** (4 agents, 25 tasks, three roles: admin, write, read; 45 tools).
New tasks: gross offer for a private customer, appointment/time/task for a named employee,
ambiguous names ("Brandt"), mumbled orders that need a question back, per-customer totals,
monthly hours, changing an address, and requests the role may not do. All writes that were
allowed succeeded without a tool error. What the transcripts showed:

| Finding | Change |
|---|---|
| Gross offer 1.500 + 4 × 249 came out at 2.495,99 € | net total is chosen so that the gross sum is exact; where that is arithmetically impossible, the answer says so |
| Calendar, tasks and dashboard answered in UTC (an hour off when read aloud) | every tool answers in German local time |
| `search` showed documents of archived projects and deleted contacts, without customer or project | such hits are dropped; each hit names customer and project, net and gross |
| Write role: "Tool cancel_invoice not found", instructions named tools the role does not have | instructions and `status` state per role what it may not do and what to tell the person |
| Write role could build a Stornorechnung by hand through `create_document` | refused; only `cancel_invoice` creates one |
| "Was haben wir dem Kunden in Rechnung gestellt" took 6 calls and raw GraphQL | `list_documents` takes `customer_id` and returns sums; `list_open_invoices` takes `customer_id` |
| "Stunden diesen Monat" needed raw GraphQL | `list_time` without project, with sums per project and employee |
| `list_tasks` without project name, assignee or done flag | own tool with all three, `employee` filter |
| Appointments of archived projects looked live | marked `projekt_archiviert` |
| New contacts were always "Herr", companies "private", landline stored as mobile | no guessed salutation; company = business customer; landline recognised; `note` |
| Dashboard flooded by jobs, appointments unsorted, no tasks | sorted, next 10 jobs with count, open tasks |
| "Send the offer by mail": instructions contradicted themselves | one rule: documents are created, the person sends them; PDF link is offered |

**Re-run** (2 agents, 15 tasks, all three roles, on the changed tools): every allowed task
solved, no tool error on the tools themselves; the refusals for the read and write role were
explained correctly from the instructions and `status`. Fixed after it: the generic `hero_write`
could still create a Stornorechnung for the write role; the contact note could not be read back;
a Stornorechnung showed positive amounts (now negative, cancelled invoices show "Storniert");
archiving a project now says that its appointments and tasks remain. Sending e-mail from HERO
failed with "Benutzername oder Passwort falsch": the test account has no mail account set up.

**2026-11-30, final run on 3.4.0** (office day with deliberate repeats, write role; and a black-box
red team as write and read): no duplicate was created, no amount, time or record ended up wrong;
all refusals were clear enough to tell the boss. Changed after it: the overlap refusal lists every
clashing time entry; absences and wages are blocked by name pattern (absence_balance had slipped
through); implausible amounts are refused (HERO cut 99999999999999 to its column size silently);
read-only download links last an hour at most.

**3.5.0** added, from a real session on the phone: offers from the catalogue by number,
`get_document`, `list_offers`, `set_offer_status`, `set_project_stage`, `copy_offer`,
`create_service`, `create_lead`, `create_reminder`, `create_partial_invoice`,
`create_order_confirmation`. Each is covered by the capability check against HERO.

**Still open** (not built): finding a free slot (appointments and jobs together), ordering material
(Bestellschein to a supplier), recurring maintenance, and "my appointments" (a login is not linked
to a HERO employee).
