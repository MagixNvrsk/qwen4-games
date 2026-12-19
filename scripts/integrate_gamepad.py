#!/usr/bin/env python3
"""Idempotently load the shared Gamepad API bridge in every game page."""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
GAMES = ROOT / "games"
TAG = '<script src="../../shared/gamepad.js" defer></script>'
changed = []
skipped = []

for page in sorted(GAMES.glob("*/index.html")):
    source = page.read_text(encoding="utf-8")
    if "shared/gamepad.js" in source:
        skipped.append(page.relative_to(ROOT).as_posix())
        continue
    if not re.search(r"</body\\s*>", source, re.IGNORECASE):
        print(f"ERROR: no closing body tag: {page}", file=sys.stderr)
        sys.exit(1)
    updated, count = re.subn(
        r"</body\\s*>",
        f"  {TAG}\\n</body>",
        source,
        count=1,
        flags=re.IGNORECASE,
    )
    if count != 1:
        print(f"ERROR: failed to update: {page}", file=sys.stderr)
        sys.exit(1)
    page.write_text(updated, encoding="utf-8", newline="")
    changed.append(page.relative_to(ROOT).as_posix())

print(f"Gamepad bridge added to {len(changed)} game pages.")
print(f"Already integrated: {len(skipped)}.")
if len(changed) == 0 and len(skipped) == 0:
    print("ERROR: no games/*/index.html files found.", file=sys.stderr)
    sys.exit(1)
