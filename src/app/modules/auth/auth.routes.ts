import express from 'express';
import { signup } from './auth.signup';
import { signin, demoSignin } from './auth.signin';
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

// Login route (IP + account rate limited)
const signinRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  message: 'Too many sign-in attempts. Please try again later.',
  keyFn: (req) => {
    const email =
      typeof req.body?.email === 'string'
        ? req.body.email.trim().toLowerCase()
        : '';
    return `${req.ip || 'unknown'}:${email}`;
  },
});

router.post('/signin', signinRateLimiter, signin);

// Public demo login (credentials stay server-side)
router.post('/demo-login', authRateLimiter, demoSignin);

// Logout route
router.post('/signout', authenticateToken, signout);

// Current authenticated user (allows pending/rejected to check live status)
router.get('/me', authenticateToken, (req: AuthenticatedRequest, res) => {
  res.status(200).json({
    success: true,
    data: req.user,
  });
});

export const AuthRoutes = router;
