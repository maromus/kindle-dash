#!/bin/sh
# Name: Enchanted Glade Dashboard
# Author: Maromus
#
# Turns the Kindle into an always-on e-ink dashboard.
# Tap the screen twice (within 5 seconds) to go back to the normal Kindle.
# If it ever gets stuck: hold the power button ~15-20 s to restart the Kindle.

# ---------------- settings ----------------
DASH_URL="https://maromus.github.io/kindle-dash/dashboard.png"
REFRESH_MIN=15                       # how often to download a fresh picture
TZ="ACST-9:30ACDT,M10.1.0,M4.1.0/3"  # Adelaide time, used for the clock
# ------------------------------------------
export TZ

DIR=/mnt/us/dashboard
IMG=$DIR/dashboard.png
TMP=$DIR/dashboard.tmp
STOP=/tmp/cosydash.stop
LOG=$DIR/dashboard.log
mkdir -p "$DIR"

FBINK=""
for f in /mnt/us/libkh/bin/fbink /usr/bin/fbink /usr/local/bin/fbink /mnt/us/koreader/fbink; do
  [ -x "$f" ] && FBINK="$f" && break
done
[ -z "$FBINK" ] && { echo "Couldn't find fbink - dashboard can't draw."; exit 1; }

# When tapped in the library, relaunch ourselves in the background and return,
# so stopping the Kindle's home screen doesn't take this script down with it.
if [ "$1" != "--run" ]; then
  "$FBINK" -q -c -m -M "Wandering into the glade..."
  if command -v setsid >/dev/null 2>&1; then
    setsid nohup sh "$0" --run > "$LOG" 2>&1 &
  else
    nohup sh "$0" --run > "$LOG" 2>&1 &
  fi
  exit 0
fi

# ---------- helpers ----------
wifi_up() {
  lipc-set-prop com.lab126.cmd wirelessEnable 1 2>/dev/null
  i=0
  while [ $i -lt 30 ]; do
    [ "$(lipc-get-prop com.lab126.wifid cmState 2>/dev/null)" = "CONNECTED" ] && return 0
    sleep 1; i=$((i + 1))
  done
  return 1
}

fetch() {
  rm -f "$TMP"
  curl -fsSL --max-time 60 -o "$TMP" "$DASH_URL" 2>/dev/null || \
  curl -fsSLk --max-time 60 -o "$TMP" "$DASH_URL" 2>/dev/null
  if [ -s "$TMP" ]; then mv "$TMP" "$IMG"; return 0; fi
  rm -f "$TMP"; return 1
}

draw() {
  if [ -s "$IMG" ]; then "$FBINK" -q -c -f -g file="$IMG"
  else "$FBINK" -q -c -f -m -M "No dashboard picture yet - check Wi-Fi"; fi
}

clock() {
  T=$(date '+%I:%M %p' | sed 's/^0//')
  "$FBINK" -q -m -y -2 -S 4 "   $T$OFFLINE   "
}

cleanup() {
  touch "$STOP"
  [ -n "$RPID" ] && kill "$RPID" 2>/dev/null
  lipc-set-prop com.lab126.powerd preventScreenSaver 0 2>/dev/null
  "$FBINK" -q -c -f -m -M "Back to the Kindle..."
  start lab126_gui 2>/dev/null
  rm -f "$STOP"
  exit 0
}
trap cleanup INT TERM

# ---------- start ----------
rm -f "$STOP"
sleep 2
stop lab126_gui 2>/dev/null                                   # hide the normal home screen
lipc-set-prop com.lab126.powerd preventScreenSaver 1 2>/dev/null   # keep the screen awake
OFFLINE=""

# refresher: new picture every REFRESH_MIN minutes, clock every minute
(
  n=0
  while [ ! -f "$STOP" ]; do
    if [ $n -le 0 ]; then
      if wifi_up && fetch; then OFFLINE=""; else OFFLINE=" (offline)"; fi
      draw
      n=$REFRESH_MIN
    fi
    clock
    s=$(date +%S | sed 's/^0//'); sleep $((60 - ${s:-0}))
    n=$((n - 1))
  done
) &
RPID=$!

# exit watcher: tap once -> prompt, tap again within 5 s -> exit
TOUCH=$(awk '/^N: Name=/ { name = tolower($0) }
             /^H: Handlers=/ { if (name ~ /touch|cyttsp|zforce|_mt|elan|focal|ft5|wacom/ && match($0, /event[0-9]+/)) { print substr($0, RSTART, RLENGTH); exit } }' /proc/bus/input/devices)
TOUCH=/dev/input/${TOUCH:-event1}

while true; do
  dd if="$TOUCH" of=/dev/null bs=16 count=1 2>/dev/null
  [ -f "$STOP" ] && break
  "$FBINK" -q -m -y 2 -S 3 "  Tap again to leave the glade  "
  sleep 1
  dd if="$TOUCH" of=/dev/null bs=16 count=1 2>/dev/null &
  W=$!
  sleep 5
  if kill "$W" 2>/dev/null; then
    draw; clock                     # no second tap: tidy the prompt away
  else
    break                           # second tap: leave
  fi
done
cleanup
