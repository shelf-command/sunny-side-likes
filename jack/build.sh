#!/bin/sh
# Puts the handle words into the page the site serves: ./build.sh ../../sunny-side-news/site/blackjack.html
cd "$(dirname "$0")" && node --input-type=module -e "
import{readFileSync}from'node:fs';import{FIRST,SECOND}from'../ship/engine.js';
process.stdout.write(readFileSync('screen.html','utf8').replace('/*WORDS*/',()=>'const FIRST=\''+FIRST+'\'.split(\',\'),SECOND=\''+SECOND+'\'.split(\',\');'))" > "$1"
