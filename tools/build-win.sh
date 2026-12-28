#!/usr/bin/env bash
# Builds the Windows app and its installer (works on Linux, including GitHub Actions).
# Needs: npm ci done, and makensis (sudo apt-get install nsis).
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./package.json').version")
npx esbuild main.js --bundle --platform=node --target=node20 --external:electron --outfile=out/main.js --log-level=warning
rm -rf dist dist-installer
npx electron-packager . Afterglow --platform=win32 --arch=x64 --out=dist --overwrite --asar \
  --ignore='^/tools' --ignore='^/dist' --ignore='^/dist-installer' --ignore='^/node_modules' --ignore='^/package-lock.json' \
  --ignore='^/build/installer.nsi' --ignore='^/lib' --ignore='^/main.js$' --ignore='^/\.github' --ignore='^/README' \
  --ignore='^/RELEASE_NOTES.md' --ignore='^/LICENSE' --ignore='^/\.gitignore' \
  --app-copyright="Afterglow" --app-version="$VERSION"
mv dist/Afterglow-win32-x64 dist/Afterglow
cp README.txt dist/Afterglow/README.txt
mkdir -p dist-installer
(cd build && makensis -V2 -DVERSION="$VERSION" installer.nsi)
ls -la dist-installer
