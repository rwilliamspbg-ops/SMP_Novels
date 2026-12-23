SMP_Novels — Demo Soundtrack (original procedural audio)
=========================================================

Location: artifacts/demo/audio/
Generated: 2026-12-22 (PST)
Content: cinematic cyber/tech thriller cue for prologue, chapter 1, and practice labs.

Files
-----
prologue.wav           30.000000 s   48000 Hz  2 ch (stereo)  pcm_s16le  16-bit
chapter1.wav           45.000000 s   48000 Hz  2 ch (stereo)  pcm_s16le  16-bit
labs.wav               30.000000 s   48000 Hz  2 ch (stereo)  pcm_s16le  16-bit
demo_soundtrack.wav   104.000000 s   48000 Hz  2 ch (stereo)  pcm_s16le  16-bit
                     (30 + 45 + 30 s minus 2 x 0.5 s crossfades)

Measured levels (ffmpeg ebur128 + volumedetect, 48 kHz)
-------------------------------------------------------
file                 integrated     true peak    sample peak
prologue.wav         -12.8 LUFS     -1.5 dBTP    -1.46 dBFS
chapter1.wav         -14.9 LUFS     -1.5 dBTP    -1.45 dBFS
labs.wav             -13.8 LUFS     -1.5 dBTP    -1.47 dBFS
demo_soundtrack.wav  -13.8 LUFS     -1.5 dBTP    -1.45 dBFS

No clipping: 0 samples at or above full scale on every file; all true peaks are
at or below -1.5 dBTP. Every file starts and ends at digital zero (0.6 s fades).
No silent gaps longer than 0.4 s at -60 dBFS were detected.

Section notes
-------------
Prologue — 0:00-0:30 (open, mysterious, cyber-ambient)
  * Low A1 (55 Hz) sub drone with a slow 0.07 Hz tremolo, plus 110 Hz and
    164.8 Hz layers; soft sub pulses on beats 1 and 3.
  * Sparse glassy bell arpeggio: one note per bar through an Am-F-C-G loop,
    with answer notes every fourth bar and a low airy pad from bar 0.
  * Noise/steam: 9 s rising swell at the head, 8 s falling swell at the tail,
    continuous 700-3800 Hz air with slow LFO; distant shimmer bells at 6 s and
    21 s.
  * 0.6 s fade-in/fade-out. Tempo reference 90 BPM.

Chapter 1 — 0:00-0:45 (tense, mechanical, industrial thriller)
  * Driving eighth-note bass (root/fifth/octave) from the start; glass arpeggio
    in eighths and mechanical 16th-note ticks enter at bar 2 (5.33 s).
  * Kick enters bar 8 (21.33 s); extra offbeat kick from bar 12 (32.0 s).
  * Metallic clanks at 21.33, 32.0, 38.67 and 42.67 s.
  * 8 s noise riser (34.67-42.67 s) into an impact/low boom at 42.67 s
    (bar 16), then sparse tail ticks to the end.
  * 0.6 s fade-in/fade-out.

Labs — 0:00-0:30 (brighter, cleaner, UI/tech)
  * Airy pads per bar; bright 16th-note UI arpeggio in a high register with a
    0.28 s stereo delay send; light 8th-note ticks; sparkle bells every two bars.
  * Rising 8-note UI run across bars 8-11 (21.33-29.33 s); final chord
    ring-out at bar 10 (26.67 s).
  * 0.6 s fade-in/fade-out.

demo_soundtrack.wav
-------------------
The three sections joined with 0.5 s linear crossfades at
29.5-30.0 s and 74.0-74.5 s, with 0.6 s fades at the outer ends. Joins are
crossfaded, not butt-spliced; internal level dips are musical entrances
(sparse chapter-1 opening and labs opening), not dropouts.

demo-bed.wav / final film
------------------------
`demo-bed.wav` is the current build: 90.280000 s, 48 kHz/16-bit stereo, peak
-1.5 dBFS, built by `artifacts/demo/build-audio-bed.sh` from the three cues at
the film's section boundaries: prologue 0-21.36, chapter1 0-20.54 (+4 dB),
chapter1 20.54-30.29 (+1 dB), labs 0-20.60, and labs 11.97-30.00. It is muxed
with the silent `demo-film.webm` into `demo-novel-audio.mp4` (H.264/AAC,
90.280 s). Per-section levels: prologue mean -15.3 dB, chapter1-a -19.2 dB,
chapter1-b -17.4 dB, labs-free -17.8 dB, labs-blank -17.0 dB; full-scale peak
-1.5 dBFS. Re-run `render-demo.sh` after re-recording; the builder trims the
final segment to the WebM duration.

Production and verification
--------------------------
* Original synthesis only (numpy/scipy): additive inharmonic "glass" bells,
  sawtooth bass with sub layer, filtered noise/steam, metallic ticks and clanks,
  detuned pads, multi-tap delay. No copyrighted samples and no AI music services.
* No local TTS was installed (espeak/espeak-ng/Piper/festival absent), so the
  soundtrack is instrumental only.
* Signal chain per section: mix -> 0.6 s fades -> 4x oversampled look-ahead
  true-peak limiter (-1.3 dB) -> normalize to 0.845 oversampled peak
  (-1.46 dBFS sample peak) -> 16-bit PCM. demo_soundtrack.wav uses the same
  chain after 0.5 s crossfades plus a second true-peak pass.
* Verify with:
    ffprobe -v error -show_entries stream=codec_name,sample_rate,channels,\
bits_per_sample,duration -of default=noprint_wrappers=1 <file>.wav
    ffmpeg -i <file>.wav -af ebur128=peak=true -f null -
* All files: 48 kHz, 16-bit, stereo, pcm_s16le; exact durations to the sample;
  0 clipped samples; starts/ends at digital zero.

No app content, manifests, or audio cues were modified. The Sandbox success-label
fix and the demo script/README live in the working tree.