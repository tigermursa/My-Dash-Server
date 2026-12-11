# My Dash — Backend API Reference

All paths relative to backend root (this repo). Mounts in `src/app.ts`; every route file under `src/app/modules/<module>/`.

## 1. Global setup

- Middleware order: `morgan('dev')` → `cors(allowlist, credentials:true)` → `cookieParser()` → `express.json()` → routers → `GET /` (serves `views/status.html`) → inline error handler. **No `/health`, no explicit 404 handler.**
- Inline error handler: `res.status(err.status||500).json({success:false,message})`. Because `CustomError` sets `statusCode` (not `status`), auth `CustomError`s (400/401/403/409) surface as **500**. `src/app/middleware/errorHandler.ts` (correct handler) is never imported.
- CORS origins: `my-dash-ten.vercel.app`, `my-duty.vercel.app`, `mrdocz.vercel.app`, `mrwebz.vercel.app`, `localhost:5173`.

## 2. Response-shape families (inconsistent — verify per module)

- **A** `{success:true,message?,data}` / `{success:false,message}` — admin, user, nav-items, mrdocz, mrwebz, mypurchases
- **B** `{message, <entity>}` (no `success`); errors `{message}` — bookmarks, skills, events, experience, projects, job-tracker
- **C** raw document/array; errors `{message}` or `{error}` (notepad 500) — dutyTime, notepad
- **D** `{success,data,message?}`; errors `{success:false,error,message?}` (400 validation = `{success:false,error}` only) — plan
- **E** `{message,_id,username,email,role,status}` (no `success`); `GET /me` = `{success:true,data}` — auth
- Auth-middleware rejections: `{message}` (401) / `{message,code}` (403 `ACCOUNT_PENDING|ACCOUNT_REJECTED|ADMIN_REQUIRED`, 401 `SESSION_REVOKED`) — no `success` field.

Validation: **Zod only for signup**. Everything else = manual controller checks + Mongoose `required`/`enum`. Common B-family pattern: create checks required fields → `ObjectId.isValid(userId)` → user exists & not deleted (else 404 `Invalid User ID`); update/delete take `userId` in **body** (+`:id` param) and filter `{_id:id,userId}` in service; list/get take `:userId` param.

## 3. Middleware (`src/app/middleware/authMiddleware.ts`, `rateLimiter.ts`)

| Middleware | Behavior |
|---|---|
| `authenticateToken` | JWT from `access_token` cookie; verify (`JWT_SECRET`, fallback `'default_secret'`); load live user `-password`; 401 if missing/deleted/`tokenVersion` mismatch (`SESSION_REVOKED`); sets `req.user` |
| `requireApproved` | pending→403 `ACCOUNT_PENDING`; rejected→403 `ACCOUNT_REJECTED`; non-approved→403 |
| `requireAdmin` | `role==='admin' && status==='approved'` else 403 `ADMIN_REQUIRED` |
| `enforceUserOwnership` + `protectUserRouter` | Reject mismatched `userId`/`userID` in params/query/body vs token user (403 `{message}`) — applies to admins too. `protectUserRouter` additionally guards `router.param('userId'/'userID')` (duplicate enforcement) |
| `rateLimiter` | In-memory per-IP fixed window; 429 `{success:false,message}` + `Retry-After`. Used only on signup/signin: 25 req / 15 min |

Mount scopes in `app.ts`: user-scoped modules (`v1,v3–v10,v12–v14`) = `[authenticateToken, requireApproved, enforceUserOwnership] + protectUserRouter(router)`; `/api/v11/office` = `[authenticateToken, requireAdmin]`; `/api/v2/user` mounts AuthRoutes + UserRoutes (guards are per-route); `/api/v2/admin` = `[authenticateToken, requireAdmin]` at router level.

## 4. Auth (`src/app/modules/auth/auth.routes.ts`, prefix `/api/v2/user`)

