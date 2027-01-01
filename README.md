# ResolveCheck

An evidence-first civic grievance reporting, fact-checking, and resolution verification platform. Citizens register and sign in using verified Email or Phone OTP, upload validated problem photographs with a selected department, and track government officials through four stages (`Submitted` → `Under Review` → `Under Process` → `Completed`) until the Completed Track proof is posted and verified.

## Quick start

1. Copy `.env.example` to `server/.env` and provide `PORT`, `MONGO_URI`, `JWT_SECRET` (at least 32 characters), `CLIENT_URL`, and `NODE_ENV`. If your default DNS cannot resolve Atlas SRV records, set `MONGO_DNS_SERVER=8.8.8.8`.
2. Copy `client/.env.example` to `client/.env` and provide `VITE_API_URL`.
3. Run `npm install` from the repository root.
4. Run `npm run dev`.

## Architecture

`React/Vite client → Express API → MongoDB + Local Verified File Storage`

- **Authentication:** Passwordless Email or Phone OTP verification (`POST /api/auth/otp/request`, `POST /api/auth/otp/verify`) plus password login for official accounts, backed by HTTP-only JWT cookies. In development (`NODE_ENV !== 'production'`), OTP previews are logged on the server and returned in `devOtpPreview` unless `OTP_WEBHOOK_URL` is configured.
- **Validated Photograph Uploads:** `POST /api/uploads` decodes uploaded files, validates JPEG/PNG/WebP magic bytes and minimum image dimensions (`32×32` px), persists verified files to local storage + `Document` records, and serves them with access-control checks via `GET /api/files/:id`.
- **4-Level Workflow & Fact-Check:** Officials inspect citizen photos, record fact-check verdicts (`PATCH /api/admin/cases/:id/fact-check`), advance stages across `SUBMITTED`, `UNDER_REVIEW`, `UNDER_PROCESS`, and `COMPLETED`, post interim updates, and publish the **Completed Track** (`POST /api/admin/cases/:id/response`) with completion photos.
- **Deterministic Local Resolution Engine (No External AI API):** Resolution issue breakdown, local evidence classification, and coverage percentages are computed strictly deterministically on the backend using `analyzeText.js`, `localEvidenceClassifier.js`, and `scoreEngine.js`—requiring zero external Gemini or LLM APIs.
- **Citizen Verification Loop:** Once marked `COMPLETED`, citizens inspect the Completed Track and after-photos and either confirm completion or dispute it (`POST /api/cases/:id/verify-completion`) to reopen review.
