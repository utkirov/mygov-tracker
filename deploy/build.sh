#!/usr/bin/env bash
# Installs packages and builds the tracker as its own user, within a memory and
# CPU limit: on a 2 GB server the rest goes to swap instead of killing neighbours.
# Called by install.sh and update.sh.
set -euo pipefail

APP=/opt/mygov-tracker
export PATH=/usr/sbin:/usr/bin:/sbin:/bin
systemd-run --scope --quiet -p MemoryMax=1300M -p MemorySwapMax=2G -p CPUWeight=20 \
  runuser -u tracker -- env HOME=/var/lib/tracker NEXT_TELEMETRY_DISABLED=1 NODE_OPTIONS=--max-old-space-size=1024 bash -c "
    set -e
    cd $APP
    npm ci --no-audit --no-fund
    npm run build
    peak=/sys/fs/cgroup\$(cut -d: -f3 /proc/self/cgroup)/memory.peak
    [ ! -r \"\$peak\" ] || echo \"Память при сборке, пик: \$((\$(cat \"\$peak\") / 1048576)) МБ\"
  "
