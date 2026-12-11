# Security Audit & Hardening Report

Date: 2026-12-12 · Scope: `my-dash/` (React 18 + Vite + TS) and `my-dash-backend/` (Express 4 + TS, Mongoose 8). This app is **not** 100% secure; below is what was found, fixed, and remains.

## Technologies identified (verified in source)

| Layer | Actual stack |
|---|---|
| Frontend | React 18, Vite 6, React Router 7, TanStack Query 5, Tailwind 3, `fetch` + `credentials:"include"` (no Axios) |
| Backend | Express 4, TypeScript (CommonJS), hosted on Vercel (`vercel.json`, `@vercel/node`) |
| Database | MongoDB via Mongoose 8 (`mongodb` driver) |
| Auth | Custom JWT (`jsonwebtoken`) in **httpOnly cookie** `access_token`; bcryptjs (cost 10); approval-gated signup (`pending → approved/rejected`), roles `admin|user|demo`; Zod validation on signup only |
| Token revocation | `tokenVersion` claim checked against live DB user on every request |
| Rate limiting | Custom in-memory limiter (no Redis/external service) |
| File uploads | **None** (no multer/busboy/formidable anywhere) |

## Authentication & authorization architecture

- `authenticateToken` verifies HS256 JWT, loads user from DB (`User.findById(decoded.id).select('-password')`), rejects deleted users and `tokenVersion` mismatches, attaches `req.user`.
- `requireApproved` blocks pending/rejected; `requireAdmin` gates admin routes; `enforceUserOwnership` + `protectUserRouter` bind `userId/userID` in params/query/body to the token user for all protected mounts (`/api/v1…v15`).
- FE stores **only** the user id (`localStorage.userIdMydash`) for UX; no token in JS storage. `PrivateRoute`/`useAuth` are UX gates only — all real enforcement is server-side.
- Passwords: bcrypt hash (cost 10), min 8 chars + upper + number + special (Zod). Cookies: `httpOnly; Secure; SameSite=None` (required for cross-site Vercel deployment), maxAge from `JWT_EXPIRES_IN` (default 30d).
- CORS: explicit 5-origin allowlist with `credentials:true` (no wildcard).

## Findings and fixes

### Critical

| # | Issue | Affected | Status |
|---|---|---|---|
| C1 | `verifyToken` fell back to hardcoded secret `'default_secret'` when `JWT_SECRET` unset — forged tokens with that known secret + `tokenVersion 0` would authenticate as any user id | `auth/auth.services.ts` | **Fixed**: reject when secret unset; pin `algorithms:['HS256']`. Verified by runtime test (default-secret & HS512 tokens rejected). |
| C2 | Demo account password hardcoded in BE bootstrap fallback **and** published in FE source/bundle (`auth-form.tsx`, `PendingApproval.tsx`) — known credential for an approved account, auto-provisioned if env unset | `auth.bootstrap.ts`, FE auth form/pending page | **Fixed**: BE provisions demo only when `DEMO_PASSWORD` env is set (no fallback); new `POST /api/v2/user/demo-login` rate-limited endpoint signs in server-side; FE prefill/copy-boxes removed (grep: 0 literals in `src/` and built bundle). Runtime demo login needs deployed env — unverified here. |

### High