| Method & path | Handler · middleware | Request | Response / errors | Frontend consumer |
|---|---|---|---|---|
| POST `/signup` | `auth.signup.ts:signup` · rateLimit | body `{username?,email,password}`; Zod: email format, password ≥8+upper+digit+special (`auth.zodValidation.ts`) | 201 E + sets `access_token` cookie; dup email→409, Zod→400 (both currently surface 500 via handler bug). Forces `role:'user',status:'pending'`; provisions defaults (nav items, notepad, empty Tasks) | `authApi.signupUser` (sign-up form) |
| POST `/signin` | `auth.signin.ts:signin` · rateLimit | body `{email,password}` (manual check) | 200 E + cookie; 400 missing, 401 bad creds, 403 deleted (via CustomError→500 bug). No status check (pending/rejected can sign in) | `authApi.signinUser` |
| POST `/signout` | `auth.signout.ts:signout` · none | — | 200 `{message}`; clears cookie (does not bump tokenVersion) | `authApi.signoutUser` (LogoutButton, Pending/Rejected) |
| GET `/me` | inline `auth.routes.ts` · `authenticateToken` only | — | 200 `{success:true,data:req.user}` (pending/rejected allowed — status polling) | **No direct frontend consumer** (frontend uses get-user) |

JWT payload `{id, tokenVersion}`; expiry `JWT_EXPIRES_IN` default `30d`; cookie `httpOnly, secure:true, sameSite:'none'` hardcoded. Bootstrap at startup: `auth.bootstrap.ts` (legacy backfill, `ADMIN_EMAIL` promotion if no admin, demo user ensure) — see PROJECT_CONTEXT §6.

## 5. User & Admin (`user.routes.ts` prefix `/api/v2/user`; `admin.routes.ts` prefix `/api/v2/admin`)

| Method & path | Handler · middleware | Request | Response / errors | Consumer |
|---|---|---|---|---|
| GET `/get-user/:id` | `user.controller:getUserByIDController` · auth + local `requireSelfOrAdmin` | param `id` | 200 A `{message,data}` (`-password`); 404 | `authApi.getUserById` via `useAuth` (every private page indirectly) |
| DELETE `/delete-user/:id` | `deleteUserByIDController` · auth+admin | param `id` | 200 A `{message}`; hard delete (`findOneAndDelete`); 404 | none in frontend |
| PUT `/update-user/:id` | `updateUserByIDController` · auth+admin | body; strips `role,status,tokenVersion,approvedAt,approvedBy,rejectedAt` | 200 A `{message,data}`; 404 | none |
| PATCH `/user/:id/toggle-delete` | `toggleUserDeleteStatusController` · auth+admin | param `id` | 200 A `{message}` (toggles `isDeleted`); 404 | none |
| GET `/users/deleted` | `getDeletedUsersController` · auth+admin | — | 200 A `{data}` — ⚠️ records **include password hash** (no `-password` select) | none |
| GET `/admin/users` | `admin.controller:getUsersForAdmin` · auth+admin (router-level) | query `?status=pending\|approved\|rejected` (invalid ignored) | 200 A `{data}` (`-password`, createdAt desc, excludes deleted) | `adminApi.fetchAdminUsers` (AdminDashboard) |
| PATCH `/admin/users/:id/approve` | `approveUser` · auth+admin | param `id` | 200 A `{success,message,data}`; 400 invalid id/admin target; 404; 409 already approved. Sets approvedAt/By, clears rejectedAt | `adminApi.approveUserRequest` |
| PATCH `/admin/users/:id/reject` | `rejectUser` · auth+admin | param `id` | 200 A; same guards (409 already rejected). Sets rejectedAt, `tokenVersion+=1` (revokes sessions) | `adminApi.rejectUserRequest` |

## 6. User-scoped feature modules

All below: `[authenticateToken, requireApproved, enforceUserOwnership] + protectUserRouter`. "Body userId" = ownership middleware + service filter enforce it matches token.

### nav-items — `/api/v1/nav-items` (`nav-items/nav-item.route.ts`) · NavItem model · family A

