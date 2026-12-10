#!/bin/sh
# out/<lang>/ → public/media/<lang>/ and out/<lang>/light/ → public/media/<lang>/light/:
# .webp screenshots, .mp4 recordings. A missing light set is skipped.
set -e
cd "$(dirname "$0")"
for L in en de; do
  for T in "" /light; do
    S=out/$L$T; M=../../public/media/$L$T
    [ -d "$S" ] || continue
    mkdir -p "$M"
    # hero videos are 16:10, the carousel's issue video 2:1
    for v in hero-dashboard:1000 hero-board:1000 hero-issue:1000 issue:800; do
      H=${v#*:}; v=${v%:*}
      read -r s d < "$S/$v.cut" || true   # .cut has no trailing newline
      ffmpeg -loglevel error -y -ss "$s" -i "$S/$v.webm" -t "$d" -an -c:v libx264 -preset slow -crf 24 \
        -pix_fmt yuv420p -vf "scale=1600:$H,fps=30" -movflags +faststart "$M/$v.mp4"
    done
    for n in board list dashboard views palette phone overview hero-dashboard-poster hero-board-poster hero-issue-poster issue-poster; do
      # Not every ffmpeg build has libwebp (Homebrew's doesn't): cwebp then.
      if ffmpeg -hide_banner -encoders 2>/dev/null | grep -q libwebp; then
        ffmpeg -loglevel error -y -i "$S/$n.png" -c:v libwebp -quality 82 -compression_level 6 "$M/$n.webp"
      else
        cwebp -quiet -q 82 -m 6 "$S/$n.png" -o "$M/$n.webp"
      fi
    done
  done
done
