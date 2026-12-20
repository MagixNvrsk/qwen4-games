# Qwen4 Games

21 browser games built and then improved round by round by **Qwen4-35B-A3B**, made for the [Code Bear](https://www.youtube.com/@thecodebear) channel.

**Play them here: https://magixnvrsk.github.io/qwen4-games/**

Each game is one HTML file using [three.js](https://threejs.org) (r187, in `vendor/`). There is no build step.

## The games

| Game | Folder | Play |
|---|---|---|
| Harvest Day | `games/harvest` | [play](https://magixnvrsk.github.io/qwen4-games/games/harvest/) |
| Hay Run | `games/hayrun` | [play](https://magixnvrsk.github.io/qwen4-games/games/hayrun/) |
| Marble Labyrinth | `games/marble` | [play](https://magixnvrsk.github.io/qwen4-games/games/marble/) |
| Neon Drift | `games/neon` | [play](https://magixnvrsk.github.io/qwen4-games/games/neon/) |
| Bumper Brawl | `games/bumper` | [play](https://magixnvrsk.github.io/qwen4-games/games/bumper/) |
| Ember Winds | `games/balloon` | [play](https://magixnvrsk.github.io/qwen4-games/games/balloon/) |
| Sheepdog Round-Up | `games/sheep` | [play](https://magixnvrsk.github.io/qwen4-games/games/sheep/) |
| Moon Mini Golf | `games/golf` | [play](https://magixnvrsk.github.io/qwen4-games/games/golf/) |
| Surf Rush | `games/surf` | [play](https://magixnvrsk.github.io/qwen4-games/games/surf/) |
| Ghosthunt | `games/ghosthunt` | [play](https://magixnvrsk.github.io/qwen4-games/games/ghosthunt/) |
| Firehawk | `games/firehawk` | [play](https://magixnvrsk.github.io/qwen4-games/games/firehawk/) |
| Dive | `games/dive` | [play](https://magixnvrsk.github.io/qwen4-games/games/dive/) |
| Sandcastle Defense | `games/sandcastle` | [play](https://magixnvrsk.github.io/qwen4-games/games/sandcastle/) |
| Kaiju! | `games/kaiju` | [play](https://magixnvrsk.github.io/qwen4-games/games/kaiju/) |
| Powder | `games/powder` | [play](https://magixnvrsk.github.io/qwen4-games/games/powder/) |
| Crypt Cleaver | `games/dungeon` | [play](https://magixnvrsk.github.io/qwen4-games/games/dungeon/) |
| Iron Horse | `games/ironhorse` | [play](https://magixnvrsk.github.io/qwen4-games/games/ironhorse/) |
| Lakefish | `games/lakefish` | [play](https://magixnvrsk.github.io/qwen4-games/games/lakefish/) |
| Rapids | `games/rapids` | [play](https://magixnvrsk.github.io/qwen4-games/games/rapids/) |
| Skyhook | `games/skyhook` | [play](https://magixnvrsk.github.io/qwen4-games/games/skyhook/) |
| Magnet | `games/magnet` | [play](https://magixnvrsk.github.io/qwen4-games/games/magnet/) |

Each game folder also has a `NOTES.md`: the model's own notes from the improvement rounds.

## History

The git history keeps every improvement round for every game (`Round N (Qwen4): ...` commits), so you can see each game change over time.

## Run locally

The games load three.js as ES modules, so serve the folder rather than opening the file:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Licence

three.js is © three.js authors, MIT licence (`vendor/LICENSE`).
