#!/usr/bin/env bash
# Optional, für Installationen aus dem Quellcode: holt neue Commits und baut den Container neu,
# wenn sich etwas geändert hat. Wer das fertige Image nutzt, braucht das nicht (siehe README, "Updates").
# --force baut auch ohne neue Commits.
#
# Gedacht für die root-Crontab (Docker braucht meist root); git läuft trotzdem als Besitzer des Klons,
# damit dessen SSH-Key bzw. Zugangsdaten benutzt werden. Beispiel (sudo crontab -e), alle 10 Minuten:
#   */10 * * * *  /home/USER/rezeptkiste/deploy/update-on-server.sh >> /var/log/rezeptkiste-update.log 2>&1
# Liegt docker nicht im Standard-PATH von cron (z. B. Snap: /snap/bin), eine PATH=…-Zeile davor setzen.
set -euo pipefail
cd "$(dirname "$0")/.."

owner=$(stat -c %U .)
git_as_owner() {
  if [ "$(id -u)" = 0 ] && [ "$owner" != root ]; then
    sudo -u "$owner" -H git "$@"
  else
    git "$@"
  fi
}

before=$(git_as_owner rev-parse HEAD)
git_as_owner pull --ff-only --quiet
after=$(git_as_owner rev-parse HEAD)
if [ "$before" = "$after" ] && [ "${1:-}" != "--force" ]; then
  exit 0
fi

docker compose up -d --build --remove-orphans
docker image prune -f >/dev/null
echo "$(date -Is) deployed $(git_as_owner rev-parse --short HEAD)"
