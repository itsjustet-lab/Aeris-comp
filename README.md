# Companion project repair

Run `npm ci`, then configure GEMINI_API_KEY in server secrets (or copy .env.example to .env locally and fill it in). Run `npm run dev` for development. For deployment run `npm run build` followed by `npm start`; NODE_ENV=production and PORT are supported. Microphone access requires HTTPS or localhost.

Kindroid requires KINDROID_API_KEY and KINDROID_AI_ID; ElevenLabs requires ELEVENLABS_API_KEY. Embedded account credentials were removed. Rotate the keys that appeared in the original source.

Repairs: synchronized npm dependencies, environment loading, production port, single TTS route, voice readiness, microphone startup race, late microphone cancellation, socket cleanup, missing-key errors, upload filename validation, export exclusions. Existing UI and media preserved.

Validation: TypeScript, production build, mocked voice lifecycle regression tests and local production HTTP/WebSocket smoke tests. External provider credentials, billing, live microphone hardware, avatar generation, and provider responses are not verified. This is a repaired source package, not a deployed or client-certified release.

Model identifiers checked against Google's official model catalog on September 30, 2026: https://ai.google.dev/gemini-api/docs/models . Existing Live preview is retained and may be overridden with GEMINI_LIVE_MODEL.
