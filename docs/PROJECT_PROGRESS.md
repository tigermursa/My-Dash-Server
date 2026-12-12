# Project Progress

Running log for future sessions. **Rule: only record work that was implemented and verified (build/lint/tests) — mark anything else as unverified.** APIs/routes added, key decisions, and known issues live here; detailed references stay in `FRONTEND_REFERENCE.md` / `BACKEND_API_REFERENCE.md` / `SECURITY_AUDIT.md`.

## 2026-12-12 — UI/UX redesign, feature pages, security hardening, Focus & Wellness

### Page redesigns (all functionality preserved)
- **Page-7 Skills → Skill Tracker & Learning Roadmap**: unified `Skill` model + `section` (my-skills/up-next), `learningStatus`, `targetDate` (YYYY-MM-DD string), persisted drag-&-drop `order` (`PUT /api/v5/skills/reorder`), framer-motion `Reorder`, stats cards, My Target tab. Legacy `category="plan-to-learn"` records derive as goals.
- **Page-8 Job Tracker**: stat cards (clickable filters), search/status/sort, inline status change, details modal, delete confirm; fixed BE-contract bug (`jobApplication` unwrap), FE fetches `limit=1000`. BE: `skills/salary` optional, `easyApply` default false, newest-first sort, enum/date validation → 400, clamped pagination max 1000.
- **Page-11 Projects**: stats, search, status/category/priority filters, sort, grid/list toggle, details modal, delete confirm, toasts. No description/image fields exist — none invented. BE: enum/URL validation + `runValidators`. **Page-12 Bookmarks → Resource Library**: fixed inverted empty-check bug; category folders/breadcrumb, stats (total/categories/recent-7d/favorites), search/sort/favorites, move-category, custom categories (rename/delete reassigns bookmarks to `Other`, list in localStorage), favorite/description/tags fields (BE-validated http(s) URLs). FE hrefs render only http(s).
- **Page-14 → Personal Idea Notebook**: was a single HTML blob — new BE module `/api/v15/ideas` (CRUD/pin/archive, validated, allowlisted updates); server-side one-time migration of legacy `contentIdea` to a plain-text `Imported` idea, then clears the blob. Editor modal with localStorage draft autosave + unsaved-changes guard; search/category/sort, pinned section, archived view.
- **Page-15 Help**: content preserved verbatim, reorganized into hero/about/contact cards; rainbow `About.css` removed.

### Security audit & hardening (`docs/SECURITY_AUDIT.md`)
Custom JWT cookie auth verified (HS256, DB re-check, `tokenVersion` revocation, ownership middleware). Fixed: JWT `'default_secret'` fallback removed + alg pinning; password hashes no longer returned by admin user endpoints; error handler uses `statusCode` and hides 5xx details; security headers + CSRF origin guard + NoSQL operator-key rejection (`middleware/securityMiddleware.ts`); signout revokes tokens; signin rate-limit keyed IP+email, `trust proxy 1`; demo credentials server-side only (`POST /api/v2/user/demo-login`, env-gated provisioning); jobs limit clamped. Verified: 10/10 focused runtime tests vs compiled middleware, both builds, FE lint 0 errors. Remaining: dependency audit debt (BE 49 / FE 31 vulns — do reviewed `npm audit fix`), global sister-app modules (`mrdocz/mrwebz/mypurchases`) have no per-record ownership by design, in-memory rate limiting is per-instance, Quill HTML unsanitized (self-XSS only today).

### Whole-app UI redesign (backup first)
- **Rollback**: `docs/UI_REDESIGN_ROLLBACK.md`; verified tarball `~/mydash-ui-backups/mydash-fe-ui-pre-redesign-20261212-040518.tar.gz` (sha256 `cfba7194…a6`) **outside project root** + git branch `backup/ui-pre-redesign-2026-12-12` in my-dash repo. Do not delete until owner says so.
- Design system in `src/index.css` (`--ds-*` tokens, `.ds-card/.ds-btn-*/.ds-input/.ds-chip/.ds-page-title/.ds-shell-border`, Inter font) + Tailwind `shadow-panel/glow`. Sidebar & MainLayout redesigned; Dashboard, TaskPlanner pages, editors, Books, Dates, Experience, Admin, Settings, 404, Loader polished to match. Routes verified byte-identical path list vs backup.
- Refinement pass: sidebar/content-pane border radius unified; target pages (1,2,4,5,6,7,8,9,10,14) aligned to Page-11/12 padding (`p-4 md:p-8`; TaskPlanner `p-4 md:p-6`, `max-w-6xl`); **My Duty hidden** in Sidebar + Settings (BE duty module/seed/DB rows untouched — removal was FE-only per instructions).

