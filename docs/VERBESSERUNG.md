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

## Runde 7 (01.12.2026, Version 4.0.7)

**Blickwinkel:** Zahlen (Beträge, Mengen, Prozente, Rundung; jede Summe nachgerechnet) und Filter,
die still ignoriert werden (jeder Filter jedes Lese-Werkzeugs mit passenden und unsinnigen Werten).

**Ergebnis:** Alle normalen Rechnungen stimmten auf den Cent, auch ein Angebot mit 60 Positionen
und gemischten Steuersätzen. Die Fehler lagen bei Eingaben, die offensichtlich Vertipper sind.

| Schwere | Befund | Behoben |
|---|---|---|
| hoch | Mehrwertsteuersatz 200 %, -19 % oder 16 % wurde angenommen, im Angebot und im Leistungsstamm (und stand dann im PDF) | nur 19, 7 oder 0 |
| hoch | Zahlung über 0,004 € wurde als 0-€-Zahlung gebucht; 14,885 € auf offene 14,88 € ergab eine Überzahlung von 1 Cent | es wird zuerst auf Cent gerundet, dann geprüft |
| hoch | Kunden- oder Projektnummer 0 als Filter lieferte alle offenen Posten, alle Zahlungen, alle Dokumente | eine ID von 0 oder darunter wird überall abgelehnt, ebenso limit 0 |
| hoch | Freie Termine: ein deutsches Datum als Beginn wurde still ignoriert (es kamen Termine ab heute) | abgelehnt mit dem erwarteten Format |
| mittel | Negative Menge, Angebot über 0 € oder weniger, Preise mit mehr als zwei Nachkommastellen (die Zeile im PDF ging nicht auf), negativer Artikelpreis, Eingangsbeleg über 0 oder weniger | abgelehnt; ein Abzug bleibt als Position mit negativem Preis möglich |
| mittel | Zeitbuchung: Minuten wurden abgeschnitten (0,33 h = 19 statt 20 Minuten), 0,01 h ergab einen Eintrag mit 0 Minuten | auf die Minute gerundet, unter einer Minute abgelehnt |
| mittel | Rechnung mit Skonto über mehrere Zahlungen blieb "Teilzahlung", obwohl nichts mehr offen war | gilt als bezahlt |
| mittel | "Erledigte Aufträge" zeigte nur Status Erledigt, nicht Abgeschlossen (36 statt 85) | beide |
| mittel | Belegliste mit limit: Summen nur über die gezeigten Belege | Summen über alle gelesenen, die Antwort sagt es |
| mittel | Brutto-Angebot mit Nachlass fälschlich abgelehnt ("Endsumme null €") | wird angelegt, mit Hinweis auf möglichen Cent |
| niedrig | Abschlag über 100,01 %; Checklisten zu einem Auftrag, den es nicht gibt; Dokumente mit Kunde und Projekt, die nicht zusammengehören; Auftragsliste mit Ende vor Anfang | abgelehnt mit Erklärung |

**Bewusst nicht gemacht (niedrig, notiert):** englische Fehlermeldungen der Eingabeprüfung
("must be integer"); Hinweis auf gekürzte Listen bei Kunden und Artikeln; Projektliste mit Suche
UND Kunde (HERO beachtet dann nur die Suche); Suche zeigt nichts zu archivierten Projekten und
sagt es nur in der Beschreibung; Schlussrechnung kann 1 Cent unter dem Angebot liegen, wenn der
Abschlag krumm war (die Antwort nennt die Differenz); Projektnummer klein geschrieben ("wrt-365").

**Im Testkonto geblieben:** die Testleistungen ZAHL-S5 (200 % MwSt.) und ZAHL-S6 (-7 %) lassen
sich nicht löschen; bitte in HERO ausblenden.

## Runde 8 (01.12.2026, Version 4.0.8)

**Blickwinkel:** Haben die vielen neuen Sperren der Nacht etwas Normales verhindert? Eine
Gegenlesung aller Änderungen der Runden 5 bis 7, und eine ganz normale Arbeitswoche im Testkonto
(Maler, Gerüstbau, Service, Büro) mit vernünftigen Eingaben.

**Ergebnis der Arbeitswoche:** kein schwerer Befund. Alle Beträge stimmten auf den Cent (Angebot
mit Nachlass, Kopie, Auftragsbestätigung, Abschlag mit Skonto, Schlussrechnung, Teilzahlungen,
Eingangsbelege, §13b-Rechnung). Urteil des Testers: am Montag einsetzbar.

