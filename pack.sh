#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
set -euo pipefail
root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
out="${1:-$root/dist}"
mkdir -p -- "$out"
gnome-extensions pack --force --extra-source=LICENSE --extra-source=window.js --extra-source=settings.js \
    --out-dir="$out" "$root"
