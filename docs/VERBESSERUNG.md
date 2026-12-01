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

## Runde 2 (01.12.2026, Version 4.0.1)

**Blickwinkel:** Büro-Tag mit schlampigen, sich ändernden Ansagen (Admin); dritter Angriffstest
auf die neuen Werkzeuge (Lese- und Schreibrolle, ohne Quellcode); 83 neue automatische Tests der
Geld- und Planungsregeln gegen ein nachgebautes HERO.

**Angriffstest:** Alle Rollen-Grenzen hielten, alle früheren Lücken blieben zu. Ein Befund (niedrig).

| Schwere | Befund | Behoben |
|---|---|---|
| hoch | Ein Abschlag galt als schon abgezogen, wenn seine Nummer in einer anderen Nummer oder einem Datum vorkam ("11" in "20.11.2026"); der Kunde hätte ihn doppelt bezahlt (von den neuen Tests gefunden) | genauer Vergleich der Rechnungsnummer |
| hoch | copy_offer rechnete neue Positionen netto, auch wenn das Angebot brutto gebaut war (787 € zu teuer im Test) | `prices_are_gross` in copy_offer; die Antwort nennt, wie gerechnet wurde |
| hoch | Ein Datum, das es nicht gibt (31.02.), rutschte still auf den 3. März | wird abgelehnt |
| mittel | cancel_invoice warnte erst nach dem Storno, dass schon Geld eingegangen ist | fragt vorher (`confirm_paid`) |
| mittel | Zweite Abschlagsrechnung ohne Hinweis auf die erste (40 % + 30 %) | Antwort nennt frühere Abschläge und den berechneten Anteil |
| mittel | Angebot löschbar, obwohl sich Rechnungen darauf beziehen | abgelehnt |
| mittel | Kunde löschen: kein Hinweis auf Geld, das auf stornierte Rechnungen eingegangen ist | Antwort nennt den zu erstattenden Betrag |
| niedrig | Zahlung vor dem Rechnungsdatum; Zeitbuchung ohne Namen ging kommentarlos auf den Schlüsselinhaber; Überschneidung über Mitternacht; Rabatt über 100 % | abgelehnt bzw. Hinweis |
| niedrig | Protokoll im Test-Werkzeug immer leer | lag am Test-Werkzeug (kein dauerhafter Speicher); behoben, live funktionierte es |

**Bewusst nicht gemacht:**
- Überzahlung und Vorauszahlung in bar: HEROs Schnittstelle kennt weder Zahlungsart noch Guthaben.
- Ein Storno lässt sich nicht zurücknehmen; eine neue Rechnung bekommt eine neue Nummer.
- "Gelöscht" heißt in HERO: aus den Listen entfernt; die Daten bleiben über ihre id lesbar. Die
  Antwort sagt das jetzt.

**Offen:** eigener Standardtext und Zusatztext können sich widersprechen (z. B. Gültigkeit 4
gegen 6 Wochen): die Vorlage in HERO anpassen. Eine volle Rechnung zu einer älteren
Angebotsversion sperrt die Rechnung zur neuen Version nicht.

## Runde 3 (01.12.2026, Version 4.0.2)

**Blickwinkel:** 22 schnelle Alltagsfragen (Schreibrolle), gemessen in Aufrufen und falscher
Werkzeugwahl; Prüfung des in Runde 1 und 2 schnell geänderten Codes auf Folgefehler.

**Effizienz:** 30 Aufrufe für 22 Fragen (ideal 22 bis 24), 17 Fragen mit einem Aufruf.

| Schwere | Befund | Behoben |
|---|---|---|
| hoch | Die Rechnung zu einem Nachtragsangebot zog den Abschlag des Hauptangebots mit ab; die Schlussrechnung des Hauptangebots hätte ihn dann nicht mehr abgezogen | Abschläge zählen für ihr Angebot und dessen frühere Versionen, nicht für andere laufende Angebote des Projekts; copy_offer vermerkt, welches Angebot es ersetzt |
| mittel | Auftragsbestätigung über einen Teil der Positionen verlor den Rabatt | Rabatt wird als Prozentsatz übernommen |
| mittel | update_customer schrieb erst und meldete dann einen Fehler (Kunde ohne vollständige Adresse) | prüft vorher |
| mittel | Protokoll entschied am Wortlaut der Fehlermeldung, ob etwas geschrieben wurde (zu viel und zu wenig) | zählt, ob wirklich ein Schreibbefehl an HERO ging |
| mittel | Baustellen-Adressen sammelten sich als Dubletten am Kontakt | gleiche Adresse = ein Eintrag |
| mittel | Projekt nur per Nummer oder id zu öffnen ("Internal server error" bei einem Namen) | Projektname genügt; bei mehreren Treffern werden sie genannt |
| mittel | "Berechnet, bezahlt, offen" brauchte mehrere Werkzeuge | jede Rechnungszeile zeigt bezahlt und offen, mit Summen |
| mittel | "Rest überwiesen" wurde als Doppelbuchung abgelehnt, wenn der Rest dem ersten Betrag glich | ohne Betrag (= Rest) keine Doppelprüfung |
| niedrig | Firma ohne Nachname ließ sich nicht anlegen; Zahlungsdatum 30.02. ging durch; Auftrag mit Mitarbeiter blieb "Offen"; Fehlermeldung beim Auftrag nannte den Kunden des Projekts nicht; Belege-Summe vermischte Entwürfe | behoben |

