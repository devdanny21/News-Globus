# News-Globus

Ein 3D-Globus mit Schlagzeilen der letzten 24 Stunden. Land drehen, anklicken oder suchen, auf Deutsch oder Englisch lesen. Dazu kommt jeden Tag ab 10 Uhr ein Tagesüberblick, auch in Discord.

- **Weiße Punkte** füllen die Länder. Hell heißt: Es gibt aktuelle Nachrichten.
- **Orange Bögen** zeigen, welche anderen Länder in den Schlagzeilen des aktiven Landes vorkommen.

## So hängt es zusammen

```
Feeds ──> Worker (Mac alle 30 min, sonst GitHub Actions) ──> Branch „data“ ──> Seite auf GitHub Pages
                 └── Ollama/Gemma: Übersetzung, Tagesüberblick ──> Discord
```

Der Branch `data` enthält nur `news.json` und `brief.json` in einem einzigen Commit, der bei jedem Lauf ersetzt wird. Den Code betrifft er nicht.

## Einrichten

1. **GitHub Pages:** Settings > Pages > Source: „GitHub Actions“. Danach unter Actions > „Test und Deploy“ > „Run workflow“.
2. **Discord:** Im Kanal unter Integrationen einen Webhook anlegen. Die URL kommt in `.env` und als Actions-Secret `DISCORD_WEBHOOK_URL`, nie in den Code.
3. **Mac:** Node ab 22.18 und [Ollama](https://ollama.com) installieren, dann:

```bash
ollama pull gemma3:4b
cp .env.example .env    # Webhook eintragen, Modell bei Bedarf ändern
scripts/mac-install.sh
```

Der Mac muss um 10 Uhr wach sein. Schläft er, holt launchd den Lauf nach dem Aufwachen nach.

## Entwickeln

```bash
npm ci
npm run worker    # echte Nachrichten nach public/data
npm run dev       # http://localhost:3000
npm test && npm run lint && npm run typecheck && npm run build
npm run check:feeds    # alle Feeds testen, schreibt COVERAGE.md
npm run geo            # Geodaten neu erzeugen
```

## Entscheidungen

| Thema | Entscheidung | Grund |
| --- | --- | --- |
| Neuaufbau | Dieser Code ist neu geschrieben. Der frühere Stand vom Mac war nie auf GitHub. | Das Repo enthielt nur die Lizenz. |
| „Nimm meinen PC“ | Der Worker läuft auf dem Mac, GitHub Actions springt ein, wenn die Daten älter als 80 Minuten sind. | Übersetzen kostet so nichts und braucht keinen API-Schlüssel. |
| Ohne Mac | Neue Titel bleiben im Original, vorhandene Übersetzungen bleiben erhalten. Der Überblick zeigt dann Schlagzeilen statt Sätze. | Für das Modell sind die kostenlosen Actions-Rechner zu langsam. |
| Übersetzung | Jeder Titel nach EN und DE, außer in die eigene Sprache. Immer zehn Titel pro Anfrage, höchstens 15 Minuten pro Lauf. | Einzeln abgefragt dauerte es zuletzt etwa 3 Sekunden pro Titel. |
| 10 Uhr | Berliner Zeit, Sommer wie Winter. Der erste Lauf ab 10 Uhr erstellt den Überblick, einmal pro Tag. | GitHub startet geplante Läufe oft verspätet. |
| Auswahl im Überblick | Mehrere Quellen zum selben Thema und Bezug zu anderen Ländern zählen mehr, Sport und Kultur weniger. Das Modell formuliert nur. | Links und Quellen kommen immer aus dem Feed, nie vom Modell. |
| Speicher | JSON statt SQLite und Server | Die Seite ist statisch, 24 Stunden Schlagzeilen passen in eine Datei. |
| Docker | Entfällt | Mit Pages, Mac und Actions gibt es keinen Homeserver mehr. |
| Versionen | TypeScript 6 und ESLint 9 | `eslint-config-next` unterstützt TypeScript 7 noch nicht, ESLint 10 ist hier ungetestet. |
| Schrift | Schibsted Grotesk, selbst gehostet | Keine Anfrage an Google, besser für den Datenschutz. |

## Grenzen

- Feeds ändern sich. Welche gerade liefern, steht nach `npm run check:feeds` in `COVERAGE.md`.
- Die Seite zeigt nur Titel, Quelle und Link. Die Rechte an den Titeln liegen bei den Verlagen; ihre Nutzungsbedingungen wurden nicht einzeln geprüft.
- Übersetzungen und Überblick stammen von einem Sprachmodell und können falsch sein. Das Original steht deshalb immer dabei.
- GitHub schaltet geplante Läufe nach 60 Tagen ohne Aktivität im Repo ab.

## Quellen

Ländergrenzen: [Natural Earth](https://www.naturalearthdata.com), gemeinfrei. Lizenz des Codes: Apache 2.0.
