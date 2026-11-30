# Verbesserungsprotokoll

Jede Runde: frische Test-Agenten mit einem neuen Blickwinkel, jeden Befund nachstellen, die
schwersten beheben, alles neu prüfen (Unit-Tests, Vollcheck gegen HERO), einspielen.
Regeln: keine Sperre lockern, kein Test wird abgeschwächt, nur eigene Testdaten im Testkonto.

## Runde 1 (30.11./01.12.2026, Version 4.0.0)

**Blickwinkel:** Arbeitswoche Maler (Schreibrolle), Gerüstbau (Admin), Bau §13b und
Elemente (Schreibrolle), Rechenprüfung des neuen Codes, Sicherheitsprüfung zweiter Durchgang.

**Ergebnis der Arbeitswochen:** Alle Summen stimmten auf den Cent, keine Doppelbuchung, alle
Ablehnungen waren verständlich. Urteil der Tester: Geld-Weg alltagstauglich; Reibung bei
Baustellen-Adresse, Fotos, Teil-Lieferschein.

| Schwere | Befund | Behoben |
|---|---|---|
| hoch | Schlussrechnung übersah Abschläge, wenn das Angebot dazwischen per copy_offer geändert wurde | Abschläge des Projekts werden abgezogen, egal für welche Angebotsversion |
| hoch | §13b-Rechnung mit Stammleistungen trug 19 % MwSt. | §13b erzwingt 0 %; Stammleistungen und abweichende Sätze werden vorher abgelehnt |
| hoch | Über wiederholtes Skonto ließ sich eine Rechnung fast ganz abschreiben (nicht rückholbar) | Skonto aller Zahlungen einer Rechnung zusammen höchstens 10 %; Zahlungsdatum geprüft |
| hoch | Auftrag zeigte die Büroadresse des Kunden statt der Baustelle | Baustellen-Adresse je Projekt (create_project, update_project); Aufträge übernehmen sie |
| mittel | update_customer änderte die Adresse eines nicht genannten Projekts mit | jedes Projekt bekommt einen eigenen Adress-Eintrag |
| mittel | Schreibrolle konnte eine negative Rechnung schreiben (Storno von Hand) | nur noch Admin |
| mittel | Abschlag, Rechnung, Auftragsbestätigung auf ein abgelehntes Angebot möglich | abgelehnt mit Hinweis |
| mittel | copy_offer lehnte auch ein angenommenes Angebot mit Folgedokumenten ab | bleibt bestehen, mit Warnung |
| mittel | Stammnummern wurden unscharf verglichen ("1.10" = "11.0") | genauer Vergleich |
| mittel | find_free_slots bot vergangene Tage an; Einsatzplan konnte bei über 200 Einträgen still unvollständig sein | nur ab heute; Hinweis bzw. Abbruch |
| mittel | create_lead brach bei einem nicht ladbaren Foto ganz ab | Kunde und Projekt entstehen, Fotos werden gemeldet |
| mittel | Firmen-Kürzel mit Umlauten konnten denselben Schlüsselnamen ergeben | Umlaute werden umgeschrieben, Kollision wird abgelehnt |
| mittel | Protokoll ohne Einträge für Löschungen und fehlgeschlagene Schreibvorgänge | mit Art, id und Fehlermarke |
| niedrig | 1 Cent Unterschied zwischen Abschlägen plus Schlussrechnung und Angebot (MwSt.-Rundung je Rechnung) | wird in der Antwort genannt |
| niedrig | Projektstufe sprang durch eine Rechnung von selbst | Antwort nennt die Stufe |
| niedrig | Texte, Empfänger und Rabatt-Prozent eines Dokuments nicht lesbar | get_document zeigt sie |
| niedrig | Lieferschein nur über alle Positionen des Angebots | Auswahl einzelner Positionen |
| niedrig | Skonto nur als Euro-Betrag | auch als Prozentsatz; Antwort nennt den erwarteten Betrag |
| niedrig | Stornorechnung in der Antwort positiv; gelöschter Kontakt sah lebendig aus; Geburtsdatum für Nur-Leser lesbar | behoben |

**Bewusst nicht gemacht:**
- Pause bei Zeitbuchungen: HERO kennt Pausen als eigene Einträge; zwei Buchungen (vor und nach
  der Pause) bilden das ab.
- Zusammengesetzte Einheiten (m² je Woche): HEROs Einheitenliste ist fest.
- Lieferschein ohne Preise: steuert die Dokumentvorlage in HERO.
- Eigene Abschlagsarten aus HEROs Oberfläche erkennt die Schlussrechnung nicht; solche
  Projekte bitte in HERO abrechnen.

**Offen:** Belege als Kosten in der Projektakte; Zeitkategorie bei log_time wählbar;
Fotos mit Schreibrolle brauchen die genaue Adresse der Foto-Quelle in `UPLOAD_HOSTS`.