| Route | Handler | Request | Response |
|---|---|---|---|
| PUT `/update-nav-item/:id` | `updateNavItemByIDController` (+redundant auth in router) | `:id` = string `id` field (**not** Mongo `_id`); body `Partial<INavItem>` | 200 `{success,message,data}`; 404 |
| PATCH `/toggle-show/:id` | `toggleNavItemController` | `:id` string id | 200 A (message appears inverted vs `isShow`); 404 |
| GET `/get-nav-items-by-user/:userId` | `getNavItemsByUserIDController` | param userId | 200 A `{success,message,data,total}` sorted by numeric id; **empty→404** |

Consumer: `navItemsApi` (Sidebar, Settings, ToggleButton). Note `navItemsApi.fetchNavItems` calls `GET /get-all-nav-items` which **does not exist** on backend.

### plan — `/api/v3/plan` (`plan/plan.routes.ts`) · Tasks model (one doc/user, embedded tasks) · family D

| Route | Handler | Request body | Response |
|---|---|---|---|
| POST `/create` | `createTaskHandler` | `{userID, task:{title,text,description?,important?,isCompleted?}}` | 201 `{success,data}` (status via `handleControllerResponse`: message present→200 else 201) |
| PATCH `/tasks/important` | `toggleTaskFieldHandler('important')` | `{userID,taskId}` | 200 D |
| PATCH `/tasks/completed` | `toggleTaskFieldHandler('isCompleted')` | `{userID,taskId}` | 200 D |
| PATCH `/tasks/text` | `updateTaskTextHandler` | `{userID,taskId,text,description?}` | 200 D |
| PATCH `/tasks/reorder` | `reorderTasksHandler` | `{userID,orderedIds[]}` | 200 D (sets `order`, re-sorts) |
| DELETE `/tasks/delete` | `deleteTaskHandler` | `{userID,taskId}` (body on DELETE) | 200 D (pull subdoc) |
| GET `/tasks/:userID` | `getTasksHandler` (+redundant auth) | param userID | 200 D; task shape `{id,text,description,title,important,isCompleted,createdAt,order}` |

Errors mapped in service layer (`Error/handleError.ts`, used only here): User/Task not found→404, validation/cast→400, else 500. Consumer: `planApi.taskAPI` (Home, TaskPlanner).

### ideas — `/api/v15/ideas` (`ideas/ideas.route.ts`) · Idea model · family B

GET `/get/:userId` (sorted `pinned desc, updatedAt desc`; **one-time migration**: if user has no ideas and legacy `Notepad.contentIdea` non-empty, imports it as plain text (HTML stripped) titled from its first line, category `Imported`, then clears the blob); POST `/create` requires `{userId,title}`, optional `{content,category,tags,pinned,archived}` (validated lengths/types → 400) → 201 `{message,idea}`; PUT `/update/:id` body `{userId,...partial}` (editable fields only); DELETE `/delete/:id` body `{userId}` → `{message,success:true}`. Consumer: `ideaApi` (Page14).

### notepad — `/api/v4/notepad` (`notepad/notepad.route.ts`) · Notepad model · family C

GET `/notepad/:userId`, GET `/idea/:userId`, PATCH `/notepad/:userId` (body `{contentNotePad}`), PATCH `/idea/:userId` (body `{contentIdea}`), PATCH `/notepad/clear/:userId`, PATCH `/idea/clear/:userId`. 200 raw doc or `{contentNotePad:''}`/`{contentIdea:''}` fallback; clear sets `''`; 500 `{error}`. No validation/existence checks. Consumer: `notepadApi` via Page3 GenericEditor (Page14 legacy blob migrated to `/api/v15/ideas`).

### skills — `/api/v5/skills` (`skills/skill.routes.ts`) · Skill model · family B

