#!/bin/bash
# Paste into the Setup script box of a claude.ai/code environment.
# Installs https://github.com/mikkeymoo/dotagents-lite into ~/.claude.
# Setup results are cached for about two days. Change this number to refresh now: 2
export PATH="$PATH:/opt/node22/bin"
dir="$HOME/.dotagents-lite"
rm -rf "$dir"
git clone --quiet --depth 1 --branch main https://github.com/mikkeymoo/dotagents-lite.git "$dir" &&
  node "$dir/install.mjs" ||
  echo "dotagents-lite: install failed, the session starts without it" >&2
exit 0
