# My Dash — Project Context

Verified from source on 2026-12-12. Paths are relative to each app root. Frontend root = sibling repo `../my-dash/`; backend root = this repo. Anything not inspectable is marked **unverified**.

## 1. Overview

Personal productivity dashboard ("My Dash"): task planning (todo/week/month/year), notepad & ideas (rich text), skills, job applications, bookmarks, date events, experience, projects, plus an admin approval workflow for new accounts. The backend also hosts three sibling-app feature sets (documents, websites, purchases, duty schedule) that the My Dash frontend does **not** consume.

Each app is its own package/repo-folder with its own `package.json`, TS config, lockfile, and Vercel project (backend: `vercel.json` builds `src/server.ts` via `@vercel/node`, all paths → server, plus cron `POST /update-schedule` weekly — see §8; frontend: SPA rewrite to `index.html`). There are **no shared types between repos** — contracts are duplicated by hand (see BACKEND_API_REFERENCE §8).

## 2. Technology stack

| Layer | Frontend (`../my-dash`) | Backend (this repo) |
|---|---|---|
| Language | TypeScript ~5.6 | TypeScript ^5.7, `strict:true`, CommonJS, target es2016 |
| Framework | React 18.3, Vite 6, React Router 7 (`createBrowserRouter`) | Express 4.21 |
| Server data | TanStack React Query 5 (default `QueryClient`, no global defaults) | — |
| DB | — | MongoDB via Mongoose 8.8 (`mongodb` driver also present) |
| Auth | httpOnly cookie set by server; `js-cookie` only removes it on logout | `jsonwebtoken` + `bcryptjs`, cookie `access_token` |
| Validation | `react-hook-form` 7 (in forms); manual `useState` elsewhere | Zod 3 (signup only); manual checks + Mongoose schema rules elsewhere |
| Styling | Tailwind 3.4 (`darkMode:"class"`), CSS vars for primary color, per-component CSS files | — |
| UI extras | framer-motion, recharts, react-quill, react-calendar, @iconify/react, react-icons, react-toastify | morgan (logging), cors, cookie-parser, dotenv |
| Cron/scheduling | — | `node-cron` + `node-schedule` exist but only in orphaned files (§8) |
| Unused deps | `firebase` (zero imports in `src/`) | `firebase-admin`, `build`, `run`, `date-fns` (scheduler only), `axios` (scheduler only) |

## 3. Architecture & data flow

```
Browser (my-dash SPA)
  └─ src/lib/*Api.ts  fetch(`${VITE_BASE_URL}/api/vN/<module>/...`, {credentials:"include"})
       └─ Express src/app.ts
            ├─ public:        /api/v2/user/* (auth+user routers), /api/v2/admin/* (admin router, self-guards)
            ├─ user scope:    [authenticateToken, requireApproved, enforceUserOwnership] + protectUserRouter
            │                 /api/v1/nav-items, v3/plan, v4/notepad, v5/skills, v6/jobs, v7/bookmarks,
            │                 v8/events, v9/experience, v10/project, v12/docs, v13/webs, v14/taka
            └─ admin scope:   [authenticateToken, requireAdmin]  /api/v11/office (dutyTime)
                 └─ module routes → controller → service → Mongoose model → MongoDB
```

- Entry: backend `src/server.ts` connects Mongoose (`DATABASE_URL`) → runs `bootstrapAuth()` → `app.listen(PORT)`. Frontend `src/main.tsx`: `TanstackProvider > ThemeProvider > RouterProvider`.
- Root `GET /` serves `views/status.html`. **No `/health` route, no explicit 404 handler** (Express default).
- CORS allowlist (credentials on): `my-dash-ten.vercel.app`, `my-duty.vercel.app`, `mrdocz.vercel.app`, `mrwebz.vercel.app`, `localhost:5173`.

## 4. Folder structure

Backend `src/`: `app.ts`, `server.ts`, `app/config/index.ts`, `app/middleware/{authMiddleware,errorHandler,rateLimiter}.ts`, `app/Error/{CustomError,handleError}.ts`, `app/data/{defaultNavItems,defaultNotepadData}.ts`, `app/types/{express.d.ts,plan.ts}`, `app/utils/timeMapping.ts`, `app/modules/<16 modules>/` each `{*.routes.ts, *.controller.ts, *.service.ts, *.model.ts, *.interface.ts}` (auth split into `auth.signup/signin/signout/bootstrap/services/zodValidation.ts`; admin has only controller+routes, queries `User` directly).

Frontend `src/`: `main.tsx`, `App.tsx` (root layout), `routes/{routes,PrivateRoute}.tsx`, `pages/` (Home, Settings, AdminDashboard, PendingApproval, AccountRejected + dead stubs), `FixedPages/Page1..15.tsx` (feature pages), `components/{layout,auth,GoalsAddons,Ui,Bookmark,Event,Experience,JobTracker,Projects,Skills,About,GenericEditor,modals}/`, `contexts/{ThemeContext (live), AuthProvider (dead)}`, `hooks/{useAuth,usePrimaryColor}`, `lib/*Api.ts` (11 files), `providers/TanstackProvider.tsx`, `types/*.ts`, `utils/{dateUtils,faviocn,motions}.ts`, `data/sidebarData.ts` (dead).

