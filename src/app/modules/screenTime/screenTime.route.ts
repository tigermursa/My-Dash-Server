import { Router } from 'express';
import {
  createSessionHandler,
  getSessionHandler,
  listSessionsHandler,
  upsertEntryHandler,
} from './screenTime.controller';

const ScreenTimeRouter = Router();

// Identity is token-derived in-controller; demo users are rejected at the
// mount in app.ts (blockDemoAccess) before reaching this router.
ScreenTimeRouter.get('/sessions', listSessionsHandler);
ScreenTimeRouter.post('/sessions', createSessionHandler);
ScreenTimeRouter.get('/sessions/:id', getSessionHandler);
ScreenTimeRouter.put('/sessions/:id/entries', upsertEntryHandler);

export default ScreenTimeRouter;
