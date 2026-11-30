# HERO in Claude: Anleitung für den Büroalltag

Claude kann in HERO nachschlagen und für dich arbeiten. Du schreibst, was du brauchst, so wie
du es einer Kollegin sagen würdest.

## Einrichten (einmalig)

1. In Claude: **Einstellungen → Connectors → HERO → Verbinden**.
2. Deinen **Zugangscode** eingeben (bekommst du von der Verwaltung), oder deinen eigenen
   HERO-API-Schlüssel.

Was du darfst, hängt an deinem Code: nur lesen, auch anlegen und ändern, oder (Admin) auch
löschen und stornieren. „Was darf ich in HERO?“ beantwortet Claude dir.

## Was du sagen kannst

| Du sagst | Claude macht |
|---|---|
| „Was ist heute los?“ | offene Posten, Termine der nächsten 7 Tage, offene Aufträge |
| „Such mir alles zu Müller.“ | Kunden, Projekte, Dokumente und Aufträge mit dem Namen |
| „Frau Lindner, Gartenweg 5, 22359 Hamburg hat angerufen, Haustür klemmt. Leg sie an, mit Projekt, und notier den Anruf.“ | Kundin, Projekt, Logbucheintrag |
| „Neue Anfrage: Frau Klee, Adresse …, will die Fassade gestrichen haben. Fotos: (Links)“ | Kundin, Projekt, Anfragetext und Fotos in einem Schritt |
| „Schreib ein Angebot für Projekt Fenster Seeblick: 180 m² MAL-005, 3 Fenster einbauen à 420 €, Anfahrt pauschal 45 €.“ | Angebot mit PDF; Leistungen mit Nummer kommen mit Preis und Text aus dem Stamm |
| „Der Kunde will statt der Haustür zwei Fenster, und 5 % Rabatt.“ | neue Version des Angebots, das alte wird als abgelehnt markiert |
| „Kunde hat zugesagt, schreib die Auftragsbestätigung.“ | Auftragsbestätigung aus dem Angebot, Angebot als angenommen markiert |
| „Angebot ist raus.“ / „Kunde hat zugesagt.“ / „Kunde hat abgesagt, zu teuer.“ | Status am Angebot, Stufe am Projekt |
| „Welche Angebote sind seit zwei Wochen offen?“ | Liste zum Nachfassen, älteste zuerst |
| „Stell 30 % Abschlag in Rechnung.“ … später: „Jetzt die Schlussrechnung.“ | Abschlagsrechnung; die Schlussrechnung zieht sie ab |
| „Mahne die Rechnung RE-123 an.“ | Mahnung mit eurer Mahnvorlage als PDF |
| „Das Angebot wurde angenommen, mach die Rechnung.“ | Rechnung mit denselben Positionen |
| „Die Kita hat alles überwiesen.“ | Zahlung über den offenen Betrag |
| „Wer schuldet uns noch Geld?“ | offene Posten, am längsten überfällige zuerst |
| „Termin morgen 9 bis 11 Uhr beim Projekt Wintergarten, Vor-Ort-Termin, für Max.“ | Termin im Kalender |
| „Buch Max heute 3,5 Stunden ab 8 Uhr auf Wintergarten.“ | Zeitbuchung |
| „Aufgabe für Anna: Material bestellen bis Freitag, Projekt Wintergarten.“ | Aufgabe mit Fälligkeit |
| „Rechnung HM-4711 von Holz Müller, 238 € brutto, ist gekommen.“ | Eingangsbeleg als Entwurf |
| „Frau Lindner hat eine neue Handynummer / ist umgezogen.“ | Kontakt geändert |
| „Verschieb den Termin am Freitag auf Montag 10 Uhr.“ / „Sag ihn ab.“ | Termin verschoben oder abgesagt |
| „Material ist bestellt, Aufgabe erledigt.“ | Aufgabe abgehakt |
| „Häng diese PDF ans Projekt.“ | Datei oder Dokument am Projekt |
| „Storniere die Rechnung RE-123.“ (Admin) | Stornorechnung mit Bezug |

## Gut zu wissen

- **Netto oder brutto:** Claude rechnet Angebotspreise netto, wenn du nichts sagst. Sag „brutto“
  dazu, wenn du Endpreise meinst.
- **Nichts wird verschickt.** Angebote und Rechnungen werden in HERO erzeugt. Verschicken
  machst du wie gewohnt in HERO, oder du lässt dir den PDF-Link geben.
- **Claude fragt nach**, bevor etwas gelöscht, storniert oder freigegeben wird. Lies die Rückfrage.
- **Rechnungen kann man nicht löschen,** nur stornieren. Projekte werden beim Löschen
  archiviert und lassen sich zurückholen.
- **Belege** legt Claude als Entwurf an. Die Freigabe braucht ein Buchungskonto und macht
  die Buchhaltung.
- **Nichts doppelt:** Sagst du etwas zweimal (oder Claude hakt), entsteht keine zweite Rechnung,
  Zahlung oder Zeitbuchung. Claude meldet, was es schon gibt, und fragt nach.
- **Rechnungen sind endgültig:** Eine Rechnung bekommt sofort ihre Nummer. Claude nennt vorher
  Kunde und Summe; lies das, bevor du Ja sagst. Ein Fehler lässt sich nur stornieren (Admin).
- **Kontrolle:** Claude nennt nach jeder Änderung die Nummer (Angebot, Rechnung, Projekt). Wirf
  bei Geld-Dokumenten einen Blick ins PDF, bevor es zum Kunden geht.
- **Wenn etwas hakt:** „Prüf die Verbindung zu HERO.“ Meldet Claude, dass unklar ist, ob eine
  Änderung ankam, erst in HERO nachsehen, bevor du es wiederholen lässt.

## Für die Verwaltung (einmal einrichten)

- **Leistungen im Stamm pflegen** (mit Nummer): Dann baut Claude Angebote aus dem Stamm statt frei
  zu tippen. Neue Leistungen kann Claude anlegen („Leg die Leistung MAL-006 an: Decke streichen,
  m², 11,50 €"); die Kalkulation dahinter (Zeit, Material) pflegt ihr in HERO.
- **Mahnstufen in HERO einrichten** (Einstellungen): Ohne sie bleibt in HEROs Mahntext das
  Fristdatum leer. Claude schreibt die Frist zusätzlich in einen eigenen Satz.

## Was (noch) nicht geht

- E-Mails aus HERO verschicken: Claude gibt dir den PDF-Link, verschicken machst du selbst.
- „Meine Termine“: Claude weiß nicht, welcher Mitarbeiter du in HERO bist. Sag deinen Namen dazu.
- Leistungen aus dem Stamm löschen, Serviceobjekte anlegen, Kalender importieren (kann HEROs
  Schnittstelle nicht).
