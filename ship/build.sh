#!/bin/sh
# Puts the rules and the screens together into the page the site serves: ./build.sh ../../sunny-side-news/site/ship.html
cd "$(dirname "$0")" && python3 -c "
import re;e=open('engine.js').read();e=re.sub(r'(?m)^export\{.*$','',e);print(open('screen.html').read().replace('/*ENGINE*/',e),end='')" > "$1"
