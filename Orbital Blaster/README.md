# Orbital Blaster

Zepp OS arcade prototype for Amazfit Balance 2 (480x480, round AMOLED).

## Build

Open this directory in the Zepp OS Simulator/Zepp Developer Tools, select an Amazfit Balance 2 480x480 target, and run the Mini Program.

## Prototype controls

- Rotate the digital crown to move the lower platform.
- The cannon fires automatically.
- Tap the left side of the screen to restart from MENU or GAME_OVER.
- Tap the right side while playing to pause.

The crown uses `onDigitalCrown` from `@zos/interaction` and falls back to touch when unsupported.
