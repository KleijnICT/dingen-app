# Sounds

`complete.wav` is the sound a Dingen client plays when you check something
off: one soft strike of a small singing bowl, 0.9 seconds, mono, 44.1 kHz,
16 bit, with its peak at -12 dBFS. Every client ships this same file; when
and how it plays is in `spec/entities.md` §11.

## How it was made

It is original. `scripts/sounds/make.mjs` computes it from nothing but
arithmetic: a few sine waves with the uneven spacing of a bowl's tones, each
one doubled a few hertz apart so they shimmer, with a soft start and a decay
that ends in silence. No recording, no sample and no sound library is
involved, so there is nobody else's licence to mind. The file falls under
the licence of this repository, like the script.

```sh
node scripts/sounds/make.mjs                       # writes assets/sounds/complete.wav
node scripts/sounds/make.mjs --all some/folder     # every candidate, to compare
node scripts/sounds/make.mjs --check some/file.wav # length, level, fades and tones of a file
```

The script holds five candidates: `a` (a small high bowl, 1.4 s), `a-short`
(the same bowl with a shorter tail, 0.9 s: the one in use), `a-shorter`
(0.6 s), `b` (a deeper, warmer bowl) and `c` (a soft bell with a short
tail). `DEFAULT` in the script says which one becomes `complete.wav`. To
change the sound, change the script and run it again; a test in `apps/web`
fails when the file and the script no longer agree.

A client that needs another container (Ogg, AAC) converts this file when it
is built; the WAV stays the source.
