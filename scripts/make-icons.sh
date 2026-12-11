#!/bin/sh
# Render the checked-in SVG artwork with librsvg and ImageMagick.
set -eu
cd "$(dirname "$0")/../apps/web/public"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT

# Platforms that supply a mask need the same tile with square, opaque corners.
sed '/<rect id="tile"/s/ rx="[^"]*"//' icon.svg > icon-maskable.svg
for size in 192 512; do
  rsvg-convert -w "$size" -h "$size" icon.svg -o "icon-$size.png"
done
rsvg-convert -w 512 -h 512 icon-maskable.svg -o icon-maskable-512.png
rsvg-convert -w 180 -h 180 icon-maskable.svg -o apple-touch-icon.png
rsvg-convert -w 96 -h 96 icon-monochrome.svg -o badge-96.png
for size in 16 32 48; do
  rsvg-convert -w "$size" -h "$size" icon.svg -o "$scratch/$size.png"
done
magick "$scratch/16.png" "$scratch/32.png" "$scratch/48.png" favicon.ico
