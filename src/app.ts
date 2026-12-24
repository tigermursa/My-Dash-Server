import cors from 'cors';
import express, { Application, NextFunction, Request, Response } from 'express';
import morgan from 'morgan';
import path from 'path';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
dotenv.config();

import navItemRoutes from './app/modules/nav-items/nav-item.route';
import { AuthRoutes } from './app/modules/auth/auth.routes';
import UserRoutes from './app/modules/user/user.routes';
import AdminRoutes from './app/modules/admin/admin.routes';
import NotepadRoutes from './app/modules/notepad/notepad.route';
import SkillRouter from './app/modules/skills/skill.routes';
import JobApplicationRouter from './app/modules/job-tracker/jobtracker.routes';
import BookmarkRouter from './app/modules/bookmarks/bookmarks.route';
import DateEventRouter from './app/modules/events/dateEvents.route';
import ExperienceRouter from './app/modules/experience/experience.routes';
import ProjectRouter from './app/modules/projects/project.route';
import PlanRoutes from './app/modules/plan/plan.routes';
import DutyTimeRoutes from './app/modules/dutyTime/dutyTime.routes';
import MrDoczROutes from './app/modules/mrdocz/mrdocz.routes';
import MrWebzRoutes from './app/modules/mrwebz/mrdocz.routes';
import MyPurchases from './app/modules/mypurchases/mypurchases.routes';
import IdeaRouter from './app/modules/ideas/ideas.route';
import NotesRouter from './app/modules/notes/notes.route';
import SalahRouter from './app/modules/salah/salah.route';
import MyDutyRoutes from './app/modules/myDuty/myDuty.routes';
import ScreenTimeRouter from './app/modules/screenTime/screenTime.route';
import BankRouter from './app/modules/bank/bank.route';
import WeeklyReviewRouter from './app/modules/weeklyReview/weeklyReview.route';
import WeeklyReviewMaintenanceRouter from './app/modules/weeklyReview/weeklyReview.maintenance';
import PortfolioRouter from './app/modules/portfolio/portfolio.route';
import YouTubeRouter from './app/modules/youtube/youtube.route';
import {
  CORS_ORIGINS,
  csrfOriginGuard,
  normalizeOrigin,
  rejectOperatorKeys,
  securityHeaders,
} from './app/middleware/securityMiddleware';
import {
  authenticateToken,
  enforceUserOwnership,
  protectUserRouter,
  requireAdmin,
  requireApproved,
} from './app/middleware/authMiddleware';
import { blockDemoAccess, blockDemoWrites } from './app/middleware/demoMiddleware';

const app: Application = express();

// Do not advertise the framework in responses (minor info disclosure).
app.disable('x-powered-by');

// Single reverse-proxy hop (Vercel) so req.ip / secure detection are correct
app.set('trust proxy', 1);

