#!/bin/sh
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/usr/local/bin:/opt/homebrew/bin"
if ! command -v node >/dev/null; then
  echo "Nejdřív nainstalujte Node.js, otevřu vám stránku. Zvolte verzi LTS a po instalaci spusťte tento soubor znovu."
  open https://nodejs.org
  exit 1
fi
exec node scripts/doma.js verejne
