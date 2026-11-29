# Plan: Design-System für eine frische Idee

Branch `fresh-design-onboarding`, abgezweigt von `logo-gen` (Sprach-Agent, Logo-Ablauf, MCP-Server).

Stand: Phasen 1 bis 3 sind gebaut und lokal mit einem MCP-SDK-Client durchgelaufen, Phase 4 ist im Code vorbereitet (Node-Adapter, `/mcp/<Schlüssel>`), aber nicht deployt. Phase 5 ist offen. In einem echten MCP-Client ist noch nichts gelaufen. Was gebaut ist, was geprüft wurde und was fehlt, steht in `CLAUDE.md` unter "Brand builder".

Abweichungen vom Plan beim Bauen:

- Die Tool-Antworten enthalten kein Vorschaubild, nur Text und den Link zur Vorschau-Seite.
- `choose` nimmt keine Änderung entgegen; für eine Variante werden drei neue Optionen vorgeschlagen.
- Neu: `keep` bestätigt eine Entscheidung, die nach einer früheren Änderung zum erneuten Ansehen markiert ist.
- Die Schriften stecken im shadcn-Theme als eigene Font-Einträge der Registry, nicht als Google-Fonts-Import.
- Die eigenständige HTML-Fassung ist mit 90 bis 180 KB zu groß, um sie in Claude als Artefakt auszugeben. Phase 5 braucht dafür eine deutlich kleinere Fassung.

## Ziel

Jemand hat eine frische Idee und noch keine Marke. Über MCP führt Claude die Person in festen Schritten von der Strategie bis zum Logo, zeigt an jeder Stelle Optionen, und am Ende steht eine Design-Webseite, aus der sich alles exportieren lässt. Das visuelle System ist bewusst auf shadcn/ui festgelegt.

Für bestehende Marken gibt es das Brand-Onboarding auf `claude/funny-gauss-2ukhyn`, das eine Website vermisst. Beide Wege enden im selben Format (`brand.json`).

## Entscheidungen aus dem Gespräch

| Frage | Entscheidung |
|---|---|
| Umfang | Wie das Brand-Onboarding: Logo, Farben, Typografie, Formen, Bewegung, Komponenten, Tonalität, Bildsprache |
| Zugang | Erst nur über MCP, nicht im Sprach-Agenten |
| Format | `brand.json` wie im Brand-Onboarding, erweitert um die Strategie |
| Wer denkt | Das aufrufende Claude, geführt von einem Master-Prompt und Skills, die unser MCP-Server ausliefert |
| Strategie | Volle Strategie; vorhandenes Material wird angenommen: Texte und Notizen, Bilder, PDFs und Decks |
| Reihenfolge | Werte, dann Schriften, Farben, Rundung, Flächenstil, Bewegung, Tonalität, Bildsprache, dann Logo |
| Optionen | An jeder Stelle, Schritt für Schritt einzeln, je drei |
| Schriften | Aus einem festen Set von 13 Systemen (unten) |
| Farben | Claude trifft wenige Entscheidungen, der Server rechnet das shadcn-Farbset; die drei Optionen unterscheiden sich im Abstand zur Kategorie |
| Logo | Bestehender Ablauf (F13 zeichnet, Claude prüft, eine Idee stilisiert), neu mit den Farben der Palette |
| Darstellung | Claude Code: lokaler Webserver. Claude: Artefakt. Claude Design: dort. Entschiedenes wird danach gelöscht |
| Webseite | Svelte mit shadcn-svelte, alles exportierbar |
| Hosting | Railway (fester Node-Server mit Platte), Zugang über geheimen Schlüssel in der Adresse |
| Zustand | Ein gemeinsamer Stand |
| Bauen | Erst lokal in Claude Code komplett, dann Railway, dann die anderen Oberflächen |

## Von mir entschieden (bitte widersprechen, wenn falsch)

