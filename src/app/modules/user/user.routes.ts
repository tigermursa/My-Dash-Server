import { Router, Response, NextFunction, Request, RequestHandler } from 'express';
import multer from 'multer';
import {
  getUserByIDController,
  deleteUserByIDController,
  updateUserByIDController,
  toggleUserDeleteStatusController,
  getDeletedUsersController,
  updateOwnProfileController,
  changeOwnPasswordController,
  uploadProfileImageController,
} from './user.controller';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_PROFILE_IMAGE_BYTES,
} from './cloudinary.util';
import {
  AuthenticatedRequest,
  authenticateToken,
  requireAdmin,
  requireApproved,
} from '../../middleware/authMiddleware';
import { blockDemoWrites } from '../../middleware/demoMiddleware';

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
  blockDemoWrites,
  updateOwnProfileController,
);
UserRoutes.post(
  '/me/change-password',
  authenticateToken,
  requireApproved,
  blockDemoWrites,
  changeOwnPasswordController,
);
// Server-side profile photo upload (memory storage; validated again in controller)
const profileImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PROFILE_IMAGE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG or WebP images are supported'));
    }
  },
});

const uploadSingleProfileImage: RequestHandler = (req, res, next) => {
  profileImageUpload.single('image')(req, res, (error) => {
    if (error) {
      const message =
        (error as multer.MulterError).code === 'LIMIT_FILE_SIZE'
          ? 'Image must be at most 5 MB'
          : error.message || 'Invalid image file';
      return res.status(400).json({ success: false, message });
    }
    return next();
  });
};

UserRoutes.post(
  '/me/profile-image',
  authenticateToken,
  requireApproved,
  blockDemoWrites,
  uploadSingleProfileImage,
  uploadProfileImageController,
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
