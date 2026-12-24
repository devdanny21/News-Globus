# News-Globus

Ein drehbarer schwarzer 3D-Globus. Das Land in der Bildmitte ist im Fokus, ein Panel zeigt dessen Top-News der letzten 24 Stunden zu Politik, Alerts, Tech und Finanzen, auf Deutsch oder Englisch. Jeden Tag ab 10 Uhr kommt ein Tagesüberblick dazu, auch in Discord.

78 Länder haben Quellen, siehe [COVERAGE.md](COVERAGE.md). „Märkte“ zeigt Kurse von TradingView, „KI & Cyber“ die KI- und Sicherheitsnews, aktiv ausgenutzte Lücken (CVE) und die weltweit größten Meldungen.

Die orangefarbenen Bögen zwischen den Städten sind Dekoration, keine echten Datenströme.

## So hängt es zusammen

```
Feeds ──> Worker (Mac jede Minute, sonst GitHub Actions) ──> Branch „data“ ──> Seite auf GitHub Pages
                 └── Ollama/Gemma: Übersetzung, Tagesüberblick ──> Discord
```

Der Branch `data` enthält nur `news.json`, `brief.json`, `top.json` und `cache.json` (Gedächtnis des Workers) in einem einzigen Commit, der bei jedem Lauf ersetzt wird. Den Code betrifft er nicht.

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
npm run status         # welche Feeds sind seit wann ausgefallen?
npm run geo            # Ländergrenzen neu erzeugen
```

## Eigener Server statt Pages

```bash
cp .env.example .env    # OLLAMA_URL leer lassen oder auf http://host.docker.internal:11434 setzen
docker compose up -d    # http://localhost:8080
```

Der Worker läuft dann jede Minute im Container. Nicht zusammen mit dem Mac-Worker betreiben, sonst kommt der Tagesüberblick doppelt.

## Entscheidungen

| Thema | Entscheidung | Grund |
| --- | --- | --- |
| Neuaufbau | Dieser Code ist neu geschrieben. Der frühere Stand vom Mac war nie auf GitHub. | Das Repo enthielt nur die Lizenz. |
| „Nimm meinen PC“ | Der Worker läuft auf dem Mac, GitHub Actions springt ein, wenn die Daten älter als 4 Minuten sind. | Übersetzen kostet so nichts und braucht keinen API-Schlüssel. |
| Ohne Mac | Fremdsprachige Titel erscheinen auf Englisch, nicht auf Deutsch. Der Überblick zeigt dann Schlagzeilen statt Sätze. | Für das Modell sind die kostenlosen Actions-Rechner zu langsam. |
| Übersetzung ins Englische | Titel, die nicht Deutsch oder Englisch sind, übersetzt der Worker selbst mit Mozillas Firefox-Modellen (MPL-2.0). Luxemburgisch hat kein Modell und bleibt im Original. | Kostenlos, ohne Schlüssel, läuft auch auf GitHub: rund zehn Titel pro Sekunde. |
| Übersetzung mit Gemma | Zusätzlich auf dem Mac: jeder Titel nach EN und DE, außer in die eigene Sprache. Immer zehn Titel pro Anfrage, höchstens 45 Sekunden pro Umlauf. | Einzeln abgefragt dauerte es zuletzt etwa 3 Sekunden pro Titel. |
| Minutentakt | Auf Mac und Server fragt der Worker jede Minute für jedes Land eine Quelle ab: die, die am längsten nicht dran war. Fällt sie aus, sofort die nächste. | Alle 368 Feeds pro Minute wären über 500.000 Anfragen am Tag, dann sperren die Verlage. |
| 10 Uhr | Berliner Zeit, Sommer wie Winter. Der erste Lauf ab 10 Uhr erstellt den Überblick, einmal pro Tag. | GitHub startet geplante Läufe oft verspätet. |
| Auswahl im Überblick | Themen, über die mehrere Quellen und Länder berichten, stehen oben, Politik und Alerts vor Finanzen und Tech. Das Modell wählt daraus drei je Region und formuliert sie. | Links und Quellen kommen immer aus dem Feed, nie vom Modell. |
| Globus | Schwarz-grau mit Relief und echten Straßen als feinen Linien, blauer Rand | Vorgabe. Straßen sind Linien statt Bild, deshalb bleiben sie beim Zoomen scharf. |
| Lichter | 45.000 winzige gelbe Punkte an den hellen Stellen der NASA-Nachtaufnahme, nur wo gerade Nacht ist. Der Sonnenstand wird im Browser berechnet. | Zeigt, wo wirklich Licht brennt, statt Punkte zu erfinden. |
| Handy | Touch-Geräte mit kleinem Bildschirm bekommen einfachere Grenzen, nur Hauptstraßen, weniger Lichter und Bögen, kein Weichzeichnen und höchstens 1,5-fache Auflösung. Ist ein Land fixiert, ruht der Globus. | Mittelklasse-Handys haben sonst geruckelt. |
| Auflösung | Wird automatisch gesenkt, wenn die Bildrate unter 45 fällt | Hilft auf jedem schwachen Gerät, auch am PC. |
| Klick neben Kleinstaaten | Vatikan, San Marino und Monaco nur bei direktem Treffer | Sonst landete ein Klick auf Italien im Vatikan. |
| Kurse | Offizielle TradingView-Widgets, erst nach einem Klick auf „Kurse laden“ | Sonst ginge die IP-Adresse jedes Besuchers ungefragt an TradingView. |
| Aktienmarkt je Land | ETF aus den USA in Dollar, für 45 Länder. Die übrigen zeigen keinen Kurs. | Viele nationale Indizes sind in Widgets gesperrt. Alle Kürzel wurden abgefragt. |
| CVE | Katalog aktiv ausgenutzter Lücken der US-Behörde CISA, die acht neuesten | Täglich erscheinen über hundert CVEs, wichtig sind die, die schon angegriffen werden. |
| Weltweit groß | Nur Meldungen, die in Quellen aus mindestens zwei Ländern stehen | „Krass“ wird so gemessen statt geraten. |
| Land angeklickt | Globus zoomt heran und bleibt stehen, Bögen pausieren bis „Lösen“ | Zum ruhigen Lesen. |
| Speicher | JSON statt SQLite und Server | Die Seite ist statisch, 24 Stunden Schlagzeilen passen in eine Datei. |
| API und Rate Limit | Entfallen | GitHub Pages kann nur Dateien ausliefern. Der Browser ruft weiterhin nie eine Nachrichtenquelle auf, nur auf Wunsch TradingView. |
| GDELT | Nicht eingebaut | War optional. USGS und GDACS decken amtliche Warnungen ab. |
| Unklare Artikel | Fallen weg. In Sprachen ohne Stichwortregeln entscheidet die Übersetzung. | Lieber weglassen als falsch einsortieren. |
| Feeds mit HTTP 403 | Bleiben in der Liste, ohne Tarnung als Browser | Sie sperren Rechenzentren, der Mac kann durchkommen. |
| Versionen | TypeScript 6 und ESLint 9 | `eslint-config-next` unterstützt TypeScript 7 noch nicht, ESLint 10 ist hier ungetestet. |
| Schrift | Schibsted Grotesk, selbst gehostet | Keine Anfrage an Google, besser für den Datenschutz. |

## Grenzen

- Jede Minute geht nur auf einem Rechner, der durchläuft. GitHub erlaubt höchstens alle 5 Minuten, und GitHub Pages zeigt neue Daten bis zu 5 Minuten verspätet.
- GitHub lässt geplante Läufe oft aus: am ersten Tag startete in neun Stunden nur einer. Pünktlich um 10 Uhr ist nur der Mac.
- Manche Seiten sperren einzelne GitHub-Rechner. Die Zahl aktiver Feeds schwankt deshalb von Lauf zu Lauf.
- Feeds ändern sich. Welche gerade liefern, steht nach `npm run check:feeds` in `COVERAGE.md`.
- Die Seite zeigt nur Titel, Quelle und Link. Die Rechte an den Titeln liegen bei den Verlagen; ihre Nutzungsbedingungen wurden nicht einzeln geprüft.
- Übersetzungen und Überblick stammen von einem Sprachmodell und können falsch sein. Im Länder-Panel steht das Original deshalb immer dabei.
- GitHub schaltet geplante Läufe nach 60 Tagen ohne Aktivität im Repo ab.

## Quellen

Ländergrenzen und Straßen: [Natural Earth](https://www.naturalearthdata.com), gemeinfrei. Relief und Nachtlichter: NASA Earth Observatory (Blue Marble, Black Marble 2016), aufbereitet mit `scripts/build-earth.py`. Lizenz des Codes: Apache 2.0.