- **Speicher:** Dateien, lokal und auf Railway mit demselben Code; dort liegen sie auf der angehängten Platte. Keine Datenbank.
- **Server ruft Claude nur noch fürs Logo.** Alle anderen Schritte denkt der Client; der Server prüft, rechnet, speichert, rendert.
- **Material liest der Client.** Claude Code liest Dateien selbst, in Claude sind es Uploads. Unser Server bekommt den Inhalt als Text, keine Datei-Uploads.
- **Hell und dunkel** werden beide erzeugt, wie in shadcn üblich.
- **Die 13 Schrift-Definitionen liegen in unserem Repo**, nicht nur als Verweis auf fonttrio.xyz, damit wir nicht von einer fremden Seite abhängen.
- **Neue Tools sind als „nur MCP" markiert.** Die Tool-Liste des Sprach-Agenten bleibt byte-gleich; sonst verfehlt sein Prompt-Cache.
- **Jedes Tool-Ergebnis nennt den nächsten Schritt.** Damit funktioniert der Ablauf auch in Clients, die MCP-Skills noch nicht laden (siehe Risiken).

## Ablauf für die Person

Jeder Schritt läuft gleich: Claude schlägt drei Optionen vor, der Server prüft und rendert sie, die Person wählt oder ändert, der Server hält die Entscheidung fest und löscht die anderen Optionen samt Vorschau.

1. **Start.** Master-Prompt aufrufen. Claude fragt nach der Idee und nach vorhandenem Material und liest es.
2. **Strategie.** Zweck, Mission, Vision, Zielgruppe, Positionierung mit den nächsten Wettbewerbern und deren Farben, Persönlichkeit. Was das Material schon beantwortet, wird vorgefüllt; nur Lücken werden erfragt.
3. **Werte.** Tabelle wie im Beispielbild: Wert, was er bedeutet, Stichwörter. Claude schlägt mehr Kandidaten vor, als gebraucht werden; die Person wählt fünf bis sechs. Erste Freigabe.
4. **Schriften.** Drei Systeme aus dem Set, ausgewählt über die Stichwörter der Werte.
5. **Farben.** Drei Paletten: nah an der Kategorie, deutlich abgesetzt, dazwischen.
6. **Rundung.** Drei Stufen aus dem shadcn-Raster (eckig bis sehr rund).
7. **Flächenstil.** Flach mit Linien, weich mit Schatten, kräftig.
8. **Bewegung.** Ruhig, zügig, ausdrucksvoll (Dauer und Kurve).
9. **Tonalität.** Drei Stimmen, jeweils mit Beispielzeilen für Überschrift, Fließtext und Button.
10. **Bildsprache.** Drei Stile als Beschreibung mit Stichwörtern.
11. **Logo.** Drei Ideen, eine stilisiert, in den Farben der Palette; danach wie heute Animation.
12. **Webseite.** Die fertige Marke als Seite mit Exporten.

Ein früherer Schritt lässt sich wieder öffnen. Die späteren Schritte bleiben stehen, werden aber als „neu ansehen" markiert.

## Das Schrift-Set

Überschrift / Text / Mono. Quelle: Fonttrio (MIT), alle Schriften von Google Fonts.

| Charakter | System | Stichwörter |
|---|---|---|
| Modern | Geist / Geist / Geist Mono | modern, minimal |
| Modern | Plus Jakarta Sans / Inter / JetBrains Mono | friendly, professional |
| Modern | Sora / Public Sans / Fira Code | modern, confident |
| Modern | Inter Tight / Open Sans / IBM Plex Mono | neutral, systematic |
| Premium | Instrument Serif / Instrument Sans / IBM Plex Mono | zeitgemäß, design-nah |
| Premium | Playfair Display / DM Sans / JetBrains Mono | sophisticated, editorial |
| Premium | Fraunces / Space Grotesk / JetBrains Mono | editorial, approachable |
| Premium | Cormorant Garamond / Raleway / Roboto Mono | elegant, dramatic |
| Freundlich | Nunito / Nunito Sans / Fira Code | friendly, approachable |
| Freundlich | Figtree / Overpass / Inconsolata | calm, clear |
| Freundlich | Quicksand / Cabin / Inconsolata | playful, approachable |
| Markant | Bricolage Grotesque / Figtree / Fira Code | creative, distinctive |
| Markant | Anton / Work Sans / Roboto Mono | bold, impactful |

## Wie eine Farboption entsteht

Methode aus der Recherche: Werte auf Farbton, Sättigung und Helligkeit abbilden statt auf „Blau heißt Vertrauen"; die Kategorie ansehen und bewusst einreihen oder absetzen; eine Ankerfarbe; der Rest über eine Harmonie; Grautöne mit dem Farbton des Ankers getönt; Kontraste prüfen.