## 5. Database

MongoDB via Mongoose. Connection: single `mongoose.connect(config.dataBase)` at startup (`server.ts`); config reads only `PORT`/`DATABASE_URL`. No repositories layer; services call models directly. Collection names are Mongoose-pluralized model names — **no explicit `collection:` option anywhere except the orphaned scheduler (pinned to `office`)**, so treat actual collection names as unverified inference.

| Model | Key fields (type, constraints) | Notes |
|---|---|---|
| `User` | username R; email R unique+regex; password R (bcrypt hash); role enum `admin,user,demo` default `user`; status enum `pending,approved,rejected` default `pending`; profileImage opt; approvedAt/approvedBy(`ref User`)/rejectedAt/tokenVersion default 0/isDeleted default false; timestamps | Approval workflow lives here |
| `NavItem` | `id` String R (app-level string id, **not** `_id`), name/icon/href/group R, status default `on`, isShow default true, `userId` ObjectId ref User R | Only non-self ref in DB; no timestamps |
| `Tasks` (plan) | `userID` String R; embedded `tasks[]`: title enum `todo,week,month,year` R, text R, description default `''`, important/isCompleted default false, createdAt default now, order default 0 | One doc per user, tasks are subdocs |
| `Notepad` | `userId` String R **indexed**, contentNotePad/contentIdea opt | One doc per user |
| `Skill` | userID, skillName R; category enum `frontend,backend,tool,plan-to-learn,extra`; level enum `beginner,medium,advanced`; timestamps | Interface adds `language` category absent from enum → runtime 500 |
| `JobApplication` | userId, company, position, skills, location R; type enum `remote,onsite,hybrid`; status enum `pending,interview,rejected,no_response,offer`; salary R String; interest Number enum 1–5; source enum `LinkedIn,Company Website,Indeed,Referral,Other`; easyApply Bool R; appliedDate R String; timestamps | All fields required by schema |
| `Bookmark` | userId, name, url R; timestamps | Plain String userId (no ref/index) |
| `DateEvent` | userId, eventName, eventDate R; `dayLeft` Number R (computed server-side: days to next annual occurrence); timestamps | |
| `Experience` | userId, companyName, position, startDate R (String `YYYY-MM-DD`); endDate opt String; isCurrent Bool R; timestamps | Date rules enforced in controller |
| `Project` | userId, projectName R; category enum `frontend,backend,fullstack`; priority enum `low,medium,high`; status enum `planned,in-progress,completed`; githubClient/githubServer/liveLink opt; timestamps | |
| `Document` (mrdocz) | name R trim; **url R unique**; createdAt default now, immutable; category opt; isDeleted default false; `toJSON` exposes virtual `id`, drops `_id`/`__v` | **Global, not user-scoped** |
| `Website` (mrwebz) | Identical to Document | **Global**; clone module (files still named `mrdocz.*`) |
| `Product` (mypurchases) | name, url R; purchaseDate Date R; warranty/guarantee opt String; price R String; virtual `usingDays` | **Global** |
| `DutySchedule` | date, day R String; session1 enum `morning,afternoon,night`; session2 enum `+none`; groupMonitoring subdoc `{label,startTime,endTime}` all opt; no timestamps | Admin-only mount |

Indexes: only `User.email` unique, `Document/Website.url` unique, `Notepad.userId`. Most `userId/userID` fields are plain Strings with no ref/index — ownership is enforced in middleware/services (`{_id, userId}` filters), not by the DB.

**Defaults provisioning** (`auth.bootstrap.ts: provisionUserDefaults`): on signup (and demo bootstrap) creates 16 default `NavItem`s (`app/data/defaultNavItems.ts`, incl. id 17 href from env `SECRET_SITE`), a `Notepad` seeded with static HTML (`app/data/defaultNotepadData.ts`), and an empty `Tasks` doc.

## 6. Authentication & authorization flow

