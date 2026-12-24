#!/usr/bin/env bash
# Holt den letzten Datenstand, lässt den Worker laufen und veröffentlicht das Ergebnis
# als einzelnen Commit auf dem Branch „data“. Läuft gleich auf dem Mac und in GitHub Actions.
set -euo pipefail
cd "$(dirname "$0")/.."
remote=$(git remote get-url origin)
if [ "${ROTATE:-}" = 1 ]; then
  # Minutentakt: Daten bleiben lokal liegen. Ein eigenes Git-Verzeichnis, alle 15 Minuten neu, hält das Repo klein.
  DATA_DIR="$PWD/.data/live"
  mkdir -p "$DATA_DIR"
  if [ -z "$(find "$DATA_DIR/git/HEAD" -mmin -15 2>/dev/null)" ]; then
    rm -rf "$DATA_DIR/git"
    git init --quiet --bare "$DATA_DIR/git"
    send_cache=1
  fi
  export GIT_DIR="$DATA_DIR/git"
else
  DATA_DIR=$(mktemp -d)
  send_cache=1
  remote=origin
fi
export DATA_DIR

# ls-remote endet mit 2, wenn der Branch fehlt. Jeder andere Fehler (z. B. kein Netz) bricht ab,
# sonst gingen Übersetzungen verloren und der Tagesüberblick käme doppelt.
old=""
status=0
ref=$(git ls-remote --exit-code "$remote" refs/heads/data) || status=$?
if [ "$status" -eq 0 ]; then
  old=${ref%%[[:space:]]*}
  git cat-file -e "$old" 2>/dev/null || git fetch --quiet --depth 1 "$remote" "$old"
  # Nur übernehmen, was nicht von hier stammt.
  for file in news.json brief.json top.json cache.json; do
    if [ "$old" != "$(cat "$DATA_DIR/.head" 2>/dev/null)" ] && git cat-file -e "$old:$file" 2>/dev/null; then git show "$old:$file" > "$DATA_DIR/$file"; fi
  done
elif [ "$status" -ne 2 ]; then
  echo "GitHub nicht erreichbar" >&2
  exit 1
fi

npm run --silent worker

tree=$(for file in "$DATA_DIR"/*.json; do
  name=$(basename "$file")
  # Der große Cache geht nur alle 15 Minuten mit hoch.
  if [ "$name" = cache.json ] && [ -z "${send_cache:-}" ] && blob=$(git rev-parse --quiet --verify "$old:$name"); then :
  else blob=$(git hash-object -w "$file"); fi
  printf '100644 blob %s\t%s\n' "$blob" "$name"
done | git mktree)
if [ -n "$old" ] && [ "$tree" = "$(git rev-parse "$old^{tree}")" ]; then
  echo "Keine Änderung"
  exit 0
fi
commit=$(GIT_AUTHOR_NAME=news-globus GIT_AUTHOR_EMAIL=worker@news-globus.invalid \
  GIT_COMMITTER_NAME=news-globus GIT_COMMITTER_EMAIL=worker@news-globus.invalid \
  git commit-tree "$tree" -m "Daten $(date -u +%FT%H:%MZ)")
# Der Lease verhindert, dass Mac und Actions sich gegenseitig überschreiben.
git push --quiet --force-with-lease="refs/heads/data:$old" "$remote" "$commit:refs/heads/data"
echo "$commit" > "$DATA_DIR/.head"
echo "Veröffentlicht"
