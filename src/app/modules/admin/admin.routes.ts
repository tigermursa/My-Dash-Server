import { Router } from 'express';
import {
  authenticateToken,
  requireAdmin,
} from '../../middleware/authMiddleware';
import { blockDemoWrites } from '../../middleware/demoMiddleware';
import {
  approveUser,
  getUsersForAdmin,
  rejectUser,
} from './admin.controller';

const AdminRoutes = Router();

AdminRoutes.use(authenticateToken, blockDemoWrites, requireAdmin);

AdminRoutes.get('/users', getUsersForAdmin);
AdminRoutes.patch('/users/:id/approve', approveUser);
AdminRoutes.patch('/users/:id/reject', rejectUser);

export default AdminRoutes;
