# My Dash — Frontend Reference

All paths relative to frontend root `../my-dash/`. Entry: `src/main.tsx` → `TanstackProvider > ThemeProvider > ToastContainer + RouterProvider(src/routes/routes.tsx)`.

## 1. Routes (`src/routes/routes.tsx`, static `createBrowserRouter`)

Root `/` is wrapped in `PrivateRoute` → `App.tsx` → `MainLayout` (Sidebar + `<Outlet/>`). `PrivateRoute`: loading→Loader, no user→`/sign-in`, `pending`→`/pending-approval`, `rejected`→`/account-rejected`. `AdminRoute` = PrivateRoute + `role!=='admin'`→`/`.

| URL | File | Purpose / main components | APIs consumed | Auth |
|---|---|---|---|---|
| `/` (index) | `src/pages/Home.tsx` | Dashboard: stats, period cards, today's focus, quick-add, recharts chart | `planApi.taskAPI.*` | Private |
| `/page-1` | `src/pages/Home.tsx` (duplicate of `/`; `FixedPages/Page1.tsx` is an unused stub) | Same dashboard | plan | Private |
| `/page-2` | `src/FixedPages/Page2.tsx` → `GoalsAddons/Todo` → `TaskPlanner storageKey="todo"` in `LayoutWithCalendar` | Day todo list + **Pending Tasks tab** (see TaskPlanner bullet) | plan | Private |
| `/page-3` | `src/FixedPages/Page3.tsx` → `GenericEditor` | Notepad (ReactQuill, Ctrl+S save) | notepad | Private |
| `/page-4` | `src/FixedPages/Page4.tsx` → `WeekPlan`→`TaskPlanner("week")` + calendar rail | Weekly tasks | plan, events (rail) | Private |
| `/page-5` | `src/FixedPages/Page5.tsx` → `MonthPlan`→`TaskPlanner("month")` | Monthly tasks | plan, events | Private |
| `/page-6` | `src/FixedPages/Page6.tsx` → `YearPlan`→`TaskPlanner("year")` | Yearly tasks | plan, events | Private |
| `/page-7` | `src/FixedPages/Page7.tsx` (Skill Tracker: stats + Dashboard/My Target tabs, imperative useEffect/state) + `components/Skills/{SkillsCard,SkillGoalCard,SkillsForm}` | My Skills CRUD; Up Next goals CRUD + status/target-date + move-completed-to-My-Skills; My Target numbered roadmap (framer-motion `Reorder`, persisted via `PUT /reorder`, up/down buttons too) | skill | Private |
| `/page-8` | `src/FixedPages/Page8.tsx` (Job Tracker dashboard: clickable stat cards, search, status chips, sort, details modal, delete confirm) + `JobTracker/{JobInfoCard,JobForm}` | Job applications CRUD; stats/search/filter/sort client-side over `fetchJobs(limit=1000)` | jobs | Private |
| `/page-9` | `src/FixedPages/Page9.tsx` (BookList) | Books — **local state only, no persistence** | none | Private |
| `/page-10` | `src/FixedPages/Page10.tsx` (Experience) | Experience CRUD (react-hook-form) | experience | Private |
| `/page-11` | `src/FixedPages/Page11.tsx` (Projects dashboard: stat cards, search, status/category/priority filters, sort, grid/list toggle, details modal, delete confirm) + `Projects/{ProjectsCard,ProjectsForm}` | Projects CRUD (no description/image fields exist — none invented) | project | Private |
| `/page-12` | `src/FixedPages/Page12.tsx` (Resource Library: stat cards, category folders + breadcrumb, search/sort, favorites) + `Bookmark/{BookmarkCard,BookmarkForm}` | Bookmarks CRUD + category/description/tags/favorite, move-category, custom categories (rename/delete reassigns bookmarks to Other; list persisted in localStorage per user) | bookmark | Private |
| `/page-13` | `src/FixedPages/Page13.tsx` (Dates) | Date events CRUD + own MiniCalendar | event | Private |
| `/page-14` | `src/FixedPages/Page14.tsx` (Personal Idea Notebook: search, category chips, sort, pinned/archived views) + `Ideas/{IdeaCard,IdeaForm}` (editor with localStorage draft autosave + unsaved-changes guard) | Ideas CRUD + pin/archive on new `/api/v15/ideas` (legacy `contentIdea` blob migrated server-side on first fetch) | ideas | Private |
| `/page-15` | `src/FixedPages/Page15.tsx` → `components/About/About.tsx` (hero + About Mydash + contact cards; same static content, rainbow CSS removed) | Static help/about content | none | Private |
| `/settings` | `src/pages/Settings.tsx` | Nav-item admin (name/group/edit/show-hide), ThemeToggle, ColorPicker | navItems | Private (any approved user) |
| `/time` | `src/pages/Settings.tsx` (**alias, not TimeTable**) | Same as settings | navItems | Private |
| `/admin` | `src/pages/AdminDashboard.tsx` in `AdminRoute` | Approve/reject users, status tabs (still inside MainLayout; `AdminLayout` unused) | admin | Private+Admin |
| `/pending-approval` | `src/pages/PendingApproval.tsx` | Waiting screen; check-status refetch, logout; shows hard-coded demo creds box | auth (`useAuth`, signout) | Public |
| `/account-rejected` | `src/pages/AccountRejected.tsx` | Access restricted, logout | auth | Public |
| `/sign-in` | `src/components/auth/signin.tsx` → `auth-form.tsx type="sign-in"` | Sign-in form (pre-fills demo creds) | auth | Public |
| `/sign-up` | `src/components/auth/signup.tsx` → `auth-form.tsx type="sign-up"` | Sign-up form | auth | Public |
| `/*` | inline in `routes.tsx` | "Not Found" | — | Public |