**Bewusst nicht gemacht:**
- Werkzeugliste kürzen: Claude lädt die Werkzeuge bei Bedarf nach; der Gewinn wäre klein, das
  Risiko schlechterer Werkzeugwahl real.
- Rückwärts-Kompatibilität der Firmen-Kürzel: Mehr-Firmen-Betrieb ist noch nirgends im Einsatz.

**Offen:** Materialkosten in der Projektakte lesen nur die neuesten 200 Belege des Betriebs.

## Runde 4 (01.12.2026, Version 4.0.3)

**Blickwinkel:** ein Tag in der Nur-Lesen-Rolle (alle Zahlen zwischen den Werkzeugen
verglichen, Versuche, mehr zu sehen als erlaubt); eine Woche Service- und Wartungsbetrieb
(Aufträge, Checklisten, Notdienst, Stundenzettel); 45 automatische Tests dafür, was die
Werkzeuge melden, wenn HERO mitten im Vorgang ausfällt.

**Service-Woche:** alle Aufträge, Zeiten und Beträge stimmten; Baustellen-Adressen wurden richtig
vom Projekt übernommen. **Lese-Tag:** Geldbeträge überall gleich, bis auf die Zahlungseingänge.

| Schwere | Befund | Behoben |
|---|---|---|
| hoch | Zahlungseingänge zählten Geld auf später stornierte Rechnungen mit (im Test 2,8-fach zu hoch) | zählen nicht mehr in die Summe, werden getrennt genannt |
| hoch | Sechs Stellen, an denen der Vorgang in HERO schon passiert war, ein Lesefehler danach aber "fehlgeschlagen" oder eine falsche Zahl meldete (Schlussrechnung, Zahlung, Kunde löschen, Kontakt ändern, Mahnung, Auftrag) | Antwort sagt, was angelegt ist, und warnt vor Wiederholung |
| mittel | Nur-Leser konnte über die freie Abfrage das firmenweite Änderungsprotokoll, Berechtigungen und gelöschte Datensätze lesen; Einkaufspreise standen in der Artikelliste | für Nicht-Admins gesperrt; Einkaufspreis für Nur-Leser ausgeblendet |
| mittel | Auftrag oder Termin am Feiertag, bei Abwesenheit oder mit Überschneidung ohne jeden Hinweis | die Antwort nennt die Konflikte |
| mittel | "Storniert" hieß "erledigt"; ein stornierter Auftrag blockierte weiter die Planung | update_job mit cancel |
| mittel | Zeiten ließen sich nicht auf einen Auftrag buchen | log_time mit job_id |
| niedrig | "offen" bei Aufträgen heißt in HERO "nicht zugewiesen" | Filter "unerledigt"; Beschreibung |
| niedrig | Rechnungsstatus überall "Erstellt"; "bezahlt" ohne Hinweis auf Skonto; Nur-Leser bekam Schreib-Anweisungen; Stufe "Archiviert" in status | Bezahlt / Teilzahlung / Offen; davon_skonto; eigene Anweisungen; entfernt |

**Bewusst nicht gemacht:**
- Abwesenheit eintragen als eigenes Werkzeug: HERO könnte dabei E-Mails an Genehmiger senden;
  das wurde nicht getestet. Geht weiter über hero_write, Genehmigen nur als Admin in HERO.
- Wartungsintervalle, Serviceobjekte, Zahlungsart, Rechnungsdatum: kann HEROs Schnittstelle nicht.
- Checklisten abhaken: nur in der HERO-App.

**Offen (in Runde 5 behoben):** Suche nach einem Kundennamen findet dessen Dokumente nicht (HEROs Suche findet
Dokumente nur über ihre Nummer); dafür list_documents mit customer_id.

## Runde 5 (01.12.2026, Version 4.0.5)

**Blickwinkel:** Halten die Beschreibungen der Werkzeuge, was der Code tut (jede Beschreibung gegen
den Code gelesen)? Hält die Anleitung, was sie verspricht (rund 60 Beispielsätze der Anleitung im
Testkonto ausprobiert, alle Geldbeträge nachgerechnet)?

**Ergebnis:** die meisten Sätze der Anleitung stimmen, alle Beträge waren richtig.

