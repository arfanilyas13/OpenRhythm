# OpenRhythm

An offline Android guitar audio analysis and five-lane rhythm chart editor, derived from Volt Notes. OpenRhythm is an independent project; no Guitar Voltage songs or precomputed charts are distributed.

## Features
- Local WAV analysis with estimated attacks, pitch, chords and sustain durations.
- Touch editing, timing adjustments, tempo grid, waveform navigation, variable-speed playback and A–B looping.
- Live tap recording, undo/redo, autosave and JSON import/export.
- No internet permission. Android 8+ and a recent Android System WebView required.

## Usage
Open an isolated guitar WAV (PCM 8/16/24/32-bit or float 32/64-bit, mono or stereo, 8–192 kHz, up to 256 MB and 30 minutes). Review the generated notes while listening. Use the edit controls to change lanes, start times and hold lengths. Export the chart and keep the original WAV for relinking. Automatic detection is approximate, especially for distortion, bends and dense passages. The current interface is Indonesian.

## Chart format
The existing `GuitarVoltage.NoteChart` version 1 identifier and `.gv.json` extension are retained for compatibility. Each `chart` row is `[startSeconds, laneIndex, absoluteEndSecondsOrZero, 0]`. Lanes 0–4 are green, red, yellow, blue and orange. Two rows with the same start time form a chord. Internal timing uses integer milliseconds. The editor enforces a 50 ms minimum attack separation, 80 ms minimum sustain and 25 ms guard before the next attack. Audio metadata does not include audio samples. Only one master difficulty is exported.

## Build and test
Use Python 3.11+, cryptography, Node.js 22+ and Java 17+ (for signature verification).

```sh
python -m pip install -r requirements.txt
node tests/logic.cjs
node tests/editor.cjs
python tools/build.py --unsigned
```

The unsigned APK is written to `build/candidate/`. For a local installable development build, create a private directory outside this repository and set `OR_SIGNING_DIR` to its absolute path. The first signed build generates a local development key and a certificate fingerprint. Keep the key private and retain it for updates. Never commit the key or generated fingerprint.

```sh
mkdir -p "$HOME/.openrhythm-signing"
chmod 700 "$HOME/.openrhythm-signing"
export OR_SIGNING_DIR="$HOME/.openrhythm-signing"
python tools/build.py
python tools/verify.py
python tools/check_release.py
java tests/Signed.java build/OpenRhythm-1.0.0.apk
```

The custom Python builder assembles Android framework classes and resources without Gradle. Tests cover synthetic audio, chart logic, simulated editor interactions and APK structure/signatures. Physical device behavior, audio latency and real-world transcription accuracy still need testing.

## Contributing
Report reproducible bugs or propose improvements via GitHub issues. Use original or appropriately licensed audio for test cases; do not upload copyrighted recordings or private signing material.

## License
MIT for project code. Bundled fonts retain their respective SIL Open Font Licenses in `app/src/main/assets/fonts/`.
