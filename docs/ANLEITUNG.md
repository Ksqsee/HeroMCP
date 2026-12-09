# HERO in Claude: Anleitung für den Büroalltag

Claude kann in HERO nachschlagen und für dich arbeiten. Du schreibst, was du brauchst, so wie
du es einer Kollegin sagen würdest. Diese Anleitung zeigt je Bereich, was geht.

## Einrichten (einmalig)

1. In Claude: **Einstellungen → Connectors → HERO → Verbinden**.
2. Deinen **Zugangscode** eingeben (bekommst du von der Verwaltung).

Was du darfst, hängt an deinem Code:

| Rolle | Darf |
|---|---|
| Lesen | alles nachschlagen, nichts ändern |
| Schreiben | zusätzlich anlegen und ändern, Termine absagen, Aufgaben entfernen |
| Admin | zusätzlich löschen, Rechnungen stornieren, Belege freigeben, Protokoll lesen |

„Was darf ich in HERO?“ beantwortet Claude dir. Ist dein Code einem Mitarbeiter zugeordnet,
versteht Claude „ich“ und „meine Termine“.

## Kontakte

| Du sagst | Claude macht |
|---|---|
| „Such mir alles zu Müller.“ | Kunden, Projekte, Aufträge mit dem Namen und die neuesten Dokumente dazu |
| „Zeig mir die Akte von Frau Lindner.“ | Stammdaten, Adressen, Notiz, Projekte, offene Rechnungen, Dateien |
| „Leg Frau Lindner an: Gartenweg 5, 22359 Hamburg, 0171 …“ | Kundin; gibt es sie schon, wird nichts doppelt angelegt |
| „Leg den Lieferanten Holz Müller GmbH an.“ | Lieferant |
| „Frau Lindner ist umgezogen / hat eine neue Nummer / ist nur nachmittags erreichbar.“ | Kontakt geändert; Baustellen-Adressen der Projekte bleiben, außer du sagst es |
| „Häng diese Datei an den Kontakt.“ (Datei im Chat hochladen) | Datei in der Kontaktakte |
| „Lösch den Kontakt.“ (Admin) | nur ohne offene Rechnungen; aktive Projekte werden auf Wunsch mit archiviert |

## Projekte

| Du sagst | Claude macht |
|---|---|
| „Neue Anfrage: Frau Klee, Adresse …, will die Fassade gestrichen haben. Fotos anbei.“ | Kundin, Projekt, Anfragetext im Logbuch, Fotos, in einem Schritt (Fotos im Chat hochladen; Links aus dem Internet lädt nur der Admin) |
| „Wie ist der Stand beim Projekt Wintergarten?“ | Stufe, Dokumente, offene Rechnungen, Aufgaben, Termine, Stunden, Logbuch |
| „Setz das Projekt auf ‚In Umsetzung‘.“ | Stufe in eurer Pipeline |
| „Leg das Projekt Fassadengerüst an, Baustelle Elbchaussee 100, 22763 Hamburg.“ | Projekt mit eigener Baustellen-Adresse; Aufträge dazu fahren dorthin |
| „Die Baustelle ist die Elbchaussee 100, nicht die Büroadresse.“ | Baustellen-Adresse nur dieses Projekts geändert |
| „Benenn das Projekt um / Zuständig ist Max / Notiz: Schlüssel beim Nachbarn.“ | Projekt geändert |
| „Notier im Projekt: Kunde wünscht Dreifachverglasung.“ | Logbucheintrag (HERO zeigt als Verfasser den Inhaber des HERO-Zugangs; deine Anmeldung steht dabei) |
| „Das Projekt kann weg.“ (Admin) | archiviert, lässt sich zurückholen; nicht bei offenen Rechnungen |

## Dokumente

