import express from 'express';
import { signup } from './auth.signup';
import { signin } from './auth.signin';
import { signout } from './auth.signout';
import { createRateLimiter } from '../../middleware/rateLimiter';
import {
  AuthenticatedRequest,
  authenticateToken,
} from '../../middleware/authMiddleware';

const router = express.Router();

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: 25,
  message: 'Too many authentication attempts. Please try again later.',
});

// Signup route
router.post('/signup', authRateLimiter, signup);

// Login route
router.post('/signin', authRateLimiter, signin);

// Logout route
router.post('/signout', signout);

// Current authenticated user (allows pending/rejected to check live status)
router.get('/me', authenticateToken, (req: AuthenticatedRequest, res) => {
  res.status(200).json({
    success: true,
    data: req.user,
  });
});

export const AuthRoutes = router;