Note: `pages/PageHandler.tsx` (dynamic `lazy(import)` routing driven by `data/sidebarData.ts`) is **never imported** — routing is fully static. `pages/{About,Today,TimeTable,AdminHome}.tsx` are unused stubs.

## 2. Layouts & shared components

- `components/layout/MainLayout.tsx` — only live root layout: flex `h-screen`, `Sidebar` + main pane, renders children. No header.
- `components/layout/Sidebar.tsx` — desktop sidebar + mobile top/bottom nav. Fetches `["navitems",userId]`; filters `isShow`; hides DB "My Duty" rows for everyone and instead shows a hardcoded admin-only "My Duty" link (`/my-duty`, Page-18, `AdminRoute` + `/api/v18/my-duty`); groups items by `group`; admin-only Admin Panel link; footer with avatar/role/demo badge, Settings cog, `LogoutButton`, `ThemeToggle`.
- `components/layout/LayoutWithCalendar.tsx` — content + right rail (xl only): `MiniCalendar` + upcoming events grouped by month (eventApi + `utils/dateUtils`). Used by Page2/4/5/6.
- Unused layouts: `AdminLayout.tsx`, `GoalsLayout.tsx`.
- `components/GoalsAddons/`: `TaskPlanner.tsx` (core: React Query CRUD/reorder/toggle for todo/week/month/year, optimistic updates, localStorage order `my-dash:task-order:v1:{userId}:{period}`), `TaskItemCard`, `TaskProgressCard`, `MiniCalendar` (+`MiniCalender.css` [sic]), thin adapters `Todo/WeekPlan/MonthPlan/YearPlan`. `Notepad.tsx`/`Idea.tsx` (ReactQuill editors) are unrouted — live pages use `GenericEditor`.
  - **Pending Tasks (Todo page only, `storageKey="todo"`)**: extra tab in TaskPlanner alongside Today/Week/Month/Year. Pending = incomplete `title="todo"` tasks whose creation date (`getTaskAppDateISO` in `utils/dateUtils.ts` — `createdAt` instant converted in Asia/Dhaka, ObjectId-timestamp fallback) is `< getAppTodayISO()`; derived client-side from the same tasks query (no new API), sorted newest-first, excluded from the Today list, re-derived every minute for midnight rollover. `PendingTaskCard.tsx` shows text/description/important + original date (`formatDateOnly`) + overdue label. Actions: inline-confirm permanent delete (existing `deleteTask` mutation); "Add to Today's Todo" = create new `todo` task (same text/description/important, `createdAt=now`) then delete original, rolling back the copy if the delete fails; blocked with a toast if an incomplete today-dated todo task with the same normalized (trim/case/whitespace-insensitive) title already exists. Week/month/year tasks and completed tasks are never pending.
- `components/GenericEditor/GenericEditor.tsx` — ReactQuill editor, Ctrl+S save, clear button; props drive notepad vs idea endpoints.
- CRUD pairs (each page owns modal/page state): `Bookmark/{BookmarkCard,BookmarkForm}`, `Event/{EventCard,EventForm}`, `Experience/{ExperienceCard,ExperienceForm}`, `JobTracker/{JobForm,JobInfoCard}`, `Projects/{ProjectsCard,ProjectsForm}`, `Skills/{SkillsCard,SkillsForm}`.
- `components/modals/{NavItemsUpdateModal,IconSelectorModal}.tsx`; `components/Ui/Loader/{Loader,MiniLoader,SimpleLoader}`; `Ui/Buttons/{LogoutButton,ToggleButton}`; `Ui/ColorPicker` (7 swatches → `ThemeContext.setPrimaryColor`); `ThemeToggle.tsx`; `About/About.tsx` (+css, framer-motion).