| Schwere | Befund | Behoben |
|---|---|---|
| hoch | Kurz nach Mitternacht entstand dieselbe Rechnung, Abschlagsrechnung, Mahnung oder dasselbe Angebot ein zweites Mal: HERO datiert Dokumente nach Weltzeit, also noch auf gestern, und die Doppel-Sperre suchte nur nach "heute" | die Sperre kennt beide Tage; zwei Tests zur Uhrzeit 00:30 |
| mittel | Zeit auf einen Auftrag buchen (log_time mit job_id) schlug immer fehl: HERO nimmt Projekt ODER Auftrag | die Zeit steht am Auftrag; das Projekt muss dann nicht genannt werden |
| mittel | Suche nach einem Kundennamen fand dessen Dokumente nicht | die Suche zeigt dann die neuesten Dokumente der gefundenen Projekte |
| mittel | Beschreibungen versprachen anderes als der Code (Abschlagsrechnung von Hand, 31-Tage-Grenze, Mitarbeiter am Auftrag, E-Mail-Aussagen, fehlende Bestätigungs-Schalter) | Beschreibungen berichtigt; Auftrag mit Doppel-Sperre; stornierte Rechnung zeigt offen 0 |
| niedrig | Anleitung versprach zu viel: Fotos per Link (lädt nur der Admin), "mit deinem Namen" im Logbuch, Überschneidungen "werden gemeldet" (Termin entsteht trotzdem), Endsumme immer auf den Cent | Anleitung sagt jetzt, wie es wirklich ist; Zeile für "Auftrag fällt aus" |
| niedrig | Stundenzettel mit Weltzeit-Datum in amerikanischer Schreibweise | deutsches Datum mit Uhrzeit von bis |

**Bewusst nicht gemacht:**
- Fotos per Link für alle: bleibt gesperrt (sonst könnte ein Text in HERO Claude dazu bringen,
  fremde Adressen abzurufen). Der Betrieb kann seine Foto-Adresse freigeben (UPLOAD_HOSTS).
- Termin bei Überschneidung ablehnen: im Handwerk sind Doppelbelegungen oft gewollt; es bleibt bei
  der Meldung in der Antwort.
- Stundenzettel ohne Preisspalten: das Layout gehört HERO.

**Offen:** Kurz nach Mitternacht landen Rechnungen in HERO noch auf dem Vortag (HEROs Datum),
Zahlungen auf dem neuen Tag. Am Monatsende kann das den Umsatz um einen Tag verschieben.

## Runde 6 (01.12.2026, Version 4.0.6)

**Blickwinkel:** Datum und Uhrzeit. Eine Durchsicht des Codes auf jede Stelle, an der Weltzeit und
deutsche Zeit verwechselt werden können; dazu ein Test im Testkonto mit Randzeiten (Mitternacht,
Zeitumstellung, Jahreswechsel, Schalttag, deutsche Datumsschreibweise, Ende vor Anfang).

**Ergebnis:** Termine, Aufträge und Zeiten um Mitternacht, am Jahreswechsel und am 29.02. werden
richtig gespeichert und überall gleich angezeigt; Tages-, Wochen- und Monatssummen stimmen.

| Schwere | Befund | Behoben |
|---|---|---|
| hoch | Umsatz und Zahlungseingänge mit deutschem Datum ("01.12.2026") oder einem Tag, den es nicht gibt: kein Fehler, sondern still der ganze Umsatz oder gar nichts | wird abgelehnt mit dem erwarteten Format; ebenso Ende vor Anfang (auch bei Zeiten und Kalender) |
| hoch | Mahnung mit einer Zahlungsfrist in der Vergangenheit wurde angelegt | abgelehnt |
| mittel | Termin um 02:30 in der Nacht der Zeitumstellung (die Uhrzeit gibt es nicht): HERO speicherte 03:30 und kürzte den Termin | abgelehnt mit Erklärung |
| mittel | Offene Posten: kurz nach Mitternacht "Tage überfällig" um einen Tag zu niedrig, die gestern fällige Rechnung fehlte bei den überfälligen | zählt nach deutschen Tagen |
| mittel | Termin oder Auftrag mit einem Tag ohne Uhrzeit ging als Mitternacht Weltzeit an HERO (01:00 oder 02:00 Uhr) | abgelehnt, Claude fragt nach der Uhrzeit |
| mittel | Aufgabe mit Fälligkeit kurz nach Mitternacht stand im Tagesplan am Vortag | deutscher Tag |
| niedrig | Standardfrist der Mahnung (heute + 7 Tage) in der Woche vor der Zeitumstellung zeitweise einen Tag daneben; freie Zeiten erlaubten 63 statt 62 Tage | behoben |

**Bewusst nicht gemacht:** Hinweis, welche der beiden 02:30 in der Herbstnacht gemeint ist (es
gilt die Winterzeit); Aufgaben als "überfällig" markieren und nach Fälligkeit sortieren (niedrig);
Projektakte zeigt Termine der nächsten 12 Monate, höchstens 20.

**Offen:** siehe Runde 5 (Rechnungsdatum kurz nach Mitternacht).