1. `POST /api/v2/user/signup` — Zod validation (email format; password ≥8 + upper + digit + special); forces `role:'user'`, `status:'pending'`; bcrypt(10); provisions defaults; **sets JWT cookie immediately even though pending**.
2. `POST /api/v2/user/signin` — email+password; 401 generic on bad creds, 403 if `isDeleted`; **no status check at signin**.
3. JWT payload is `{id, tokenVersion}` only (no role/status). Cookie `access_token`, `httpOnly, secure:true, sameSite:'none'` hardcoded, maxAge from `JWT_EXPIRES_IN` (default `30d`). Signing **requires** `JWT_SECRET` (throws if unset) — but verification falls back to a hard-coded secret string if unset (`auth.services.ts`). Keep them consistent in env.
4. `authenticateToken` reads cookie → verifies → loads live user (`-password`) → 401 if deleted or `tokenVersion` mismatch (`SESSION_REVOKED`). `requireApproved` then blocks pending (`ACCOUNT_PENDING`) / rejected (`ACCOUNT_REJECTED`) with 403 on user-scoped routes. `GET /me` uses only `authenticateToken`, so pending/rejected users can poll their status.
5. Admin approve/reject (`/api/v2/admin/users/:id/approve|reject`): approve sets `status/approvedAt/approvedBy`; reject sets `status/rejectedAt` and **increments `tokenVersion`** (instantly revokes existing tokens). Signout only clears the cookie (does not bump `tokenVersion`).
6. Ownership: `enforceUserOwnership` + `protectUserRouter` reject any `userId/userID` in params/query/body that doesn't match the token user — **including for admins** on user-scoped routes.
7. Rate limiting: in-memory fixed window, 25 req/15 min/IP, applied only to signup+signin.
8. Startup bootstrap: backfills legacy users (role/status/tokenVersion); promotes the `ADMIN_EMAIL` account to admin if no admin exists (never creates it); ensures demo user exists (`DEMO_EMAIL`/`DEMO_PASSWORD`, role `demo`, approved — demo has **no** special restrictions in code, it's just an approved non-admin).

Frontend mirror: `useAuth` stores `userId` in `localStorage["userIdMydash"]`, queries `GET /get-user/:id`; `PrivateRoute` redirects pending→`/pending-approval`, rejected→`/account-rejected`, anonymous→`/sign-in`; `AdminRoute` additionally requires `role==='admin'`.

## 7. Environment variables (names only — never commit values)

Backend: `PORT`, `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `NODE_ENV` (only read by the unused error handler), `ADMIN_EMAIL`, `DEMO_EMAIL`, `DEMO_PASSWORD`, `SECRET_SITE` (default nav item href), `DISCORD_WEBHOOK_URL` (orphaned scheduler only). `.env.example` documents the first seven-ish; note the committed example contains a sample demo password — do not reuse it.

Frontend: `VITE_BASE_URL` (only var used in `src/`; must be the API origin, lib files append `/api/vN/...`).

## 8. Commands, deployment, known issues

Commands: see `AGENTS.md`. Frontend build = `tsc -b && vite build`; backend build = `tsc` → `dist/`, start = `node dist/server.js`. Backend `main` field points at stale `index.js` (harmless; start script is authoritative).

Known issues / limitations (verified):
- Error-status bug: `CustomError.statusCode` ignored by inline handler in `app.ts` (`err.status`) → auth errors mostly surface as 500 with `{success:false,message}`. Proper `errorHandler.ts` middleware exists but is never imported. Auth middleware 401/403s bypass it (they respond directly, shape `{message,...}` without `success`).
- Response shapes are inconsistent across modules (5 families — see BACKEND_API_REFERENCE). Frontend lib files hard-code unwrapping per module.
- `dutyTime/scheduler.ts` (standalone Discord reminder script, own DB connection, own `office` collection schema) and `dailyNotifier.ts` (one-shot job hardcoded to 18 Mar 2025) are **not imported anywhere** and have no npm script. The Vercel cron hits `POST /api/v11/office/update-schedule` weekly (Thu 17:59 UTC per `vercel.json`) — requires a valid admin cookie; whether Vercel cron sends one is **unverified**, so this may always 401.
- `mrdocz/mrwebz/mypurchases` routes are behind the approved-user scope but their data has no `userId` — any approved user can read/modify all records.
- `GET /api/v2/user/users/deleted` returns records including the password hash field (service doesn't exclude it).
- Frontend dead code: `pages/PageHandler.tsx` + `data/sidebarData.ts` (dynamic routing experiment, never wired), `contexts/AuthProvider.tsx` (fully commented out), `pages/{About,Today,TimeTable,AdminHome}.tsx` stubs, `FixedPages/Page1.tsx`/`temp.jsx`, `layout/{AdminLayout,GoalsLayout}.tsx`, `components/GoalsAddons/{Notepad,Idea}.tsx`, `types/ProjectType.ts`, empty `App.css` and `Experience/ExperienceList.tsx` (real component is the leading-space filename ` ExperienceList.tsx`, also unused).
- Frontend `vite.config.ts` points postcss at `./postcss.config.js` but the file is `postcss.config.cjs` — build impact unverified.
- Type drift frontend↔backend: duplicated entity types in `src/types/*` **and** inside each `src/lib/*Api.ts`; backend interfaces occasionally disagree with schemas (skills `language`, experience endDate, plan types duplicated in `plan.interface.ts` (unused) vs `app/types/plan.ts` (used)).
- Unverified: actual Mongo collection names; cookie behavior on plain-HTTP localhost (`secure:true` hardcoded); whether `scheduler.ts` runs anywhere in production; sister-app (`mrdocz/mrwebz/my-duty`) consumers of v11–v14 APIs.