Claude liefert pro Option:

- Ankerfarbe
- Harmonie für Akzent und Zweitfarbe (einfarbig, benachbart, komplementär, triadisch)
- Grau-Temperatur (warm, neutral, kühl)
- Begründung aus den Werten und der Lage zur Kategorie

Der Server rechnet daraus im OKLCH-Farbraum alle shadcn-Rollen für hell und dunkel (`background`, `foreground`, `primary`, `secondary`, `muted`, `accent`, `destructive`, `border`, `ring`, Diagrammfarben) und prüft die Textkontraste nach WCAG AA. Fällt eine Option durch, verschiebt der Server die Helligkeit und sagt, was er geändert hat.

## Architektur

```
Claude (Code / claude.ai / Design)
  |-- Master-Prompt + Skills (vom MCP-Server ausgeliefert): Methode je Schritt, Darstellung je Oberfläche
  '-- MCP-Tools --> prüfen, rechnen, speichern, rendern
                      |-- Speicher: Dateien (lokal, auf Railway auf der Platte)
                      |-- Farb-Rechnung (OKLCH, Kontrast)
                      |-- Logo-Ablauf wie heute (F13 + Claude-Prüfung)
                      '-- Webseite /brand (Svelte, shadcn-svelte): Vorschau der Optionen, fertige Marke, Exporte
```

**Tools** (alle nur MCP, in `src/lib/server/tools.ts`):

- `start_brand`: Idee und Material-Zusammenfassung; legt die Marke an (ersetzt die bestehende nur mit ausdrücklicher Bestätigung)
- `set_strategy`: Abschnitte der Strategie, auch einzeln
- `propose_values`, `propose_fonts`, `propose_colors`, `propose_roundness`, `propose_surface`, `propose_motion`, `propose_voice`, `propose_imagery`: je drei Optionen; Ergebnis ist Text, Link zur Vorschau, Vorschaubild und das HTML für Artefakte
- `choose`: Schritt, gewählte Option, optionale Änderung; löscht die anderen
- `get_presets`: das Schrift-Set, die Rundungs-, Flächen- und Bewegungsstufen
- `get_brand`: Stand und nächster Schritt
- `export_brand`: Adressen der Exporte
- die fünf bestehenden Logo-Tools, unverändert im Schema; die Palette holt sich der Server selbst aus dem Stand

**Skills und Master-Prompt** (`skills/` im Repo, über die Skills-Erweiterung des MCP-SDK):

- Master-Prompt als MCP-Prompt: Einstieg, Reihenfolge, „immer Optionen", „Entschiedenes aufräumen"
- ein Skill je Abschnitt: Strategie und Werte, Schriften, Farben, Form (Rundung, Fläche, Bewegung), Tonalität und Bildsprache, Logo
- ein Skill „Darstellen": in Claude Code den Link auf den lokalen Server öffnen, in Claude das mitgelieferte HTML als Artefakt zeigen, in Claude Design auf die Fläche legen; nach der Entscheidung Artefakt oder Seite entfernen

**Daten** (`src/lib/brand.ts`): `Brand` aus `lib/types.ts` des anderen Branches, dazu ein Block `strategy` (Zweck, Mission, Vision, Zielgruppe, Positionierung, Wettbewerber, Persönlichkeit, Werte-Tabelle). Erzeugte Werte tragen statt Fundstellen ihre Begründung. Die Farbhelfer aus `lib/color.ts` des anderen Branches werden übernommen.

**Speicher** (`src/lib/server/store.ts`): lesen, schreiben, löschen, in einem Ordner `data/` (nicht eingecheckt), dessen Ort eine Umgebungsvariable festlegt; auf Railway zeigt sie auf die Platte. `board.ts` mit den Logos zieht ebenfalls dorthin um, damit sie Neustarts und Deployments überstehen.

**Webseite** (`/brand`): Kacheln wie das Board des anderen Branches (Logo, Schriftmuster, Farben, Skala, Button und Karte, Tonalität, Bildsprache, Bewegung), dazu Strategie und Werte-Tabelle. Gebaut mit shadcn-svelte und Tailwind 4, gefärbt mit dem erzeugten Theme. Dieselben Bausteine zeigen unter `/brand/options/<schritt>` drei Optionen nebeneinander. Eine Fassung ohne Skripte mit eingebetteten Styles dient als Artefakt und für Claude Design.

