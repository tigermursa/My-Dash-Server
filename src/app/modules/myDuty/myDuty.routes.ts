import { Router } from 'express';
import { getMyDutyScheduleHandler } from './myDuty.controller';

// Mounted in app.ts behind authenticateToken + requireAdmin (role/status
// are re-read from the DB by authenticateToken, never from the client).
const MyDutyRoutes = Router();

MyDutyRoutes.get('/schedule', getMyDutyScheduleHandler);

export default MyDutyRoutes;
