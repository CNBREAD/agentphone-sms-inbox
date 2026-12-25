#!/bin/sh
set -eu

rm -rf dist
mkdir -p dist
cp server.js index.html styles.css app.js run.sh dist/
chmod 755 dist/run.sh
test -f dist/server.js
test -f dist/index.html
test -f dist/styles.css
test -f dist/app.js
test -x dist/run.sh
