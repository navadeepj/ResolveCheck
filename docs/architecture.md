# Architecture

```text
Browser (React + Vite)
        | HTTPS, credentials included
Express API (Helmet, CORS, rate limit, Zod)
        | HTTP-only JWT session
MongoDB (users, cases, documents, analyses)
```

Every case query is constrained by the authenticated user ID. Analysis coverage is calculated in application code: `Resolved = 1`, `Partially resolved = 0.5`, all other states = `0`.

## Planned integration boundary

`analyzeText.js` is the conservative local fallback and its output is validated by `analysisSchema.js` before persistence. The score engine remains the source of truth. Document metadata is stored independently of the eventual upload provider; local metadata validation works without Cloudinary credentials.
