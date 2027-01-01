# ResolveCheck

An evidence-first civic grievance reporting, fact-checking, and resolution verification platform. Citizens register and sign in using verified Email or Phone OTP, upload validated problem photographs with a selected department, and track government officials through four stages (`Submitted` → `Under Review` → `Under Process` → `Completed`) until the Completed Track proof is posted and verified.

## Quick start (Local)

1. Copy `.env.example` to `server/.env` and provide `PORT`, `MONGO_URI`, `JWT_SECRET` (at least 32 characters), `CLIENT_URL`, and `NODE_ENV`. If your default DNS cannot resolve Atlas SRV records, set `MONGO_DNS_SERVER=8.8.8.8`.
2. Copy `client/.env.example` to `client/.env` and provide `VITE_API_URL` (`http://localhost:5000/api`).
3. Run `npm install` from the repository root.
4. Run `npm run dev`.

## Deployment (Vercel Frontend + Railway Backend)

### 1. Deploy Backend on Railway (`server/`)
- Connect the GitHub repository in Railway. Either leave the Root Directory as `.` (uses [railway.json](railway.json)) or set **Root Directory** to `server` (uses [server/railway.json](server/railway.json)).
- Mount a **Railway Volume** (e.g. at `/data/uploads`) so uploaded photographs persist across redeploys.
- Configure Railway environment variables:
  - `NODE_ENV=production`
  - `MONGO_URI=<your MongoDB Atlas connection string>`
  - `JWT_SECRET=<random 32+ character secret>`
  - `CLIENT_URL=https://<your-vercel-domain>.vercel.app` (supports comma-separated origins)
  - `ALLOW_VERCEL_PREVIEWS=true` (optional, allows `https://*.vercel.app` preview URLs)
  - `UPLOAD_DIR=/data/uploads` (matches your mounted Railway Volume)
  - `ADMIN_EMAIL=<initial official email>` and `ADMIN_PASSWORD=<strong password>` (then run `npm run seed` via Railway CLI/one-off command)
  - `OTP_WEBHOOK_URL=<your SMS/email webhook>` (or set `OTP_DEV_PREVIEW=true` temporarily for testing without a gateway)
- Healthcheck path: `/api/health`

### 2. Deploy Frontend on Vercel (`client/`)
- Import the GitHub repository in Vercel. Either set **Root Directory** to `client` (uses [client/vercel.json](client/vercel.json)) or leave it as `.` (uses [vercel.json](vercel.json)).
- Add the Vercel environment variable:
  - `VITE_API_URL=https://<your-railway-domain>.up.railway.app/api`
- Redeploy so Vite bakes the Railway API URL into the static bundle. Both `vercel.json` configs include SPA fallback rewrites so React Router routes resolve cleanly.

## Architecture

`Vercel (React/Vite client) → Railway (Express API) → MongoDB Atlas + Persistent Volume Storage`

- **Authentication:** Passwordless Email or Phone OTP verification (`POST /api/auth/otp/request`, `POST /api/auth/otp/verify`) plus password login for official accounts, backed by cross-site `SameSite=None; Secure` HTTP-only JWT cookies.
- **Validated Photograph Uploads:** `POST /api/uploads` decodes uploaded files, validates JPEG/PNG/WebP magic bytes and minimum image dimensions (`32×32` px), persists verified files to `UPLOAD_DIR` + `Document` records, and serves them with access-control checks via `GET /api/files/:id`.
- **4-Level Workflow & Fact-Check:** Officials inspect citizen photos, record fact-check verdicts (`PATCH /api/admin/cases/:id/fact-check`), advance stages across `SUBMITTED`, `UNDER_REVIEW`, `UNDER_PROCESS`, and `COMPLETED`, post interim updates, and publish the **Completed Track** (`POST /api/admin/cases/:id/response`) with completion photos.
- **Deterministic Local Resolution Engine (No External AI API):** Resolution issue breakdown, local evidence classification, and coverage percentages are computed strictly deterministically on the backend using `analyzeText.js`, `localEvidenceClassifier.js`, and `scoreEngine.js`—requiring zero external Gemini or LLM APIs.
- **Citizen Verification Loop:** Once marked `COMPLETED`, citizens inspect the Completed Track and after-photos and either confirm completion or dispute it (`POST /api/cases/:id/verify-completion`) to reopen review.
