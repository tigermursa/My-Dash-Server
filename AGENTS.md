# My Dash — Agent Instructions

Personal productivity dashboard. Two sibling repos:

| App | Path (relative to this file's parent dir) | Stack |
|---|---|---|
| Frontend | `../my-dash/` | React 18 + Vite 6 + TS + React Router 7 + TanStack Query 5 + Tailwind 3 |
| Backend | `./` (this repo) | Express 4 + TypeScript (CommonJS) + Mongoose 8 / MongoDB + Zod + JWT cookie auth |

Docs: [PROJECT_CONTEXT](docs/PROJECT_CONTEXT.md) · [FRONTEND_REFERENCE](docs/FRONTEND_REFERENCE.md) · [BACKEND_API_REFERENCE](docs/BACKEND_API_REFERENCE.md)

## Commands

```bash
# Backend (this repo)
npm run dev     # ts-node-dev src/server.ts
npm run build   # tsc -> dist/
npm start       # node dist/server.js
npm run lint    # eslint src

# Frontend (../my-dash)
npm run dev     # vite
npm run build   # tsc -b && vite build
npm run lint    # eslint .
```

No test suite in either repo (`npm test` is a stub that exits 1 on backend).

## Architecture in one line

Frontend `fetch(credentials:"include")` → Express (`src/app.ts`) → auth middleware chain → module controller → service → Mongoose model → MongoDB. Auth: httpOnly `access_token` JWT cookie; new users are `pending` until an admin approves them.

Feature modules live in `src/app/modules/<name>/` (backend) with `*.route(s).ts`, `*.controller.ts`, `*.service(s).ts`, `*.model.ts`, `*.interface.ts`. Frontend data layer is `src/lib/<name>Api.ts` (one per backend module), pages in `src/pages/` + `src/FixedPages/Page1..15.tsx`.

## Permanent rules

1. Always read this file before starting a task.
2. Understand the existing implementation before modifying anything.
3. Follow existing architecture and coding patterns.
4. Do not create duplicate APIs or components unnecessarily.
5. Reuse existing types, utilities, and services.
6. Avoid unnecessary dependencies.
7. Never invent routes, APIs, types, or database fields.
8. Check frontend/backend compatibility before changing API contracts.
9. After completing a task, update relevant documentation.
10. Keep documentation accurate and concise.

## Gotchas (verified in source)

- **Versioned mounts are inconsistent**: `/api/v1/nav-items`, `/api/v2/user|admin`, `/api/v3/plan` … `/api/v14/taka`. Do not "fix" without updating the matching `src/lib/*Api.ts`.
- **Response shapes differ per module** (5 families, details in BACKEND_API_REFERENCE). Never assume `{success,data}` everywhere.
- **Backend error-status bug**: inline error handler in `src/app.ts` reads `err.status`, but `CustomError` sets `statusCode` → most auth errors surface as 500. `src/app/middleware/errorHandler.ts` is unused.
- **`mrdocz`/`mrwebz`/`mypurchases`/`dutyTime` have no consumer in `../my-dash`** — they serve sister apps (CORS allowlist). Their data is **not user-scoped**.
- Security hardening lives in `docs/SECURITY_AUDIT.md` (headers/CSRF/operator-key guards in `src/app/middleware/securityMiddleware.ts`, mounted in `app.ts` before routes — do not remove; `verifyToken` must never fall back to a default secret; signout bumps `tokenVersion`).
- Frontend base URL is the single env var `VITE_BASE_URL` (must already include host; lib files append `/api/vN/...`). Backend env names only are listed in PROJECT_CONTEXT — never commit secret values.
- Known dead code is catalogued in the reference docs (e.g. frontend `PageHandler`, `contexts/AuthProvider.tsx`; backend `dutyTime/scheduler.ts`, `dailyNotifier.ts`). Don't build on it without checking.

## Workflow for every task

1. Read this file. 2. Read only the relevant doc section. 3. Inspect related source. 4. Understand dependencies/data flow. 5. Implement. 6. Verify (build/lint). 7. Update affected docs.
