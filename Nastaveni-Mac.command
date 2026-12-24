#!/bin/sh
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/usr/local/bin:/opt/homebrew/bin"
exec node scripts/doma.js nastaveni