| Schwere | Befund | Behoben |
|---|---|---|
| hoch (eigener Folgefehler aus Runde 6) | Kalenderabfrage mit Uhrzeit ("ist Max von 9 bis 12 frei?") beachtete nur noch den Tag | die Uhrzeit gilt wieder |
| hoch (eigener Folgefehler aus Runde 7) | Preise feiner als ein Cent wurden abgelehnt (Schraube 0,085 €, Diesel 1,459 €, aus Brutto errechnete Nettopreise) | bis vier Nachkommastellen erlaubt; ganze Cent nur bei Belegen und Zahlungen |
| mittel | Stunden, die auf einen Auftrag gebucht sind, fehlten in Stunden, Zeitliste und Stundenzettel des Projekts | werden mitgezählt und mit dem Auftrag benannt |
| mittel | Angebot nur aus Stammleistungen mit Preis 0 im Stamm wurde abgelehnt; Eingangsbeleg mit ausländischem Steuersatz (20 %) abgelehnt; stornierte Aufträge zählten als erledigt | behoben |
| niedrig | Einheit Liter oder Monat gibt es in HERO nicht, die Meldung nannte keinen Ausweg; "Wo" unbekannt | Meldung nennt den Weg (Stk, Einheit in den Namen); "Wo" wird verstanden |

**Bewusst nicht gemacht (niedrig):** ganztägige Termine (HERO-Feld nicht getestet; die Meldung
fragt nach der Uhrzeit); Brutto-Angebote zeigen krumme Netto-Einzelpreise, damit die Endsumme
stimmt; die Suche zeigt bei Rechnungen "Erstellt" statt Bezahlt/Offen; Auftragsbestätigung setzt
die Projektstufe nicht selbst.

## Runde 9 (01.12.2026, Version 4.0.9) — Bestätigung

**Blickwinkel:** Abnahme. Eine Arbeitswoche bei einem Fenster- und Türenbauer, zehn typische
Fragen in der Nur-Lesen-Rolle, acht schlampige, aber ehrliche Eingaben.

**Ergebnis: kein schwerer Befund.** Alle Beträge, Daten und Stunden stimmten (Angebot netto und
brutto, Kopie mit Nachlass, Auftragsbestätigung, Lieferschein, 40 % Abschlag, Schlussrechnung,
Skonto, Stunden auf Auftrag und Projekt, Stundenzettel). Neun von zehn Lese-Fragen brauchten einen
Aufruf. Sieben von acht schlampigen Eingaben wurden mit klarer Meldung abgelehnt; die achte
("12,50" als Text) wurde richtig als 12,50 gelesen. Urteil: kann an Kollegen gegeben werden.

| Schwere | Befund | Behoben |
|---|---|---|
| mittel | Die Suche zeigte bei Rechnungen "Erstellt" statt Bezahlt / Offen | zeigt jetzt denselben Status wie die anderen Werkzeuge |

**Offen (niedrig):** Ablehnung von Schreibversuchen in der Nur-Lesen-Rolle ist englisch (die
Werkzeuge gibt es dort gar nicht); "bezahlt" im Umsatzbericht enthält Skonto ohne eigenen Ausweis;
kopiertes Angebot hängt geänderte Positionen ans Ende; Auftragsbestätigung setzt die Projektstufe
nicht.

**Damit ist die Regel erfüllt: eine Runde ohne Befund der Schwere hoch. Die Schleife endet hier.**

## Nach dem Praxistest des Inhabers (01.12.2026, Version 4.1.2)

| Befund aus dem Test | Was geändert wurde |
|---|---|
| Derselbe Kunde ließ sich ein zweites Mal anlegen (beim zweiten Mal ohne Vornamen) | Gleiche Firma oder gleicher Nachname an derselben PLZ gilt als derselbe Kunde, auch wenn beim zweiten Mal Angaben fehlen |
| Projektstufe springt bei manchen Dokumenten von selbst, bei anderen nicht | Das entscheidet HERO je Dokumenttyp. Die Antwort sagt jetzt ausdrücklich, wenn HERO die Stufe umgestellt hat oder sie stehen blieb |
| "[wird von HERO eingesetzt] Tagen" im Schlusstext | Im PDF steht der richtige Wert (geprüft: "innerhalb von 14 Tagen"). Nur die Textansicht kennt den Wert nicht; dort steht jetzt "[Wert steht im PDF]" |
| Eigener Langtext zu einer Stammleistung wurde still verworfen | wird abgelehnt mit den drei Wegen (weglassen, freie Position, Notiz am Dokument) |
| Zeiten in der Zukunft ohne Warnung | die Antwort warnt |
| Stundenzettel mit 0 € | optional mit Stundensatz: Beträge je Zeile und Summe (Regiebericht) |
| Testleistungen mit 200 % und -7 % MwSt. im Stamm | auf 19 % gestellt |

