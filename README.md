# UtaDoodle

**Draw a line. They sing it.**

A small singing sketchpad that runs in the browser. You draw lines on a board and cute
singers sing them: up is a high tone, down is a low tone, left to right is time.

There are **two boards** side by side, each with its own singer. Put one finger on each
board and the two singers sing together.

**Open it here: https://mice2600.github.io/utadoodle/**

It works on a computer and on a phone. On a phone you can use "Add to Home screen" in the
browser menu and it opens like a normal app, also without internet.

## How to use

1. Tap **Tap to start**, then draw a line on a board. The singer sings while you draw.
2. Tap a face under a board to change the singer of that board.
3. Use two fingers, one on each board, to make two singers sing at the same time.
4. Press **Play** to hear all lines together.
5. Try the **Demo** button to hear a ready song.

## What is inside

| Part | What you can do |
| --- | --- |
| Boards | 1 board (big) or 2 boards (two singers, two fingers). Switch at the top right. |
| Singers | Miku, Teto, Kitty, Robo, Kuma (deep bear), Air (soft ghost). Each has its own color and voice. |
| Words | Type what they sing: `la la la`, `mi ku`, `sa ku ra`, `do re mi fa so`... The height of the line picks the word, or every new line takes the next word. |
| Tone | **Free** slides smoothly. **Easy**, Major, Minor, Japan, Blues keep everything in tune. You can pick the key. |
| Band | Drums, Pop or Chill music behind the singers. 2, 4 or 8 bars. Speed from 60 to 180. |
| Effects | Vibrato, echo, hall, volume. |
| Save | Saves the song as a `.wav` sound file. |
| Share | Copies a link that has your whole drawing inside. |

Keys: `Space` play / stop, `Ctrl+Z` undo, `Ctrl+Y` redo, `1`-`6` singer of board 1,
`Shift`+`1`-`6` singer of board 2.

## How the voices are made

No recordings are used. The voices are made by math in the browser:

- Every note is a sum of sine waves (harmonics).
- The loudness of each harmonic follows the shape of a mouth (5 "formants"). Moving the formants
  makes the vowels a, i, u, e, o and the slide from a consonant into a vowel.
- Filtered noise makes sounds like k, t, s, sh, h.
- It runs in an AudioWorklet, so it keeps playing smoothly while you draw.

Files:

- `js/engine.js` - the singing engine (audio thread)
- `js/voices.js` - the voice recipe of every singer (easy to change or add new ones)
- `js/art.js` - the singer pictures (SVG)
- `js/app.js` - boards, drawing, playback, band, save and share
- `css/style.css`, `index.html` - the page
- `fonts/` - the Fredoka font (SIL Open Font License)

No build step and no libraries. To run it on your computer, open `index.html`, or start any
small web server in this folder.

## Fan project note

UtaDoodle is a free, non-commercial fan project. It is not made by, or connected with,
Crypton Future Media, TWINDRILL, Yamaha or anyone else.

- Hatsune Miku is © Crypton Future Media, INC.
- Kasane Teto is © TWINDRILL.
- The pictures are simple fan drawings made for this app.
- All voices are computer-made (formant synthesis). No official voice library, sample or
  artwork is used, so they do not sound exactly like the real singers.
