#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "${CODESPACES:-}" != true ]]; then
  echo "This launcher is only for the isolated GitHub Codespace." >&2
  exit 1
fi
if curl -fsS http://127.0.0.1:8765/data-card/ | grep -q 'RCP SIM TEST ONLY'; then
  echo "RCP simulator already started."
else
  nohup node scripts/rcp-simulator.mjs --simbrief </dev/null >/tmp/starship-rcp-simulator.log 2>&1 &
  for ((i=0;i<100;i++)); do
    if curl -fsS http://127.0.0.1:8765/data-card/ >/dev/null 2>&1; then break; fi
    sleep 0.2
  done
  curl -fsS http://127.0.0.1:8765/data-card/ >/dev/null
fi
echo "Open: https://${CODESPACE_NAME}-8765.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}/data-card/"
echo "Keep port 8765 Private. Enter Pilot ID and click uplink. F5/F6 disabled."
