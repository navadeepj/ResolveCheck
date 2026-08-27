# ResolveCheck

An evidence-first civic grievance verifier. ResolveCheck compares a citizen's complaint with the government response, shows issue-by-issue coverage, and generates a neutral, editable follow-up.

## Quick start

1. Copy `.env.example` to `server/.env` and provide `PORT`, `MONGO_URI`, `JWT_SECRET` (at least 32 characters), `CLIENT_URL`, and `NODE_ENV`. If your default DNS cannot resolve Atlas SRV records, set `MONGO_DNS_SERVER=8.8.8.8`.
2. Copy `client/.env.example` to `client/.env` and provide `VITE_API_URL`.
3. Run `npm install` from the repository root.
4. Run `npm run dev`.

The web app and API URLs are controlled only by environment variables; no localhost or secret fallback is built into the application.

## Architecture

`React/Vite client → Express API → MongoDB`

Authentication uses JWTs in HTTP-only cookies. The current analysis service is deterministic and deliberately conservative, so no OpenAI, Anthropic, Gemini, or other AI API key is required. MongoDB and the JWT signing secret are the only server-side secrets required by the current implementation.

## Limits

Document storage integration and OCR remain planned. Phase 2 includes validated document metadata and schema-constrained analysis results without requiring Cloudinary credentials. If Cloudinary or a hosted AI provider is added later, its credentials must be introduced as server-only environment variables and never as `VITE_*` variables.