## 3. Hooks, providers, state

- `providers/TanstackProvider.tsx` — `QueryClient` with no defaults. Server state is React Query; keys: `["user",userId]`, `["navitems",userId]`, `["tasks","all",userId]` (Home+TaskPlanner; mutations invalidate `["tasks"]` + optimistic), `["admin-users"]`, `["bookmarks"|"events"|"experiences"|"projects",userId]`, `["notepad"|"ideas",userId]` for GenericEditor.
- `hooks/useAuth.tsx` — `userId` from `localStorage["userIdMydash"]`; `useQuery(["user",userId], getUserById, stale 60s, retry:false, refetchOnMount:"always")`; normalizes to `{_id,username,email,role,status,profileImage}|null`. Login sets the localStorage key (`auth-form.tsx`); logout (`LogoutButton`) clears key, `Cookies.remove("access_token")`, clears query cache → `/sign-in`.
- `contexts/ThemeContext.tsx` — only live context: `theme` (localStorage `theme` → prefers-color-scheme) + `primaryColor` (localStorage `primaryColor`, default `#00bfff`); sets `<html class>` + `--primary-color` var. `index.html` has a pre-hydration inline script doing the same (no FOUC). `contexts/AuthProvider.tsx` is fully commented out/dead.
- `hooks/usePrimaryColor.ts` + `utils/faviocn.ts` [sic] — track `--primary-color` via MutationObserver, regenerate favicon SVG (`App.tsx`).
- `utils/dateUtils.ts` — Asia/Dhaka `getAppTodayISO/parseDateOnly/getDaysLeft`; `utils/motions.ts` — framer-motion variants.
- No Redux/Zustand. No sessionStorage. Forms: `react-hook-form` in BookmarkForm, EventForm, SkillsForm, JobForm, NavItemsUpdateModal, Page10/Page11 (pass `control` down); manual `useState` in auth-form, Home quick-add, Page9, GenericEditor.

## 4. API service layer (`src/lib/*.ts`)

All files: base `` `${import.meta.env.VITE_BASE_URL}/api/vN/<module>` ``, native `fetch`, `credentials:"include"`, JSON bodies, **no Authorization header** (cookie auth). Unwrapping differs per file to match backend response families (see BACKEND_API_REFERENCE §2).

| File | Base | Exports (method → path) | Used by |
|---|---|---|---|
| `authApi.ts` | `/api/v2/user` | `signupUser` POST /signup; `signinUser` POST /signin; `signoutUser` POST /signout; `getUserById` GET /get-user/:id | useAuth, auth-form, LogoutButton, Pending/Rejected |
| `adminApi.ts` | `/api/v2/admin` | `fetchAdminUsers(status?)` GET /users?status=; `approveUserRequest`/`rejectUserRequest` PATCH /users/:id/approve\|reject | AdminDashboard |
| `navItemsApi.ts` | `/api/v1/nav-items` | `fetchNavItemsByUser` GET /get-nav-items-by-user/:id; `updateNavItems` PUT /update-nav-item/:id; `isShow` PATCH /toggle-show/:id; `fetchNavItems` GET /get-all-nav-items (**no such backend route**) | Sidebar, Settings, ToggleButton |
| `planApi.ts` | `/api/v3/plan` | `taskAPI`: createTask POST /create; getTasks GET /tasks/:userID; toggleComplete PATCH /tasks/completed; toggleImportant PATCH /tasks/important; updateTaskText PATCH /tasks/text; deleteTask DELETE /tasks/delete; reorderTasks PATCH /tasks/reorder (unwraps `data.data`) | Home, TaskPlanner |
| `notepadApi.ts` | `/api/v4/notepad` | get/update/clear for `/notepad/:id` only in practice (Page3 via GenericEditor); legacy `/idea/:id` blob endpoints retained for migration | Page3 |
| `ideaApi.ts` | `/api/v15/ideas` | GET /get/:userId; POST /create; PUT /update/:id; DELETE /delete/:id (+ RQ hooks `useGetAllIdeas/useCreateIdea/useUpdateIdea/useDeleteIdea`) | Page14 |
| `skillApi.ts` | `/api/v5/skills` | GET /get-skills/:userID; POST /create; PUT /update/:id; PUT /reorder; DELETE /delete/:id | Page7 |
| `jobsApi.ts` | `/api/v6/jobs` | GET /get-job-applications/:userID; GET /get-job-application/:userID/:jobId; POST /create; PUT /update/:id; DELETE /delete/:id | Page8 |
| `bookmarkApi.ts` | `/api/v7/bookmarks` | GET /get/:userId; POST /create; PUT /update/:id; DELETE /delete/:id + RQ hooks `useGetAllBookmarks/useCreate-/Update-/DeleteBookmark` | Page12 |
| `eventApi.ts` | `/api/v8/events` | Same CRUD shape + RQ hooks `useGetAllDateEvents` etc. | Page13, LayoutWithCalendar |
| `experienceApi.ts` | `/api/v9/experience` | Same CRUD shape + RQ hooks | Page10 |
| `projectApi.ts` | `/api/v10/project` | Same CRUD shape + RQ hooks | Page11 |

