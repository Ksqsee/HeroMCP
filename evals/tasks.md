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
