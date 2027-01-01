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

Authentication uses JWTs in HTTP-only cookies. Analysis can use the optional server-side Gemini integration (`GEMINI_API_KEY` and `GEMINI_MODEL`) and falls back safely when Gemini is unavailable. The final resolution coverage is always calculated deterministically by the backend.

## Limits

Document storage integration and OCR remain planned. Authority evidence can be added at
`POST /api/admin/cases/:id/evidence` with URL metadata, or with a bounded base64
`content` data URL (`image/png`, `image/jpeg`, `application/pdf`, or `text/plain`).
Content is sent to Gemini as real multimodal input when configured and is never
persisted; uploads without content are recorded as `UNKNOWN` for later authority
correction at `PATCH /api/admin/cases/:id/evidence/:evidenceId/classification`.
Gemini credentials belong only in the server environment and must never be exposed through `VITE_*` variables.