No frontend consumer exists for backend v11 (office/dutyTime), v12 (docs), v13 (webs), v14 (taka).

## 5. Types & styling

- `src/types/`: `AuthTypes` (IUser, UserRole, UserStatus), `NavTypes` (NavItem, ApiResponse), `PlanTypes` (TaskPeriod, AllTasks), `JobsTypes`, `SkillTypes`, `BookmarksTypes`, `EventTypes`, `ExperienceType` (singular filename), `ProjectTypes` (live CreateProject) vs `ProjectType.ts` (**orphaned duplicate, zero imports**). Lib files also redefine entities (`bookmarkApi.Bookmark`, `eventApi.Event`, `experienceApi.Experience`, `projectApi.Project`) shadowing `types/*`. `ApiOptions` is defined 3×. Check both places before changing a contract.
- Tailwind: `tailwind.config.js` darkMode `class`, colors `primary_one: var(--primary-color)`, `primarydarkbg:#1e232f`; `src/index.css` = directives + Bebas Neue + hidden scrollbars. `src/App.css` is empty/unimported. Component CSS beside components (auth, About, loaders, MiniCalender, ToggleButton).
- Known stale files: `FixedPages/temp.jsx` (0 bytes), `components/Experience/ ExperienceList.tsx` (leading space in filename; the non-space `ExperienceList.tsx` is 0 bytes — neither imported; Page10 renders cards directly), root `dataStructure.js` orphan, `firebase` dependency unused.


## Design system (2026-12-12 redesign)

- Tokens: CSS vars in `src/index.css` (`--ds-bg/surface/border/shadow`, light + `.dark`), `--primary-color` still runtime-set by ThemeContext (all `primary_one` utilities + gradients follow it). Body uses a subtle fixed radial-gradient wash tinted by the primary color. Font: Inter (`tailwind.config` sans stack) + Bebas Neue display.
- Shared component classes in `index.css` `@layer components`: `.ds-card`, `.ds-card-hover`, `.ds-input`, `.ds-btn-primary`, `.ds-btn-ghost`, `.ds-chip`/`.ds-chip-active`, `.ds-page-title`, plus `.ds-scroll` thin scrollbars and global `:focus-visible` ring / `::selection`.
- Shell: `MainLayout` (transparent over body gradient, scrolling content, mobile bottom-nav spacer) + redesigned `Sidebar` (gradient surface, icon tiles, gradient active pill + indicator, `/` ≡ `/page-1` active, user footer card; mobile header/bottom-nav restyled, same routes).
- Focus & Wellness: `/focus` (`FixedPages/Page16.tsx` + `components/Focus/{WaterReminder,PomodoroTimer}`, engines in `MainLayout`) — water reminders (default 120 min) + pomodoro (25/5/15×4), localStorage-persisted, Notification API w/ toast fallback, timestamp-based. See `docs/PROJECT_PROGRESS.md`.
- Shell refinement: sidebar + content pane share `rounded-3xl` + theme-tinted borders (`border-primary_one/30`, dark `/40`, no hardcoded colors); “My Duty” DB nav item stays hidden in Sidebar/Settings filters (superseded 2026-12-15 by the hardcoded admin-only `/my-duty` page — Page-18 + `myDutyApi` + BE `modules/myDuty` at `/api/v18/my-duty`; DB row + v11 dutyTime module untouched). Target pages (1,2,4,5,6,7,8,9,10,14) use Page11/12-reference padding `p-4 md:p-8` (TaskPlanner `p-4 md:p-6`, wider `max-w-6xl`).
- Rollback: `docs/UI_REDESIGN_ROLLBACK.md` (verified tarball outside project root + git branch `backup/ui-pre-redesign-2026-12-12`).
