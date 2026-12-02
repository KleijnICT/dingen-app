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
node scripts/sounds/make.mjs --check some/file.wav # length, level, fades and tones of a file
```

To change the sound, change the numbers in the script and run it again; a
test in `apps/web` fails when the file and the script no longer agree.

## One file for every client

WAV is the one format that the web (Web Audio), Linux (GStreamer, PipeWire),
Android (`SoundPool`, a file in `res/raw`) and Apple (`AVAudioPlayer`,
system sounds) all play as it is, without a decoder to wait for, and at 79 kB
there is nothing to gain from compressing it. So there is one file and no
copies that could drift apart. A client copies `complete.wav` from here when
it is built; one that should ever need another container converts this file
then, and the WAV stays the source.