GET `/get-skills/:userID` (sorted `order,createdAt`); POST `/create` body `{userID,skillName}` required, optional `{description,category,level,section,learningStatus,targetDate,order,fromGoal}` → 201 `{message,skill}` (duplicate name case-insens. → 409; new goal auto `order`=last+1); PUT `/update/:id` body `{userID,...partial}` (editable fields only, `runValidators`); PUT `/reorder` body `{userID,orderedIds}` → 200 `{message,skills}` (bulkWrite `order=index`, own unique ids only → 400/404 otherwise); DELETE `/delete/:id` body `{userID}` → `{message,success:true}`. Fields: `category? ∈ frontend|backend|tool|plan-to-learn|extra|language|design|devops|data|other` (now in Mongoose enum too), `level? ∈ beginner|medium|advanced`, `section ∈ my-skills|up-next` (default `my-skills`; legacy records without it derive `up-next` from `category='plan-to-learn'`), `learningStatus ∈ planned|learning|completed`, `targetDate?` = `YYYY-MM-DD` string (validated calendar date, no TZ shift, `''`→null), `order`, `fromGoal`. Consumer: `skillApi` (Page7 Skill Tracker — My Skills / Up Next / My Target roadmap; framer-motion `Reorder` persisted via `/reorder`; order is manual, never derived from target dates).

### job-tracker — `/api/v6/jobs` (`jobtracker.routes.ts`) · JobApplication · family B

GET `/get-job-applications/:userID` (query `?page&limit` default 1/10 → `{message,total,currentPage,totalPages,jobApplications}`; sorted `appliedDate desc`); GET `/get-job-application/:userID/:id`; POST `/create` validates required `{userId,company,position,location,type,status,interest,source,appliedDate}` + enum/date checks → 400 `{message}`, 201 `{message,jobApplication}`; PUT `/update/:id` body `{userId,...partial}` (userId stripped, partial enum/date validation, `runValidators`); DELETE `/delete/:id` body `{userID}` → `{message,success:true}`. `skills/salary` optional, `easyApply` default false. Consumer: `jobsApi` (Page8; reads `jobApplication`, FE requests `limit=1000` for client-side stats/search).

### bookmarks — `/api/v7/bookmarks` (`bookmarks.route.ts`) · Bookmark · family B

GET `/get/:userId` (sorted `createdAt desc`); POST `/create` requires `{userId,name,url}` + optional `{category(default Other),description,tags:string[<=20],favorite}`; URL must parse as http(s), name/category trimmed — invalid → 400 `{message}`; → 201 `{message,bookmark}`; PUT `/update/:id` body `{userId,...partial}` (editable fields only — `name,url,category,description,tags,favorite` — sanitized + `runValidators`); DELETE `/delete/:id` (body `{userId}`). Legacy records without `category` are treated as `Other` by FE. Consumer: `bookmarkApi` + RQ hooks (Page12).

### events — `/api/v8/events` (`dateEvents.route.ts`) · DateEvent · family B

GET `/get/:userId`; POST `/create` `{userId,eventName,eventDate}` → 201; PUT `/update/:id`; DELETE `/delete/:id`. `dayLeft` computed in service (days to next annual occurrence of eventDate, recomputed on update when eventDate present). Consumer: `eventApi` (Page13, LayoutWithCalendar).

### experience — `/api/v9/experience` (`experience.routes.ts`) · Experience · family B

GET `/get/:userId`; POST `/create` `{userId,companyName,position,startDate,endDate?,isCurrent}`; PUT `/update/:id`; DELETE `/delete/:id`. Strict manual validation: real `YYYY-MM-DD` calendar dates, `isCurrent` must be boolean, end required & ≥ start when not current, end forced `''` when current; strips `_id/__v/createdAt/updatedAt` from updates. Consumer: `experienceApi` (Page10).

### projects — `/api/v10/project` (`project.route.ts`) · Project · family B

GET `/get/:userId`; POST `/create` requires `{userId,projectName,category,priority,status}` (optional `githubClient,githubServer,liveLink` — if present must be valid http(s) URLs; enums validated → 400) → 201 `{message,project}`; PUT `/update/:id` (partial enum/URL validation + `runValidators`); DELETE `/delete/:id`. Consumer: `projectApi` (Page11; unwraps `{projects}`).

## 7. Admin-only & global (non-user-scoped) modules

### dutyTime — `/api/v11/office` (`dutyTime.routes.ts`) · `[authenticateToken, requireAdmin]` · DutySchedule · family C

