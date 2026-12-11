# Firmware (`claude/design-firmware`)

The site as the printer's own screen: the most playful with words, the least with pictures. It
boots, then gives you a desktop of windows on a CRT.

## What is on the page

- **The boot.** Firmware lines typed out (any key or click skips; reduced motion skips it).
- **LAYERWISE.EXE**: the headline, the subtitle, Open a part, Choose a file, and Watch me choose,
  which brings the terminal forward and types `orient` into it.
- **VIEW.3D**: a showpiece turning in characters, drawn by a small rasteriser with a depth buffer
  (`ascii.ts`); drag it to turn it; ← → to change part; ORIENT to run the engine and see it turn to
  my pick.
- **TERMINAL**: a real prompt with history (↑ ↓). `help`, `parts`, `show <n>`, `orient [n]`
  (runs the engine on this computer and prints what it tried, the support and height before and
  after, and the reasons), `open [n]` (the part in the tool via #make=), `clear`, `lang`,
  `screen <phosphor|amber|lcd>`, and the printer's own codes: `G28` (windows back home), `M84`
  (motors off: nothing moves by itself), `M17`, `M115`, `M300` (a beep).
- **README.TXT**: privacy, what you take to the printer, the three ways in.
- Every window drags by its title bar and comes to the front when touched; on phones they stack.
- The status line shows only true things: the engine's state, the showpieces built, the frame
  rate the ASCII view gets on this device, the time.

## Screens

`?v=phosphor` (green, scanlines, glow, a faint flicker) · `?v=amber` · `?v=lcd` (the blue and
white 128×64 panel of a hobby printer, its pixel grid, no glow).

## Files

`apps/web/src/firmware/` (FirmwareLanding, Window, AsciiScreen, ascii, variant),
`apps/web/src/styles/firmware.css`. No WebGL at all.

## Status

Done: boot, four windows, the terminal's commands, three screens, phones. Left: tab completion.
