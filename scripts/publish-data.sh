#!/usr/bin/env bash
# Holt den letzten Datenstand, lässt den Worker laufen und veröffentlicht das Ergebnis
# als einzelnen Commit auf dem Branch „data“. Läuft gleich auf dem Mac und in GitHub Actions.
set -euo pipefail
cd "$(dirname "$0")/.."
DATA_DIR=$(mktemp -d)
export DATA_DIR

# ls-remote endet mit 2, wenn der Branch fehlt. Jeder andere Fehler (z. B. kein Netz) bricht ab,
# sonst gingen Übersetzungen verloren und der Tagesüberblick käme doppelt.
old=""
status=0
ref=$(git ls-remote --exit-code origin refs/heads/data) || status=$?
if [ "$status" -eq 0 ]; then
  old=${ref%%[[:space:]]*}
  git fetch --quiet --depth 1 origin "$old"
  for file in news.json brief.json top.json cache.json; do
    if git cat-file -e "$old:$file" 2>/dev/null; then git show "$old:$file" > "$DATA_DIR/$file"; fi
  done
elif [ "$status" -ne 2 ]; then
  echo "GitHub nicht erreichbar" >&2
  exit 1
fi

npm run --silent worker

tree=$(for file in "$DATA_DIR"/*.json; do
  printf '100644 blob %s\t%s\n' "$(git hash-object -w "$file")" "$(basename "$file")"
done | git mktree)
if [ -n "$old" ] && [ "$tree" = "$(git rev-parse "$old^{tree}")" ]; then
  echo "Keine Änderung"
  exit 0
fi
commit=$(GIT_AUTHOR_NAME=news-globus GIT_AUTHOR_EMAIL=worker@news-globus.invalid \
  GIT_COMMITTER_NAME=news-globus GIT_COMMITTER_EMAIL=worker@news-globus.invalid \
  git commit-tree "$tree" -m "Daten $(date -u +%FT%H:%MZ)")
# Der Lease verhindert, dass Mac und Actions sich gegenseitig überschreiben.
git push --quiet --force-with-lease="refs/heads/data:$old" origin "$commit:refs/heads/data"
echo "Veröffentlicht"
