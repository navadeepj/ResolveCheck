# Architecture

```text
Browser (React + Vite)
        | HTTPS, HTTP-only JWT cookie (credentials included)
Express API (Helmet, CORS, scoped rate limiters, Zod validation)
        |--> MongoDB (users, otpCodes, cases, documents, analyses, caseHistories)
        |--> Local Verified Media Storage (server/uploads + GET /api/files/:id ACL)
        |--> Deterministic Local Resolution Engine (analyzeText + localEvidenceClassifier + scoreEngine)
```

## Security & Data Boundaries

- **Verified Citizen Access:** Citizen case submission (`POST /api/cases`) and photo uploads (`POST /api/uploads`) enforce OTP-verified user accounts (`requireVerifiedUser`).
- **Case Scoping & Locking:** Every citizen case query is constrained by `req.auth.sub`. Citizens can edit or delete only while a request remains at `SUBMITTED`; once an official initiates review, citizen edits are locked (`409 CASE_LOCKED`).
- **Deterministic Resolution Scoring:** No external AI APIs (such as Gemini) are called. `analyzeText.js` evaluates issue-by-issue coverage from the official response, action taken, and updates; `scoreEngine.js` computes coverage (`RESOLVED = 1`, `PARTIALLY_RESOLVED = 0.5`, `UNRESOLVED / INSUFFICIENT_INFORMATION = 0`) and unified `resolutionFor`.
- **4-Level Lifecycle:** `SUBMITTED` → `UNDER_REVIEW` (Official Fact-Check) → `UNDER_PROCESS` (Field Progress Updates) → `COMPLETED` (Completed Track + After-Photos + Citizen Confirm/Dispute Verification).
