# Xbox Gamepad Controls

The shared bridge is loaded by all 21 standalone games from `shared/gamepad.js`. Dungeon, Ironhorse and Powder keep their native gameplay pollers, while the shared bridge handles their visible menus and screen navigation; this avoids duplicate or conflicting keyboard emulation during gameplay.

## Menu and screen navigation

- **D-pad / Left stick** — move focus between visible menu buttons and controls.
- **A** — activate the focused button or menu item.
- **B** — back, cancel, or close the current menu (the game's Escape action).
- **Start** — activate the focused item; during gameplay it also sends the game's pause shortcut.
- **View / Select** — toggle in-game menu focus on/off. Use it to open an option panel while playing, navigate it with the D-pad / left stick, then press Select again to return control to the game.
- Focus moves geometrically between visible controls and wraps at the edge of a menu.

The bridge uses visible HTML controls and clickable menu cards inside menu, dialog, pause, level-select, start, and result screens. It also adds a **← CATALOG** link to every game page. On the catalog page, the D-pad / left stick focuses a game card and **A** opens it. Keyboard, mouse and touch controls remain available.

## Standard Xbox layout

| Xbox control | Default action |
| --- | --- |
| A | Space / primary action |
| B | Escape / back |
| X | E |
| Y | Q |
| LB / RB | Shift |
| LT / RT | F / G |
| View / Back (Select) | Toggle in-game menu focus; no gameplay key is emitted |
| Start | Enter; also P while playing |
| Left-stick click (L3) | M / sound toggle where supported |
| Right-stick click (R3) | R / restart where supported |
| D-pad | Arrow keys |
| Left stick | Arrow keys + WASD (horizontal direction normalized for Powder and Firehawk) |
| Right stick | Mouse/pointer movement for games that use aiming |

In **Golf**, holding RT performs the pointer-down/hold/release sequence used to charge and shoot a putt. In **Skyhook**, holding RT holds the grappling action. The right stick positions the pointer for both games.

## Extended actions

Hold a modifier and press a face button to send an additional keyboard shortcut. The modifier's normal action is suppressed while the combination is held.

| Hold | A | B | X | Y |
| --- | --- | --- | --- | --- |
| LB | 1 | 2 | 3 | 4 |
| RB | 5 | 6 | 7 | 8 |
| LT | J | Z | B | I |
| RT | O | K | L | C |
| L3 | U | X | P | M |
| R3 | G | F | V | C |

These combinations expose number-key level/boon/tower selection and less common game actions without removing the standard face-button mappings. View/Select is reserved for the in-game menu-focus toggle and is no longer a chord modifier.

## Controller selection

The first controller that produces a fresh button press or moves a stick beyond the dead zone becomes active. This means menu navigation works even if the first input is only a stick movement. When a controller is first selected, only the button(s) that actually triggered selection are treated as new presses; other buttons already held on that controller cannot accidentally activate a menu item. It remains active until it disconnects; another connected controller cannot take over merely by pressing a button or moving a stick. After disconnect, the next controller must make a fresh input to become active.

## Browser requirements and test status

The browser must support the Gamepad API. In normal browser security contexts, serve the games over HTTPS or localhost. This repository change is statically validated by GitHub Actions; a physical Xbox controller and multiple-controller setup still need hands-on testing on the target browser/device.