### Dynamic theme border fix (final task)
Root cause: Tailwind opacity modifiers on `primary_one: var(--primary-color)` silently dropped alpha (borders rendered un-tinted/white-ish). Fix:
- `tailwind.config.js`: `primary_one: rgb(var(--primary-color-rgb, 0 191 255) / <alpha-value>)`; `--primary-color-rgb` kept in sync by `ThemeContext` (`hexToRgbChannels`) and the `index.html` pre-paint script.
- Shell borders now use the centralized token `--ds-theme-border` (color-mix from `--primary-color`; 35% light / 48% dark) via `.ds-shell-border` / `.lg-ds-shell-border` on Sidebar + content pane. Verified in built CSS (color-mix token + `rgb(var(--primary-color-rgb) / .3)` utility present).
- ⚠️ Unverified in a live browser here (no GUI session): visually confirm border tint changes when picking different theme colors in Settings.

### Focus & Wellness — NEW (`/focus`, Page-16)
Sidebar “Wellness” group link (hardcoded like Admin Panel — nav items are DB-driven, so no seed/DB change needed). Engines mount once in `MainLayout`, so they run app-wide while the app is open (incl. background tabs; **not** after the browser is fully closed — that needs real push infra, none implemented).
- **Water Reminder** (`hooks/useWaterReminder.ts`): enabled by default, every **120 min**; presets 30m/1h/2h/3h + custom minutes; optional active-hours window (HH:MM, overnight-aware); native `Notification` only after explicit user click (granted/denied/unsupported handled; permissionchange listened); in-app toast fallback; “Remind me now”; last-notified timestamp persisted (no duplicates after refresh). Settings in localStorage (`mydash:water-settings`).
- **Pomodoro** (`hooks/usePomodoro.ts` + `components/Focus/PomodoroTimer.tsx`): defaults 25 focus / 5 short / 15 long, long break after 4; Start/Pause/Resume/Reset/Skip; timestamp-based (`endsAt`), catch-up after background/closed tab; auto-transition toggle, sound (WebAudio beeps, no assets), notifications through the same permission flow; settings + live state persisted (`mydash:pomodoro-settings/state`), survives refresh; adjustable durations/cycles. Settings changes apply from next session unless Reset while idle (idle sync included).
- Verified: FE build + lint (0 errors). **Not** runtime-verified in a real browser (Notification API unavailable headless) — permission prompt, background-tab firing, and audio need one manual pass.

### New routes/APIs/files (this session overall)
- Routes: `/focus` (Page-16) added; all previous routes unchanged.
- APIs: `PUT /api/v5/skills/reorder`, `/api/v15/ideas` CRUD module, `POST /api/v2/user/demo-login`; hardened validation on `/api/v6/jobs`, `/api/v7/bookmarks`, `/api/v10/project`; global `/api` guards + headers in `app.ts`.
- Key new FE files: `components/Focus/{WaterReminder,PomodoroTimer}.tsx`, `hooks/{useFocusSettings,useWaterReminder,usePomodoro}.ts`, `lib/focusSettings.ts`, `lib/ideaApi.ts`, `components/Ideas/*`, `components/Skills/SkillGoalCard.tsx`, `components/Ui/ConfirmModal.tsx`, `middleware/securityMiddleware.ts` (BE).

### Known issues / unfinished
- `npm audit` debt (see Security) — reviewed upgrade pass still pending; BE `npm run lint` script itself is broken (`--ignore-path` flag) pre-existing.
- Global sister-app collections have no ownership (accepted risk, needs design decision).
- Quill stored HTML not sanitized; no password-reset/email-verification features exist.
- Live-browser verification still owed for: demo login, signout revocation, legacy-idea migration on a real account, theme border tint, water/pomodoro notifications, MainLayout scroll feel on `h-full` editor pages (Page-3).
- Repo state at day end: FE changes largely **uncommitted** (see `git status` in my-dash; backup tarball above captures the pre-redesign tree). Consider committing per-feature.
