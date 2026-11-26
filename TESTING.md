# Verification record - November 27, 2026

## Verified locally

`npm test`: **28 passed, 0 failed, 0 skipped** on Node.js 24.16.0, Windows.

- Ten synthetic Hinglish text phrases: six complete orders, ambiguous Sharma, generic soap brand, conflicting `das ya bees`, and an unknown product. The expected unresolved fields remain unresolved. These are text-rule tests, not ten spoken-audio accuracy trials.
- Fresh keyless process startup and full HTTP flow: extract, no premature persistence, line-only correction, stale revision rejection, explicit review, explicit confirmation, duplicate-confirm idempotency, cross-session isolation, dispatch readback stage, explicit dispatch confirm, rejection of repeated dispatch and mismatched parties.
- A new server process on the same temporary SQLite database retains the confirmed order and dispatch.
- Actual FFmpeg/FFprobe decoding of synthetic MP3, M4A and OGG. Forty-six-second synthetic WAV splits into two chunks. A 601-second file is rejected. STT multipart upload, strict JSON extraction and TTS response wiring use a local mock HTTP provider. A simulated 503 preserves the original for retry. No paid model was called.
- The real private server also passed synthetic audio upload with a mock service: missing consent rejected; failed processing retained the server original; retry succeeded and deleted it; voice correction bypassed the extraction LLM and changed only one line; no order saved until review and confirmation; voice dispatch required a separate confirmation; the TTS endpoint returned audio.
- Numbers, invalid dates, missing fields, fuzzy suggestions without auto-selection, evidence grounding, bounded readback line length, ignored bargaining and CSV formula neutralization.

Browser interaction on the actual running SQLite app:

- Loaded the keyless home screen.
- Captured the first synthetic order; visible transcript and understood fields.
- Changed the first line from 10 to 8 cartons; second line stayed 5 cartons.
- Checked all values and confirmed; parchi displayed the saved SQLite record.
- Downloaded and inspected the real CSV: S01 = 8 carton, O02 = 5 carton, matching delivery date.
- Prepared and confirmed `ABC ka maal gaya, rickshaw se`; status became dispatched with today's IST date.
- Conflicting quantity and generic soap brand showed one yellow clarification; answering resolved only the selected field.
- Tested the 390 x 844 mobile breakpoint; the layout used one column and DOM scroll width equalled viewport width (no horizontal overflow).
- Hosted-build browser test: toggled light and dark, reloaded to verify persistence, transcribed the generated English audio sample locally, and confirmed the resulting ABC Traders order with 20 kg of sugar.
- Workspace update browser test: added a catalog item, matched it from a pasted transcript with speaker labels and timestamps, confirmed and dispatched the order, edited the item code, reloaded, and removed the item. The original parchi retained its item code. All six tabs fit on the mobile viewport.

## Not yet verified

- **Private voice provider and real-world recognition accuracy**: no API key was supplied. Private provider wiring was tested against a mock. The browser model was exercised with a generated sample. Live microphone capture and recognition in noisy shops or across regional accents remain unverified.
- Physical printer output. The A5 print stylesheet and parchi UI are implemented; a paper print was not made.
- BUSY import compatibility, direct integration, tax invoice validity, shop pilot outcomes and customer willingness to pay.
- Public/unlisted YouTube upload and competition submission. Preparing a video file does not create a YouTube URL.

## Verified on GitHub Actions

The [fresh checkout run](https://github.com/chetankukreja4/bol-ke-order-scaler-round-2/actions/runs/45885083884) for app commit `ea052a6` passed the clean Docker Compose build, keyless startup, order and dispatch flow, and SQLite persistence across a container restart.

The public demo uses browser storage and processes short audio locally. The private app uses SQLite.
