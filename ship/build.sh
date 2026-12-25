#!/bin/sh
# Puts the rules and the screens together into one file to try on a phone: ./build.sh out.html
cd "$(dirname "$0")" && python3 -c "
import sys;print(open('screen.html').read().replace('/*ENGINE*/',open('engine.js').read()),end='')" > "$1"