| Du sagst | Claude macht |
|---|---|
| „Angebot: 180 m² MAL-005, 3 Fenster einbauen à 420 €, Anfahrt pauschal 45 €.“ | Angebot; Leistungen mit Nummer kommen mit Preis und Text aus dem Stamm |
| „Das sind Endpreise inklusive Mehrwertsteuer.“ | Brutto-Angebot, auf den Cent (nur mit frei genannten Positionen; Stammleistungen haben ihren Nettopreis). Selten lässt sich eine Endsumme nicht auf den Cent treffen: dann wird nichts angelegt und Claude fragt nach |
| „Der Kunde will statt der Haustür zwei Fenster, und 5 % Rabatt.“ | neue Version des Angebots, das alte wird als abgelehnt markiert |
| „Angebot ist raus.“ / „Kunde hat abgesagt.“ | Status am Angebot |
| „Kunde hat zugesagt, schreib die Auftragsbestätigung.“ | Auftragsbestätigung, Angebot angenommen |
| „Lieferschein aus dem Angebot, nur die Fenster.“ | Lieferschein mit allen oder ausgewählten Positionen |
| „Stell 30 % Abschlag in Rechnung.“ … „Jetzt die Schlussrechnung.“ | Abschlagsrechnung; die Schlussrechnung zieht sie ab |
| „Mach die Rechnung aus dem Angebot.“ | Rechnung mit Positionen und Rabatt des Angebots |
| „Rechnung §13b an den Generalunternehmer.“ | Rechnung ohne Mehrwertsteuer, mit eurem §13b-Dokumenttyp |
| „Gib mir den PDF-Link.“ | Link zum PDF, ohne Login zu öffnen, zeitlich begrenzt |
| „Häng diese PDF ans Projekt.“ | Datei oder Dokument am Projekt |
| „Welche Angebote sind seit zwei Wochen offen?“ | Liste zum Nachfassen, älteste zuerst |
| „Lösch das Angebot.“ (Admin) | gelöscht; Rechnungen lassen sich nur stornieren |
| „Bestell beim Lieferanten Holz Müller 20 Stück TD-100 fürs Projekt.“ | Bestellschein an den Lieferanten, mit Einkaufspreisen aus dem Stamm |
| „Mach die Abschlagsrechnung, aber lass die Projektstufe, wie sie ist.“ | Rechnung; HERO stellt die Stufe sonst von selbst um |
| „Welche Textbausteine haben wir für Angebote?“ | Liste der Bausteine mit Nummer und Text |
| „Angebot wie gehabt, aber mit unserem Brink-Abschluss und Unterschrift Lukas Ehling.“ | Angebot mit eigenem Schlusstext statt des Standards; Anrede und Einleitung bleiben |
| „Häng den VOB-Hinweis vor die Positionen.“ | Baustein „Hinweistext – VOB“ im Dokument |

Anrede, Einleitung und Schlusstext (Zahlungsbedingungen) kommen aus euren Vorlagen in HERO.

## Aufträge

| Du sagst | Claude macht |
|---|---|
| „Leg einen Wartungsauftrag an: Therme bei Frau Lindner, Mittwoch 8 bis 10 Uhr, für Max.“ | Auftrag mit Mitarbeiter |
| „Welche Aufträge hat Max diese Woche?“ / „Welche Aufträge sind noch nicht erledigt?“ | Aufträge mit Kunde, Ort, Zeit, Status |
| „Verschieb den Auftrag auf Freitag.“ / „Der Auftrag ist erledigt.“ | Auftrag geändert |
| „Der Auftrag fällt aus.“ | Auftrag als storniert markiert, die Zeit im Plan ist wieder frei (löschen lassen sich Aufträge in HERO nicht) |
| „Zeig mir den Auftrag.“ | Details mit Checklisten, Dateien, Stunden |
| „Häng das Protokoll an den Auftrag.“ | Datei am Auftrag |

Aufträge lassen sich über HEROs Schnittstelle nicht löschen, nur ändern oder abschließen.

## Artikelstamm

| Du sagst | Claude macht |
|---|---|
| „Was kostet der Türdrücker Edelstahl?“ / „Haben wir eine Leistung für Decken?“ | Artikel und Leistungen mit Preis |
| „Leg die Leistung MAL-006 an: Decke streichen, m², 11,50 €.“ | Leistung; die Nummer wird auf Dubletten geprüft |
| „Leg den Artikel TD-100 an, Einkauf 19,50, Verkauf 34,90.“ | Artikel |
| „Wände streichen kostet ab sofort 50 Cent mehr.“ | Preis geändert; bestehende Dokumente bleiben |
| „Lösch den Artikel.“ (Admin) | gelöscht; Leistungen lassen sich nur in HERO löschen |

## Planung

| Du sagst | Claude macht |
|---|---|
| „Was ist diese Woche los?“ / „Was steht bei mir an?“ | Einsatzplan je Tag: Termine, Aufträge, Abwesenheiten, Feiertage, fällige Aufgaben |
| „Wann hat Max diese Woche zwei Stunden Zeit?“ | freie Zeitfenster (Mo–Fr 7 bis 16 Uhr, änderbar) |
| „Termin morgen 9 bis 11 beim Wintergarten, Vor-Ort-Termin, für Max, mit dem Transporter.“ | Termin; überschneidet er sich mit etwas, wird er trotzdem angelegt und Claude sagt es dir dazu. Fahrzeuge und Geräte müssen in HERO als Ressource angelegt sein |
| „Verschieb den Termin auf Montag 10 Uhr.“ / „Sag ihn ab.“ | Termin geändert oder abgesagt (ein abgesagter Termin ist aus dem Kalender weg) |
| „Aufgabe für Anna am Projekt Wintergarten: Material bestellen bis Freitag.“ / „Ist erledigt.“ | Aufgabe am Projekt angelegt oder abgehakt |
| „Buch Max heute 3,5 Stunden ab 8 Uhr auf Wintergarten.“ | Zeitbuchung; überlappende Zeiten werden abgelehnt |
| „Wie viele Stunden im November, auf welche Projekte?“ | Summen je Projekt und Mitarbeiter |
| „Mach den Stundenzettel fürs Projekt.“ | PDF mit den gebuchten Zeiten. Nennst du einen Stundensatz („mit 62 € die Stunde“), stehen Beträge dabei (Regiebericht, keine Rechnung) |

