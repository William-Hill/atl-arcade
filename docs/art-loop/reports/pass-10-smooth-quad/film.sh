#!/bin/sh
# Run with the absolute directory containing before/ and after/ as $1.
set -eu
report=$(dirname "$0")
for id in nia-high nia-phone marcus-high marcus-phone; do
  case $id in
    *high) crop='crop=480:320:400:238' ;;
    *phone) crop='crop=336:224:254:100,scale=480:320' ;;
  esac
  magick -size 960x46 xc:'#142131' -font Arial-Bold -pointsize 19 \
    -fill '#fcf6e7' -annotate +18+30 "BEFORE    /    $id" \
    -fill '#73efce' -annotate +498+30 'AFTER    /    Smooth Quad' \
    -font Arial -pointsize 13 -fill white -annotate +758+29 '© OpenStreetMap contributors' "$1/header.png"
  ffmpeg -y -v error -framerate 30 -i "$1/before/$id-play-%d.jpg" \
    -framerate 30 -i "$1/after/$id-play-%d.jpg" \
    -framerate 30 -i "$1/before/$id-foot-%d.jpg" \
    -framerate 30 -i "$1/after/$id-foot-%d.jpg" \
    -loop 1 -framerate 30 -i "$1/header.png" \
    -filter_complex "[0]$crop,setsar=1[a];[1]$crop,setsar=1[b];[2]crop=480:320:0:220[c];[3]crop=480:320:0:220[d];[a][b]hstack[top];[c][d]hstack[feet];[4][top][feet]vstack=inputs=3:shortest=1,drawbox=x=479:y=46:w=2:h=640:c=0x142131:t=fill,scale=768:548,setsar=1,format=yuv420p" \
    -frames:v 165 -threads 3 -c:v libx264 -crf 27 -movflags +faststart "$report/$id.mp4"
  ffmpeg -y -v error -ss 1.6 -i "$report/$id.mp4" -frames:v 1 -q:v 2 "$report/$id.jpg"
done