Zur Abschlagsrechnung: Sie ist in HERO eine Rechnung mit der Position "ABSCHLAG" (HEROs eigene
Abschlagsfunktion ist über die Schnittstelle nicht erreichbar). Die Schlussrechnung zieht sie ab;
das ist in den Runden 2, 7, 8 und 9 mit nachgerechneten Beträgen geprüft.

## Testbericht des Inhabers, rund 150 Aufrufe (01.12.2026, Version 4.2.0)

| Priorität | Befund | Was geändert wurde |
|---|---|---|
| P0 | Neue Angebotsversion nach fertiger Abrechnung wurde noch einmal voll berechnet (Kunde doppelt belastet) | Ein schon abgerechnetes Angebot bekommt keine neue Version ohne ausdrückliches Ja, und die Rechnung zu einer solchen Version wird abgelehnt; beide Meldungen nennen den Weg (eigenes Angebot über die Mehrleistung, oder alte Rechnung stornieren) |
| P1 | Bestellschein ging an den Kunden, mit Verkaufspreisen | Bestellschein verlangt einen Lieferanten als Empfänger; Stammartikel kommen mit Einkaufspreis |
| P1 | Kunde ohne E-Mail doppelt angelegt | behoben (schon in 4.1.2) |
| P1 | Artikel mit gleicher Nummer doppelt angelegt (HEROs Suche kennt einen neuen Artikel erst nach Sekunden) | der Server merkt sich eben angelegte Nummern selbst; gibt es eine Nummer mehrfach, sagt das Angebot es |
| P1 | Vierstellige PLZ still angenommen | abgelehnt, außer die Adresse ist ausdrücklich im Ausland |
| P1 | Aufmaß: PDF ohne Positionen | die Schnittstelle kann Aufmaßzeilen nicht schreiben; der Typ wird abgelehnt und nennt den Ausweg |
| P2 | Baustellenbericht: Kopffelder und Dauer leer | nicht füllbar über die Schnittstelle; die Antwort sagt es |
| P2 | §13b-Rechnung nahm keine Stammleistungen; kein Leistungsdatum | Stammpositionen werden mit Name, Text und Preis übernommen, zu 0 %; Leistungszeitraum als Angabe (steht als Zeile im Dokument) |
| P2 | Projektstufe springt | neue Angabe "Stufe behalten" bei Rechnung, Abschlag, Auftragsbestätigung und Dokument |
| P2 | 2. Mahnung am selben Tag galt als Dublette | nur dieselbe oder eine niedrigere Stufe am selben Tag ist eine Dublette |
| P2 | Kein Weg von "Zeit und Material anerkannt" zur Rechnung | Rechnung aus Angebot nimmt jetzt auch Auftragsbestätigung und anerkannte Regie-Dokumente |
| P3 | Verschieben verlangte Beginn und Ende; Zahl der Zahlungen passte nicht zur Liste | Beginn allein genügt, die Dauer bleibt; die Antwort nennt beide Zahlen |

**Bewusst nicht geändert:** Termine bei Überschneidung werden weiter angelegt und gemeldet (im
Handwerk oft gewollt); Texte aus HERO werden nicht eigens markiert (die Anweisung an Claude, solche
Texte nie als Auftrag zu lesen, hat im Test gehalten); "Kundennummer" und "BV" im PDF, die Überschrift
"Abschlussrechnung" und die fehlende Frist im Mahntext sind HERO-Vorlagen.

## Abarbeitungsliste aus 5 Testläufen (01.12.2026, Version 4.3.0)

Jeder Punkt wurde umgesetzt und mit dem neuen Abnahme-Skript (`npm run abnahme`, 34 Fälle, legt
eigene Daten "TEST-AUTO-…" an und räumt sie weg) im Testbetrieb geprüft.