| # | Issue | Affected | Status |
|---|---|---|---|
| H1 | Password hashes returned by admin endpoints: `getDeletedUsers` (no projection) and `updateUserByID` response | `user/user.service.ts` | **Fixed**: `.select('-password')` on both. |
| H2 | Global error handler read `err.status` but `CustomError` sets `statusCode` → every auth/client error surfaced as **500 with internal message leaked** (Mongoose/parser details) | `src/app.ts` | **Fixed**: uses `statusCode \|\| status`; 5xx responses return generic message only. |
| H3 | No security headers (CSP, frame, nosniff, referrer, HSTS) | `src/app.ts` | **Fixed**: `middleware/securityMiddleware.ts` sets `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, CSP `default-src 'none'` (+inline style for status page), HSTS in production. Verified by runtime test. |
| H4 | CSRF: `SameSite=None` cookie sent cross-site; no origin validation on mutations | all cookie APIs | **Fixed (defense-in-depth)**: `csrfOriginGuard` rejects state-changing requests whose `Origin` is present and not in the CORS allowlist. Residual risk low: API is JSON-only (cross-site simple requests can't set `application/json` without preflight, which CORS blocks) and trusted origins are first-party frontends. Verified by runtime test. |
| H5 | NoSQL operator injection / mass assignment: several update endpoints pass raw `req.body` to Mongoose (`{"$set":…}`, dotted paths survive); body `userId` checks in middleware are top-level only | nav-items, projects, events, experience, job-tracker updates, mrdocz/mrwebz/mypurchases | **Fixed centrally**: `rejectOperatorKeys` rejects any `$`-prefixed or dotted key recursively in bodies and nested objects in query strings for all `/api` routes. Verified by runtime test. Per-module field allowlists already existed for skills/bookmarks/ideas. Note: guards stop operator keys; own-record field integrity still relies on Mongoose strict schema + service `{_id, userId}` filters. |
| H6 | Sign-out did not revoke tokens (cookie clear only) — stolen token valid until expiry (≤30d) | `auth.signout.ts` | **Fixed**: signout now requires auth and bumps `tokenVersion`, revoking all outstanding tokens for that user (all devices). Implemented, build-verified; runtime needs DB — unverified. |
| H7 | Rate limiting was IP-only (25/15min shared) and `req.ip` was the proxy IP (no `trust proxy`) — all users behind Vercel shared one bucket (collective lockout) while per-account stuffing could rotate IPs | `rateLimiter.ts`, `auth.routes.ts`, `app.ts` | **Fixed**: `trust proxy = 1`; signin limiter keyed `IP + email` (15/15min), signup/demo IP-based. Verified by runtime test. Still **in-memory per instance** — on multi-instance/serverless deployments limits are per-instance; move to a shared store (e.g. Redis/Upstash) if scaled out. |

### Medium

| # | Issue | Status |
|---|---|---|
| M1 | Job-tracker `?limit=` unbounded (`limit=1000000`, negatives) | **Fixed**: clamped `page ≥ 1`, `1 ≤ limit ≤ 1000`. |
| M2 | Express JSON body had no explicit limit (library default 100kb) | **Fixed**: explicit `1mb`. |
| M3 | `morgan('dev')` in production | **Fixed**: `combined` in production. |
| M4 | Stored `javascript:`/non-http hrefs rendered clickable (legacy projects/bookmarks links) | **Fixed**: BE validates http(s) on bookmarks/projects create+update; FE renders links only for http(s) URLs (`isSafeHttpUrl` in Projects, guard in BookmarkCard). |
| M5 | Global shared modules `mrdocz/mrwebz/mypurchases` have **no ownership**: any approved user can read/update/delete everyone's records (by design for sister apps sharing the backend; `dutyTime` is admin-only) | **Remaining (accepted risk)**: one compromised low-privilege account can destroy those collections. Operator guard (H5) limits payload abuse but not authorized API misuse. Fix requires per-app authorization design with sister-app owners. |
| M6 | Unbounded full-collection reads in most modules (only jobs paginates) — memory/DoS as data grows | **Remaining**: personal scale today; add pagination (`limit` clamp) when collections grow. |
| M7 | Stored-XSS surface: `react-quill` renders stored HTML unsanitized (own-user notes ⇒ mostly self-XSS; FIXME if content is ever shared). No `dangerouslySetInnerHTML` in app code; all `target="_blank"` links have `rel="noopener noreferrer"` | **Remaining**: sanitize on save or render (e.g. DOMPurify) if notepad/idea content is ever displayed to other users. |
| M8 | Dependency vulnerabilities (`npm audit`): BE 49 (10 critical, 15 high — largely transitive via `firebase-admin`/`axios` chains), FE 31 (3 critical, 18 high) | **Remaining**: run reviewed `npm audit fix` (non-breaking) in a maintenance window and re-run builds/tests; do not blind-audit-fix. Unused FE `firebase` dep should be removed with lockfile regeneration. |
| M9 | No password-reset flow implemented (FE link hidden); no email verification | **Remaining** (feature gap, not a vuln): if added, tokens must be single-use, expiring, hashed at rest, rate-limited. |

### Low / informational

- Sign-in reveals “account deactivated” for deleted users and skips bcrypt compare when user is missing (minor enumeration/timing). Generic invalid-credentials message otherwise.
- `useAuth` defaults missing `role→user`, `status→approved` client-side (fail-open display only; server enforces).
- Responses include `__v`/timestamps (no sensitive fields in feature modules; user endpoints now exclude `password`).
- Controllers in user-scoped modules trust client `userId` *existence* checks; identity equality is enforced by mount middleware — defense relies on mount order (documented in code). Service-layer `{_id, userId}` filters are the second line and are present.
- `.env` files exist locally but are **not tracked** in either git repo (`git ls-files` verified; `.gitignore` covers FE). `.env.example` lists names only. No secrets found in source (pattern scan); never print/commit values.
- No file-upload surface exists — nothing to harden there.

## Security tests executed

No test framework exists in either repo (`npm test` is a failing placeholder). Focused runtime tests were run against the compiled backend middleware (`node`, fake req/res) — **10/10 passed**:

1. Security headers present on responses.
2. CSRF guard: untrusted-origin POST → 403; trusted origin, GET, and origin-less requests pass.
3. Operator guard: `{"$set":…}`, dotted keys, nested arrays → 400; normal bodies pass; nested query objects → 400.
4. Rate limiter: per-(IP+email) buckets, 429 after limit, other account unaffected.
5. JWT: token signed with the old hardcoded fallback secret rejected; HS512 token rejected (alg pinned); valid HS256 accepted; all tokens rejected when `JWT_SECRET` unset.

Also verified: both apps build (`tsc` BE, `tsc+vite` FE); FE lint 0 errors; demo-password literal absent from FE `src/` and built bundle; `default_secret` absent from BE `dist/`.

**Implemented but unverified** (need a running DB/session): demo-login end-to-end, signout token revocation, ownership enforcement against a live two-user database, admin endpoints. **Verified fixes**: C1, H1–H5 (guard logic), H7 (limiter/trust-proxy config + logic), M1–M4.

## Remaining risks (summary)

1. Dependency vulnerabilities (M8) — largest residual exposure; schedule reviewed upgrades.
2. Shared global collections with no per-record ownership (M5).
3. In-memory rate limiting is per-instance on serverless (H7).
4. Quill stored-HTML rendering unsanitized (M7); 30-day token lifetime is long — consider shortening `JWT_EXPIRES_IN`.
5. No password reset / email verification (M9); demo account remains a public shared account by design (now env-gated server-side).

## Required manual deployment configurations

- `JWT_SECRET`: strong random secret (≥32 chars) — **required**; server now refuses to verify tokens without it. Rotate it (invalidates all sessions).
- `DEMO_PASSWORD` (and optionally `DEMO_EMAIL`): required for demo provisioning/login; use a random value, **not** the previously published one, and rotate the demo account password.
- `DATABASE_URL`: least-privilege MongoDB user; enable TLS (Atlas default).
- `NODE_ENV=production` in prod (enables HSTS + combined logs).
- Confirm Vercel env vars include `PORT` handling as-is (Vercel injects), `ADMIN_EMAIL` (bootstrap), `SECRET_SITE` (scheduler only).
- After deploy: smoke-test sign-in/out, demo login, and one cross-user 403 (tamper `userIdMydash`/API param).
