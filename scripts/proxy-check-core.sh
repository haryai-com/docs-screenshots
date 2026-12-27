#!/bin/bash
# Clash Verge Rev's own core (verge-mihomo), taken out of its installer into
# this folder, for scripts/proxy-check.mjs.
set -eu
if [ "$(uname)" = Darwin ]; then
  gh release download -R clash-verge-rev/clash-verge-rev -p '*_aarch64.dmg' -D dl-clash
  hdiutil attach -nobrowse -mountpoint /tmp/cv dl-clash/*.dmg >/dev/null
  cp "/tmp/cv/Clash Verge.app/Contents/MacOS/verge-mihomo" .
  hdiutil detach /tmp/cv >/dev/null
  xattr -c verge-mihomo
else
  gh release download -R clash-verge-rev/clash-verge-rev -p '*_x64-setup.exe' -D dl-clash
  powershell -NoProfile -Command "Start-Process -Wait -FilePath (Get-Item dl-clash\*_x64-setup.exe).FullName -ArgumentList '/S'"
  cp "/c/Program Files/Clash Verge/verge-mihomo.exe" .
fi