| Route | Handler | Request | Response |
|---|---|---|---|
| POST `/create` | `createDutySchedule` | body `{date,day,session1?,session2?,groupMonitoring?{label,startTime,endTime}}` | 201 raw doc; errors→`next()` |
| GET `/get-all` | `getAllDutySchedules` | — | 200 raw array |
| PUT `/update/:id` | `updateDutySchedule` | param `id`, partial body | 200 raw doc; 404 `{message:'Duty not found'}` |
| POST `/update-schedule` | `updateAllDutySchedules` | ignores body; Asia/Dhaka (moment-timezone) rolls each day's date to next Sunday-week | 200 `{message}` |

Consumer: **none in my-dash frontend** (sister app `my-duty` per CORS; unverified). Vercel cron (`vercel.json`: Thu 17:59 UTC) targets this path but sends no cookie → likely 401 (**unverified**).

Orphaned: `dutyTime/scheduler.ts` — standalone script (not imported, no npm script): own Mongo connection, daily 00:00 Asia/Dhaka `node-cron`, schedules Discord webhook reminders 15 min before `SESSION_START_TIMES` (`app/utils/timeMapping.ts`: morning 01:55, afternoon 16:00, night 21:00) / groupMonitoring start via axios; defines duplicate schema pinned to collection `office`. `dutyTime/dailyNotifier.ts` — one-shot `node-schedule` job hardcoded to 18 Mar 2025, logs only. Both effectively dead unless run externally (unverified).

### mrdocz — `/api/v12/docs` (`mrdocz.routes.ts`) · Document · family A · **global, no userId**

POST `/`, GET `/`, GET `/:id`, PATCH `/:id`, DELETE `/:id` — handlers `createDocumentHandler` etc. Body `{name,url,category?}`; `url` unique. 201/200 `{success,data}`; DELETE 200 `{success,message}`; 404 `{success:false,message}`. `getAll` returns soft-deleted too (unfiltered `find()`). `softDeleteDocumentHandler` + service `markAsDeleted` exist but **no route registered**. Consumer: none in my-dash (sister `mrdocz` app per CORS; unverified).

### mrwebz — `/api/v13/webs` (`mrwebz/mrdocz.routes.ts` — files named mrdocz) · Website · family A · **global**

Clone of mrdocz plus `PATCH /:id/soft-delete` → `softDeleteWebsiteHandler`. DTOs additionally expose `isDeleted`. Consumer: none in my-dash.

### mypurchases — `/api/v14/taka` (`mypurchases.routes.ts`) · Product · family A · **global**

POST `/purchases`, GET `/purchases`, GET `/purchases/:id`, PUT `/purchases/:id`, DELETE `/purchases/:id` (via `PurchaseController`). Body `IProduct {name,url,purchaseDate,warranty?,guarantee?,price}`; responses include virtual `usingDays`. Consumer: none in my-dash.

## 8. TypeScript contracts & inconsistencies

- Backend: per-module `*.interface.ts` mirrors schema (with drift noted: skills `language` category missing from enum; experience `endDate` typed required vs optional in schema; notepad fields required in interface vs optional in schema; `plan.interface.ts` unused — live types are `src/app/types/plan.ts` + model enums; `nav-item.interface.ts` extends `Document` without importing it; `modules/utils/utils.interface.ts` never imported). Shared augmentation `src/app/types/express.d.ts`: `req.user?: IUser & {id?:string}`.
- Frontend: types duplicated in `src/types/*` **and** inside each `src/lib/*Api.ts`; `ProjectType.ts` orphaned vs live `ProjectTypes.ts`; `ApiOptions` defined 3×. Frontend/backend share **nothing** mechanically — a contract change requires editing both repos (backend interface+model+controller, frontend lib+types).
- Stubs/dead backend code: `user.service.ts` `getAllSkills/createSkill/updateSkill/deleteSkill` throw `Function not implemented.` (unused); `AuthService.UserWithStatic.isUserExists` declared, never implemented; `auth.zodValidation.ts:countrySchema` unused; `utils/timeMapping.ts:SESSION_END_TIMES` unused; `middleware/errorHandler.ts` unused.
- Unused backend deps: `firebase-admin` (zero imports), `build`, `run`; `axios`/`node-cron`/`date-fns` only in orphaned scheduler; `moment-timezone` only in dutyTime controller.