Warum jemand abwesend ist (Urlaub, krank), sieht nur ein Admin.

## Buchhaltung

| Du sagst | Claude macht |
|---|---|
| „Wer schuldet uns noch Geld?“ | offene Posten, älteste zuerst; wurde schon gemahnt, steht es dabei |
| „Die Kita hat alles überwiesen.“ / „1.000 € sind eingegangen.“ | Zahlung; Überzahlung und Doppelbuchung werden abgelehnt |
| „Sie haben 2 % Skonto abgezogen.“ | Zahlung mit Skonto (höchstens 10 % je Rechnung), Rechnung gilt als bezahlt |
| „Mahne die Rechnung RE-123 an.“ | Mahnung mit eurer Vorlage, Frist, PDF |
| „Was ist diese Woche reingekommen?“ | Zahlungseingänge mit Summe |
| „Umsatz dieses Jahr je Monat?“ / „Mit wem machen wir den meisten Umsatz?“ | Auswertung der Rechnungen |
| „Rechnung HM-4711 von Holz Müller, 238 € brutto, ist gekommen.“ | Eingangsbeleg als Entwurf |
| „Was müssen wir noch bezahlen?“ | offene Eingangsbelege mit Summe |
| „Gib den Beleg frei, Konto Wareneingang.“ (Admin) | Beleg freigegeben |
| „Storniere die Rechnung RE-123.“ (Admin) | Stornorechnung mit Bezug |
| „Wer hat heute was geändert?“ (Admin) | Protokoll: wer über Claude was angelegt oder geändert hat |

Die Umsatzzahlen sind eine Auswertung der Rechnungen in HERO, keine Buchführung.

## Gut zu wissen

- **Netto oder brutto:** Claude rechnet netto, wenn du nichts sagst; bei Privatkunden fragt es
  nach. Sag „brutto“ oder „Endpreis“ dazu, wenn du das meinst.
- **Nichts wird verschickt.** Dokumente entstehen in HERO. Verschicken machst du selbst, oder
  du lässt dir den PDF-Link geben.
- **Nichts doppelt:** Sagst du etwas zweimal, entsteht keine zweite Rechnung, Zahlung oder
  Zeitbuchung. Claude meldet, was es schon gibt, und fragt nach.
- **Rechnungen sind endgültig:** Eine Rechnung bekommt sofort ihre Nummer. Claude nennt vorher
  Kunde und Summe; lies das, bevor du Ja sagst. Ein Fehler lässt sich nur stornieren (Admin).
- **Claude fragt nach**, bevor etwas gelöscht, storniert oder freigegeben wird.
- **Kontrolle:** Claude nennt nach jeder Änderung die Nummer. Wirf bei Geld-Dokumenten einen
  Blick ins PDF, bevor es zum Kunden geht.
- **Wenn etwas hakt:** „Prüf die Verbindung zu HERO.“ Meldet Claude, dass unklar ist, ob eine
  Änderung ankam, erst in HERO nachsehen, bevor du es wiederholen lässt.

## Für die Verwaltung (einmal einrichten)

- **Zugangscodes** je Person anlegen, mit Rolle und dem Namen des Mitarbeiters in HERO.
- **Leistungen im Stamm pflegen** (mit Nummer): Dann baut Claude Angebote aus dem Stamm. Die
  Kalkulation dahinter (Zeit, Material) pflegt ihr in HERO.
- **Textvorlagen in HERO pflegen** (Einleitung, Schlusstext je Dokumenttyp): Claude übernimmt sie.
- **Mahnstufen in HERO einrichten:** Ohne sie bleibt in HEROs Mahntext das Fristdatum leer.
  Claude schreibt die Frist zusätzlich in einen eigenen Satz.
- **Ressourcen in HERO anlegen** (Fahrzeuge, Gerüstsätze, Maschinen), wenn sie an Terminen
  hängen sollen.

## Was nicht geht

- E-Mails aus HERO verschicken: Claude gibt dir den PDF-Link, verschicken machst du selbst.
- Aufträge und Leistungen löschen, Serviceobjekte anlegen, Lager führen (dafür gibt es
  hier kein Werkzeug; bitte in HERO).
- Einheiten außerhalb von HEROs Liste (z. B. Liter, Tonne, Monat): Claude nennt die erlaubten.
- Eingangsbelege als bezahlt markieren und Urlaub beantragen: bitte in HERO.