| Punkt | Stand | Was gilt jetzt |
|---|---|---|
| A1 | erledigt | Ein abgerechnetes Angebot bekommt keine neue Version ohne ausdrückliches Ja; die Rechnung auf eine solche Version wird abgelehnt. Offene Abschläge einer Vorversion werden abgezogen |
| A2 | erledigt | Rechnung nur aus einem angenommenen Angebot; sonst Ablehnung mit dem Weg (Auftragsbestätigung oder Status setzen), oder ausdrückliche Bestätigung |
| A3 | erledigt | Beschreibungen empfehlen den Nachtrag als eigenes Angebot |
| B1 | erledigt | Mahnung über create_document gesperrt (Verweis auf create_reminder). Meldet HERO beim Anlegen eines Dokuments einen Fehler, wird nachgelesen, ob es doch entstanden ist |
| B2 | erledigt | Bestellschein nur an einen Lieferanten, Stammartikel mit Einkaufspreis |
| B3 | gesperrt | Aufmaßzeilen kann die Schnittstelle nicht schreiben; der Typ wird abgelehnt |
| B4 | erledigt | PLZ ohne fünf Ziffern abgelehnt bei Kunde, Projekt und Anfrage (anlegen und ändern), außer mit Auslands-Angabe |
| B5 | erledigt | Upload nur für Dokumente, Bilder und Pläne; Programme und Dateien, deren Inhalt nicht zur Endung passt, werden abgelehnt |
| B6 | erledigt | höhere Mahnstufe am selben Tag erlaubt, gleiche Stufe ist Dublette |
| C1 | (a) erledigt, (b) teilweise | Stammpositionen zu 0 %; Leistungszeitraum als Zeile im Dokument. Das Kopffeld "Leistungsdatum" füllt nur HERO |
| C2 | nicht möglich | Kopffelder und Dauer des Baustellenberichts kennt die Schnittstelle nicht; die Antwort sagt es |
| C3 | erledigt | Brief nur mit Text, ohne Preistabelle |
| C4, C5, C6 | erledigt | Stufe behalten; Rechnung aus Auftragsbestätigung oder anerkanntem Regie-Dokument; Stundenzettel mit Stundensatz |
| C7 | erledigt | Telefonnummer in jeder Schreibweise |
| C8 | erledigt | "&" und "<" kommen in Antworten so zurück, wie sie getippt wurden |
| C9, C10 | erledigt | Termin, der sich mit derselben Person überschneidet, und Termin in der Vergangenheit nur mit Bestätigung; Feiertag und Wochenende bleiben Hinweis |
| D1–D4, D6–D13, D15, D18 | erledigt | siehe Liste; D16 als Hinweis an der Projektakte |
| D5 | unverändert | Überschneidungen auf archivierten Projekten zählen weiter (die Zeit ist gebucht), sind aber gekennzeichnet |
| D14 | erledigt (4.3.1) | Beschreibung von Datei hochladen und Anfrage nennt Dateitypen und, je nach Anmeldung, die erlaubten Link-Adressen |
| D17 | geklärt | die genannten Lieferanten sind gelöschte Kontakte aus früheren Tests |

## Textbausteine (09.12.2026, Version 4.4.0)

| Wunsch | Stand |
|---|---|
| Bausteine lesen | neues Werkzeug list_text_templates (Suche nach Titel/Text, Filter Text/Zwischentitel, zeigt die Platzhalter) |
| Einleitung / Abschluss per Baustein, weitere Bausteine vor oder nach den Positionen | intro_text_id, outro_text_id, extra_text_ids, extra_texts_position bei create_offer, create_document, create_invoice_from_offer, create_order_confirmation; dazu intro_text / outro_text für einen einmaligen eigenen Text |
| Platzhalter | HERO füllt sie im PDF aus, auch in selbst eingefügten Texten (geprüft: Anrede, Zahlungsziel, Dokumentnummer, Datum, Projektnummer) |
| Bausteine anlegen oder ändern | nicht machbar: HEROs Schnittstelle hat dafür keinen Befehl (alle 87 Schreibbefehle geprüft). Bausteine in HERO selbst anlegen; bis dahin den Text als outro_text mitgeben |

Wie es funktioniert: HERO setzt seine Standardtexte beim Anlegen fest ein und lässt sie danach nicht
mehr austauschen. Werden eigene Texte gewünscht, wird das Dokument ohne Standardtexte angelegt; die
Betreffzeile ("Angebot Nr. …", "Rechnung-Nr. …") und der nicht ersetzte Teil (z. B. die Einleitung)
werden so eingesetzt, wie HERO sie bei diesem Dokumenttyp zuletzt verwendet hat. Fälligkeit und
Zahlungsbedingungen einer Rechnung bleiben erhalten (geprüft). HERO stellt nur einen Textblock vor die
Tabelle; alles davor wird daher zu einem Block zusammengefasst.

Hinweis: {{Partner.full_name}} ist der Inhaber des HERO-Zugangs, ebenso der "Ansprechpartner" im
Kopf des PDF. Für eine andere Unterschrift den Namen direkt in den Text schreiben.
