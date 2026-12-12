import { Router, Response, NextFunction } from 'express';
import {
  getUserByIDController,
  deleteUserByIDController,
  updateUserByIDController,
  toggleUserDeleteStatusController,
  getDeletedUsersController,
  updateOwnProfileController,
  changeOwnPasswordController,
  uploadSignatureController,
} from './user.controller';
import {
  AuthenticatedRequest,
  authenticateToken,
  requireAdmin,
  requireApproved,
} from '../../middleware/authMiddleware';

const UserRoutes = Router();

const requireSelfOrAdmin = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void => {
  const authUser = req.user;
  if (!authUser) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }
  if (authUser.role !== 'admin' && authUser._id.toString() !== req.params.id) {
    res.status(403).json({
      success: false,
      message: 'Forbidden: Cannot access another user profile.',
    });
    return;
  }
  next();
};

UserRoutes.get(
  '/get-user/:id',
  authenticateToken,
  requireSelfOrAdmin,
  getUserByIDController,
);

// Self-service account settings (identity derived from token, never client ids)
UserRoutes.patch(
  '/me/profile',
  authenticateToken,
  requireApproved,
  updateOwnProfileController,
);
UserRoutes.post(
  '/me/change-password',
  authenticateToken,
  requireApproved,
  changeOwnPasswordController,
);
UserRoutes.post(
  '/me/upload-signature',
  authenticateToken,
  requireApproved,
  uploadSignatureController,
);

// Admin-only user management routes
UserRoutes.delete(
  '/delete-user/:id',
  authenticateToken,
  requireAdmin,
  deleteUserByIDController,
);
UserRoutes.put(
  '/update-user/:id',
  authenticateToken,
  requireAdmin,
  updateUserByIDController,
);
UserRoutes.patch(
  '/user/:id/toggle-delete',
  authenticateToken,
  requireAdmin,
  toggleUserDeleteStatusController,
);
UserRoutes.get(
  '/users/deleted',
  authenticateToken,
  requireAdmin,
  getDeletedUsersController,
);

export default UserRoutes;
