# Integration hand-off

- **Scope**: Frontend-only local demo; no backend, database, or Azure services are scaffolded by request.
- **Frontend**: workspace root (`C:\Users\KDT8\Documents\가계부`); `npm install`; `npm run dev`; build with `npm run build`.
- **Data seam**: `src/App.tsx` localStorage persistence (`moa-ledger-demo-v1`); data types and demo records in `src/types.ts`.
- **API routes**: none; follow-up backend contract should cover session/auth, ledgers/members, expenses/receipt upload, monthly summaries, budgets, and settlement.
- **Receipt handling**: client-side image preview/compression plus deterministic mock extraction; no external OCR or network upload.
- **Storage**: browser localStorage only; no migration tool or connection environment variables.
- **Services**: React + TypeScript frontend (Essential); Azure Functions, PostgreSQL, Blob Storage, real OCR and authentication (Enhancement/future integration).
- **Security note**: demo session is a local boolean and never stores or verifies passwords; not real authentication or authorization.