// Middleware for logging
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use(securityHeaders);
app.use(
  cors({
    // Exact origin allowlist (web apps + Electron `app://my-dash`); never `*`
    // because credentialed (httpOnly cookie) requests are used.
    origin: CORS_ORIGINS,
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
);

app.use(cookieParser());
// 5mb accommodates vector drawing JSON on note saves (validated per-element in notes.controller)
app.use(express.json({ limit: '5mb' }));

// CSRF origin check + NoSQL operator-key rejection for all API traffic
app.use('/api', csrfOriginGuard, rejectOperatorKeys);

const protectedUserScope = [
  authenticateToken,
  requireApproved,
  enforceUserOwnership,
];

// Auth & User routes
app.use('/api/v2/user', AuthRoutes);
app.use('/api/v2/user', UserRoutes);
app.use('/api/v2/admin', AdminRoutes);

// Protected user-scoped feature routes.
// Demo accounts are read-only except Todo (v3, route-guarded) and the single
// shared note (v4/v16, route-guarded): blockDemoWrites rejects demo writes on
// every other mount while letting GETs through.
app.use('/api/v1/nav-items', ...protectedUserScope, blockDemoWrites, protectUserRouter(navItemRoutes));
app.use('/api/v3/plan', ...protectedUserScope, protectUserRouter(PlanRoutes));
app.use('/api/v4/notepad', ...protectedUserScope, protectUserRouter(NotepadRoutes));
app.use('/api/v5/skills', ...protectedUserScope, blockDemoWrites, protectUserRouter(SkillRouter));
app.use('/api/v6/jobs', ...protectedUserScope, blockDemoWrites, protectUserRouter(JobApplicationRouter));
app.use('/api/v7/bookmarks', ...protectedUserScope, blockDemoWrites, protectUserRouter(BookmarkRouter));
app.use('/api/v8/events', ...protectedUserScope, blockDemoWrites, protectUserRouter(DateEventRouter));
app.use('/api/v9/experience', ...protectedUserScope, blockDemoWrites, protectUserRouter(ExperienceRouter));
app.use('/api/v10/project', ...protectedUserScope, blockDemoWrites, protectUserRouter(ProjectRouter));
app.use('/api/v11/office', authenticateToken, requireAdmin, DutyTimeRoutes);
app.use('/api/v12/docs', ...protectedUserScope, blockDemoWrites, protectUserRouter(MrDoczROutes));
app.use('/api/v13/webs', ...protectedUserScope, blockDemoWrites, protectUserRouter(MrWebzRoutes));
app.use('/api/v14/taka', ...protectedUserScope, blockDemoWrites, protectUserRouter(MyPurchases));
app.use('/api/v15/ideas', ...protectedUserScope, blockDemoWrites, protectUserRouter(IdeaRouter));
app.use('/api/v16/notes', ...protectedUserScope, protectUserRouter(NotesRouter));
// Salah: identity derived from token in-controller (no :userId param to trust);
// record routes additionally gated by requireSalahEnabled inside the router.
app.use('/api/v17/salah', authenticateToken, requireApproved, blockDemoWrites, SalahRouter);
// My Duty: weekly schedule bundled server-side (modules/myDuty/data.json),
// served only to approved admins — requireAdmin reads the DB-loaded user.
app.use('/api/v18/my-duty', authenticateToken, requireAdmin, MyDutyRoutes);
// Screen Time Tracker: token-derived identity (no :userId param); demo
// accounts are blocked entirely (reads + writes) with DEMO_RESTRICTED.
app.use('/api/v19/screen-time', authenticateToken, requireApproved, blockDemoAccess, ScreenTimeRouter);
// Bank: token-derived identity (no :userId param trust), demo fully
// blocked, account numbers AES-256-GCM encrypted server-side (see
// modules/bank/bankCrypto.ts). Admins get no access to others' bank data.
app.use('/api/v20/bank', authenticateToken, requireApproved, blockDemoAccess, BankRouter);
// Weekly Review: private reflections + goal selections, token-derived
// identity; demo blocked entirely (shared account must not store them).
app.use('/api/v21/weekly-review', authenticateToken, requireApproved, blockDemoAccess, WeeklyReviewRouter);
// Server-only maintenance (Vercel Cron): Bearer CRON_SECRET, no JWT.
// Daily completed-task retention cleanup (see weeklyReview.cleanup.ts).
app.use('/api/internal', WeeklyReviewMaintenanceRouter);
// Portfolio: public endpoints are rate-limited with NO auth (public site,
// different origin — see PORTFOLIO_ORIGINS in securityMiddleware); admin
// routes inside the router enforce authenticateToken+approved+admin.
app.use('/api/v22/portfolio', PortfolioRouter);
// YouTube Watchlist: token-derived identity (no :userId param trust);
// demo accounts are read-only (blockDemoWrites — GETs pass, writes 403).
app.use('/api/v23/youtube', authenticateToken, requireApproved, blockDemoWrites, YouTubeRouter);

// Root route for serving status page
app.get('/', (_req: Request, res: Response) => {
  const filePath = path.join(process.cwd(), 'views', 'status.html');
  res.sendFile(filePath);
});

// Global error handling middleware
app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  // Defensive CORS headers: if any middleware/route error bypassed the cors
  // layer, an allowlisted Origin must still receive ACAO (otherwise the
  // browser reports a CORS error instead of the real 4xx/5xx).
  const origin = req.headers.origin;
  if (origin && CORS_ORIGINS.includes(normalizeOrigin(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }
  // CustomError sets `statusCode`; older code read only `status` (→ all 500s)
  const status = err.statusCode || err.status || 500;
  res.status(status).json({
    success: false,
    // Never leak internal error details (DB/parser messages) on 5xx
    message:
      status >= 500 ? 'Internal Server Error' : err.message || 'Request failed',
  });
});

export default app;