**Exporte:**

- shadcn-Theme als Registry-Eintrag, installierbar mit dem shadcn-Befehl, und als CSS zum Kopieren
- Schrift-System als Registry-Eintrag
- `brand.json`
- Logo als SVG und PNG, animierte Fassung als SVG
- die Seite als eigenständiges HTML; PDF über Drucken

## Phasen

1. **Fundament, lokal.** Datenmodell, Speicher, „nur MCP"-Markierung, Master-Prompt und Skills, `start_brand`, `set_strategy`, Werte mit Optionen und Freigabe, `get_brand`.
2. **Visuelle Schritte.** Schrift-Set, Farb-Rechnung mit Kontrastprüfung, Rundung, Fläche, Bewegung, Tonalität, Bildsprache; Tailwind und shadcn-svelte; Options-Vorschau; Aufräumen nach der Wahl.
3. **Logo und Webseite.** Palette in den Logo-Ablauf; `/brand` mit allen Kacheln; Exporte.
4. **Railway.** Node-Adapter, `/mcp/<Schlüssel>` statt Localhost-Prüfung, Platte anhängen, Keys eintragen, Deployment aus dem GitHub-Repo.
5. **Andere Oberflächen.** HTML-Fassung für Artefakte, Anweisungen für Claude und Claude Design, Test in beiden.

Nach jeder Phase ist etwas vorzeigbar: nach 1 die Strategie im Gespräch, nach 2 die Optionen im Browser, nach 3 der ganze Weg lokal.

## Risiken und offene Punkte

- **MCP-Skills sind im SDK als experimentell markiert**, und ob Claude Code, Claude und Claude Design sie von einem MCP-Server laden, ist nicht geprüft. Absicherung: Master-Prompt als normaler MCP-Prompt und der nächste Schritt in jedem Tool-Ergebnis.
- **Claude Design:** Wie es MCP-Server anbindet und was es auf die Fläche legen kann, weiß ich nicht. Das kläre ich zu Beginn von Phase 5, nicht vorher.
- **Railway:** Weil der Stand in Dateien liegt, darf nur eine Instanz laufen, und ohne angehängte Platte ist er nach jedem Deployment weg. Die Preise habe ich nicht geprüft.
- **Lange Aufrufe:** Der Server hat auf Railway keine Laufzeitgrenze, aber ein MCP-Client kann bei einem Logo oder einer Animation, die Minuten dauert, von sich aus abbrechen. Falls das passiert: Fortschrittsmeldungen während des Aufrufs.
- **shadcn-svelte in dieser App:** Die Versionen passen laut Paketangaben zu SvelteKit 3 und Svelte 5, gebaut ist noch nichts.
- **Ein gemeinsamer Stand:** Zwei Personen gleichzeitig überschreiben sich. Bewusst so gewählt.
- **Schlüssel in der Adresse:** Wer die Adresse kennt, verbraucht Anthropic- und F13-Guthaben.
- **Farb-Zuordnungen** aus Werten sind eine Richtung, keine Wissenschaft; die bekannten Tabellen sind schwach belegt. Deshalb immer drei Optionen mit Begründung.
- **`CLAUDE.md` sagt bisher „minimal, eine ungestylte Seite".** Dieser Plan geht darüber hinaus; `CLAUDE.md` wird in Phase 1 angepasst.

## Prüfen

- Nach jeder Änderung `npm run check`; die Tool-Liste des Sprach-Agenten bleibt identisch (JSON-Vergleich wie beim MCP-Umbau).
- Farb-Rechnung mit festen Eingaben: alle Rollen vorhanden, alle Textpaare über 4,5:1, hell und dunkel.
- Jeder Schritt mit einem MCP-SDK-Client: drei Optionen vorschlagen, wählen, die anderen sind danach weg.
- Ein vollständiger Durchlauf in Claude Code mit echter Idee, einmal ohne und einmal mit Material (Text, Bild, PDF).
- Exporte: Theme in ein frisches shadcn-Projekt installieren und ansehen; `brand.json` gegen den Typ prüfen.
- Phase 4 und 5: derselbe Durchlauf gegen die Railway-Adresse, in Claude und in Claude Design; nach einem erneuten Deployment ist der Stand noch da.
