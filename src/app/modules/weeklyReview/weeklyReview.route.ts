import { Router } from 'express';
import { getWeekHandler, putWeekHandler } from './weeklyReview.controller';

const WeeklyReviewRouter = Router();

// Identity is token-derived in-controller; demo blocked at the app.ts
// mount (blockDemoAccess) — reflections are personal and must never be
// stored on the shared demo account.
WeeklyReviewRouter.get('/week/:weekStart', getWeekHandler);
WeeklyReviewRouter.put('/week/:weekStart', putWeekHandler);

export default WeeklyReviewRouter;
