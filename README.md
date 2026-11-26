# Bol-ke-Order

Speak. Check. Confirm. A fresh Scaler Round 2 prototype for Indian wholesale counters, built November 27, 2026.

One flow: capture an order, check its transcript and catalog matches, clarify one detail at a time, confirm, print a parchi or download a CSV review sheet, then confirm dispatch. No dues, payments, inventory or direct billing integration.

[Open the public sample](https://bol-ke-order-scaler-2026.chetankukraja-ck.chatgpt.site). Use fictional orders only. The hosted version uses browser storage and can transcribe short microphone recordings on the device. The Docker app below uses SQLite. The theme switch follows your system preference until you choose a theme.

The workspace has six pages: **New order**, **Review**, **Orders**, **Dispatch**, **Items** and **Add item**. Every page is reachable from the navigation.

- In **New order**, paste plain text from Samsung, another phone, or a transcription tool. The browser demo and keyless app use rules for short orders with a party, quantity and unit before each item, and a delivery date. Multiple speaker lines are supported, but free-form transcripts may need corrections. Private mode with a configured provider uses the same extraction as uploaded audio after you confirm permission.
- In **Items**, search by name, code or alias. Open **Add item** for new items or **Edit** to update or remove an existing item. New drafts use the current catalog. Existing drafts and confirmed orders retain the catalog details they started with. Catalog edits are scoped to this browser on the demo and to the current browser session in the private SQLite app.

## Start with no keys

Install Docker with Compose, then run in this directory:

```sh
docker compose up --build -d --wait
```

Open http://localhost:3000. No account, API key, npm install or database setup is required. The default screen clearly says **Sample / demo mode**. Select a synthetic example and press **Try sample order**. This deterministic text grammar does not pretend to transcribe audio. Public mode rejects real uploads and arbitrary order text.

Stop with `docker compose down`. Confirmed orders remain in the named SQLite volume. To intentionally erase that local demo database, use `docker compose down -v`.

Without Docker: Node.js 24 or later, `npm start`. Node's built-in SQLite is used. Install FFmpeg and FFprobe on PATH for real audio; both are included in the Docker image. There are no third-party npm runtime dependencies.

## Real voice in a trusted local/private setup

Copy `.env.example` to `.env`, set `PUBLIC_DEMO=false` and `OPENAI_API_KEY`, then run `docker compose up --build -d`. All model names and the OpenAI-compatible base URL are configurable. Never commit `.env`. Supply keys only to the server; there is no browser key field. A live mode badge indicates configuration, not proven recognition accuracy.

Configured pipeline:

1. Hold **Order bolo**, release to finish; Space or Enter also work. Or upload M4A, OGG, MP3 (also WAV, WebM, MP4), maximum 25 MB and 10 minutes. Microphone needs HTTPS or localhost.
2. Explicitly confirm consent. Customer call recording requires the customer's consent. Audio is sent to the configured STT service only in private live mode.
3. FFprobe validates decoded duration. FFmpeg converts to mono 16 kHz WAV and splits into sequential 45-second chunks. A background job and polling avoid one long browser request. Provider timeout is 90 seconds per chunk.
4. STT returns a visible transcript. The LLM only extracts a strict JSON object with party, item, quantity-as-heard, unit, date-as-heard and evidence. It has no tools and cannot save or dispatch.
5. Shared normal code converts supported numbers, validates dates in Asia/Kolkata, matches against 20 sample items and 5 parties, and asks one missing detail at a time. Similar parties and generic brands remain unresolved. Fuzzy matching only ranks up to three suggestions; it never silently selects a fuzzy match.
6. Readbacks use short individual lines for the party, every item with quantity and unit, and delivery date. The screen shows heard and understood values together. Unknown items are yellow with **Pakka nahi hoon**. Private live mode uses configured TTS; sample mode uses the device's speech synthesis if available. Both are disclosed as generated voice.
7. Use **Correct** on a line, then say or type `nahi, aath carton`. Only that line changes; review is invalidated. Check every value, tick the review box, then tap **Haan, pakka** or record exactly `haan, pakka`. Orders enter SQLite only after confirmation. Draft revision checks prevent stale confirmations; repeated confirms are idempotent.
8. Print the A5 parchi or download CSV with `party,item_code,quantity,unit,date`. This is a review sheet for manual billing entry. **BUSY import compatibility is not tested or claimed.** The parchi is not a tax invoice.
9. Select a saved order and speak `ABC ka maal gaya, rickshaw se`. The app reads back party, mode and today's IST date. A second confirmation records dispatch. A mismatched party or repeat dispatch is rejected.

Voice answers, corrections and dispatch updates use STT followed by deterministic rules. They do not pass through the order-extraction LLM. The eight-second silence prompt is shown once per recording. Noise detection is an energy heuristic; text is used for that prompt to avoid recording the assistant's own speech.

## Public URL vs Docker app

The hosted public sample uses the same deterministic rules and stores confirmed orders in the browser. Use **Order bolo** to start and stop a microphone recording (20 seconds max), **Try a spoken sample** to transcribe a generated recording, or **Try sample order** to skip speech. First use downloads the pinned Transformers.js runtime and quantized multilingual Whisper Tiny model (roughly 60 MB). Audio is decoded and transcribed locally in a browser worker. The demo does not upload recordings or send transcripts to a model service. Microphone permission, WebAssembly, and support for the recorded audio format vary by browser. A supported local system voice is required for spoken readback. Customer call uploads are available in the private app. `node build-demo.mjs` builds the static demo in `dist/`.

The Docker app is the full server implementation with SQLite and configurable STT / JSON extraction / TTS. Default Compose binds only to 127.0.0.1. Do not expose private mode on the public internet: this no-login prototype has device-session isolation, not production authentication, authorization, abuse prevention or encrypted storage.

## Retry, retention and deletion

- Original device audio is retained in IndexedDB before upload. A network or provider failure leaves it available for playback, retry or deletion. The device recording expires after 24 hours when the app is next opened; closing the page does not run a background cleanup.
- Successful processing deletes the server audio. Failed server audio expires after `AUDIO_RETENTION_HOURS` (default 24), plus the one-minute cleanup interval while the server runs, or on the next startup. Retention is not a backup guarantee.
- Temporary transcoding chunks are removed in a `finally` block. A hard process crash may leave OS temporary files; use ephemeral/container storage and an OS cleanup policy before a real pilot.
- In-memory drafts and job metadata expire after one hour. A retained original can be uploaded again. Retrying reprocesses all chunks; no partial-transcript recovery or automatic guesswork is used.
- SQLite orders expire after `ORDER_RETENTION_DAYS` (default 7), plus cleanup interval. Browser-only public sample orders stay on that device until **Clear my demo data**. Clearing also deletes that session's device/server recording where the job remains accessible.
- No real customer audio, phone numbers, invoices, secrets or shop data belong in this repository or public demo. All parties and examples are synthetic.

## Verify

```sh
npm test
# With a keyless app already running:
node test/smoke.mjs
```

The tests cover the 10 included Hinglish text phrases, number alternatives, missing fields, ambiguous party/brand, unknown-item suggestions, line-only correction, evidence grounding, short readback turns, dates, CSV formula safety and dispatch. Smoke tests verify no premature save, revision checks, repeat confirmation, session isolation, SQLite persistence and dispatch confirmation. See `TESTING.md` for the actual verification record and limits.

GitHub Actions builds from a fresh checkout with no keys, boots Compose with `--wait`, runs the full smoke test, restarts the container and verifies persisted order/dispatch. A workflow file is not evidence of a successful run; inspect the actual run before submission.

## Limitations and pilot plan

- The keyless grammar supports the supplied patterns, not arbitrary conversations. It needs quantity + unit before the item. It can miss a spoken line; staff must compare the whole transcript with the order. There is no completeness or accuracy guarantee.
- Supported number vocabulary is bounded; alternatives such as `das ya bees` remain uncertain. Acoustic uncertainty is not reliably measurable from a text transcript. No Delhi/Haryana/Punjabi-accent or noisy-shop accuracy claim has been validated.
- Brand, pack size, SKU variants and party nicknames must be configured for the actual shop. The sample is not a real inventory. There is no unit conversion or price math.
- Forty-five-second chunks may split an item or a correction. Long calls, overlapping voices, corrections across chunks and contradictory speakers need human review. STT/LLM output may omit or invent details despite guardrails.
- Live provider cost, latency, availability and retention policies depend on the configured provider. No guaranteed cost or response time is claimed. If it fails, retry or use typed review. Do not silently switch to fake transcription.
- Current OpenAI-compatible API adapters are implemented from official documentation, but real paid service calls require keys and must be tested before a shop pilot. Mock-provider tests verify wiring, not model accuracy.
- Begin with the wholesaler who agreed to test; observe real orders with consent. Then invite two reachable shops. Measure call-to-confirm time, corrections, returned/re-dispatched orders, adoption and per-order voice cost against their existing baseline. The supplied interview describes about 20 calls/day; it is one interview, not market proof. Targets are hypotheses, not results.

## Dependencies and sources

Node.js 24, built-in SQLite, FFmpeg/FFprobe and a modern browser. Optional hosted services: OpenAI-compatible STT, Chat Completions structured JSON extraction, and TTS. Models default to `gpt-transcribe`, `gpt-4o-mini`, `gpt-4o-mini-tts`; configure alternatives if your account or provider differs. API contracts checked against [speech-to-text](https://developers.openai.com/api/docs/guides/speech-to-text), [structured output](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=chat), and [text-to-speech](https://developers.openai.com/api/docs/guides/text-to-speech). Model availability can change.

## Submission

Deadline from the supplied Scaler screenshot: **November 30, 2026, 11:59 PM**; the screenshot does not state a timezone, so verify it in the competition portal. Required: public GitHub repository with Docker Compose and keyless startup, readable pitch PDF, and public/unlisted YouTube demo no longer than three minutes. Live link optional. Do not submit until the actual repository, Docker check, PDF and YouTube URL are verified. Competition entry is not submitted by this project.
