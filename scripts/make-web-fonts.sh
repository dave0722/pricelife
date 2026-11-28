#!/bin/sh
# Latin-subset WOFF2 copies of the UI fonts for the web build (native keeps the full TTFs).
set -e
U="U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2190-21FF,U+20AC,U+2122,U+2212,U+2715,U+2713,U+00D7"
for f in Inter-Medium Inter-Bold Montserrat-ExtraBoldItalic Montserrat-BlackItalic Montserrat-ExtraBold Montserrat-Bold; do
  /opt/rembg/bin/pyftsubset assets/fonts/$f.ttf --unicodes="$U" --flavor=woff2 --layout-features='kern,liga,tnum,lnum' --output-file=assets/fonts/web/$f.woff2
done
ls -la assets/fonts/web
