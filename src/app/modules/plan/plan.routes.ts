// routes/plan.routes.ts
import express from 'express';
import {
  createTaskHandler,
  toggleTaskFieldHandler,
  deleteTaskHandler,
  getTasksHandler,
  updateTaskTextHandler,
  reorderTasksHandler,
} from './plan.controller';
import { authenticateToken } from '../../middleware/authMiddleware';
import { demoPlanGuard } from '../../middleware/demoMiddleware';

const PlanRoutes = express.Router();

PlanRoutes.post('/create', demoPlanGuard, createTaskHandler);
PlanRoutes.patch('/tasks/important', demoPlanGuard, toggleTaskFieldHandler('important'));
PlanRoutes.patch('/tasks/completed', demoPlanGuard, toggleTaskFieldHandler('isCompleted'));
PlanRoutes.patch('/tasks/text', demoPlanGuard, updateTaskTextHandler);
PlanRoutes.patch('/tasks/reorder', demoPlanGuard, reorderTasksHandler);
PlanRoutes.delete('/tasks/delete', demoPlanGuard, deleteTaskHandler);
PlanRoutes.get('/tasks/:userID', authenticateToken, getTasksHandler);

export default PlanRoutes;
