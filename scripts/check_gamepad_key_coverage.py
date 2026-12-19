#!/usr/bin/env python3
"""Check that every keyboard code referenced by the games has a gamepad route."""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
PAGES = sorted((ROOT / "games").glob("*/index.html"))
CODE_RE = re.compile(
    r"\b(?:Key[A-Z]|Digit[0-9]|Arrow(?:Up|Down|Left|Right)|"
    r"Space|Escape|Enter|Tab|ShiftLeft|ShiftRight|ControlLeft)\b"
)

# Union of the direct Xbox mappings, left-stick aliases, and documented button chords.
SUPPORTED = {
    "Space", "Escape", "Enter", "Tab",
    "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
    "ShiftLeft", "ShiftRight",
    "KeyA", "KeyB", "KeyC", "KeyD", "KeyE", "KeyF", "KeyG", "KeyH",
    "KeyI", "KeyJ", "KeyK", "KeyL", "KeyM", "KeyN", "KeyO", "KeyP",
    "KeyQ", "KeyR", "KeyS", "KeyT", "KeyU", "KeyV", "KeyW", "KeyX",
    "KeyZ",
    *(f"Digit{i}" for i in range(1, 9)),
}

if len(PAGES) != 21:
    print(f"ERROR: expected 21 game pages, found {len(PAGES)}", file=sys.stderr)
    sys.exit(1)

found = set()
by_game = {}
for page in PAGES:
    codes = set(CODE_RE.findall(page.read_text(encoding="utf-8")))
    found.update(codes)
    by_game[page.parent.name] = codes

native_pad_games = ("dungeon", "ironhorse", "powder")
for name in native_pad_games:
    source = (ROOT / "games" / name / "index.html").read_text(encoding="utf-8")
    if "function pollPad" not in source or "window.Qwen4Gamepad?.activeIndex" not in source:
        print(f"ERROR: {name} has a native gamepad poller that bypasses active-controller selection.", file=sys.stderr)
        sys.exit(1)

missing = sorted(found - SUPPORTED)
if missing:
    print("ERROR: game keyboard shortcuts without an Xbox mapping:", file=sys.stderr)
    for code in missing:
        games = sorted(name for name, codes in by_game.items() if code in codes)
        print(f"  {code}: {', '.join(games)}", file=sys.stderr)
    sys.exit(1)

print(f"Verified {len(found)} distinct keyboard codes across {len(PAGES)} games.")
print("All native gamepad pollers use the first-button-selected controller.")
print("Every discovered code is available through direct controls, stick input, or a documented Xbox chord.")
