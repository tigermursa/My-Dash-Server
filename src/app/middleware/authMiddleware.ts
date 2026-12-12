import { Request, Response, NextFunction, Router } from 'express';
import { verifyToken } from '../modules/auth/auth.services';
import { User } from '../modules/user/user.model';
import { NavItem } from '../modules/nav-items/nav-item.modal';

export type AuthenticatedRequest = Request;

interface DecodedToken {
  id: string;
  tokenVersion?: number;
}

/**
 * Verifies JWT cookie and loads live user state from the database.
 * Rejects deleted users or revoked tokens (tokenVersion mismatch).
 */
export const authenticateToken = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const token = req.cookies?.access_token;

    if (!token) {
      res
        .status(401)
        .json({ message: 'Unauthorized: Access token is required.' });
      return;
    }

    const decoded = (await verifyToken(token)) as DecodedToken;
    if (!decoded?.id) {
      res.status(401).json({ message: 'Unauthorized: Invalid token.' });
      return;
    }

    const user = await User.findById(decoded.id).select('-password');
    if (!user || user.isDeleted) {
      res.status(401).json({ message: 'Unauthorized: User not found.' });
      return;
    }

    const tokenVer = decoded.tokenVersion ?? 0;
    const userVer = user.tokenVersion ?? 0;
    if (tokenVer !== userVer) {
      res.status(401).json({
        message: 'Unauthorized: Session has been revoked. Please sign in again.',
        code: 'SESSION_REVOKED',
      });
      return;
    }

    req.user = user;
    next();
  } catch {
    res
      .status(401)
      .json({ message: 'Unauthorized: Invalid or expired token.' });
  }
};

/**
 * Blocks Salah Tracker record endpoints when the user has disabled the
 * feature (Settings nav toggle). Source of truth is the Salah Tracker
 * NavItem's `isShow`; users whose row doesn't exist yet fall back to the
 * legacy `User.salahTrackerEnabled` field (missing = enabled). Disabling
 * never deletes records. Preference GET/PUT routes are not guarded by this.
 */
export const requireSalahEnabled = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const user = req.user;
  if (!user) {
    res.status(401).json({ message: 'Unauthorized.' });
    return;
  }
  try {
    const item = await NavItem.findOne({
      userId: user._id,
      href: '/salah-tracker',
    })
      .select('isShow')
      .lean();
    const disabled =
      item !== null
        ? item.isShow === false
        : user.salahTrackerEnabled === false;
    if (disabled) {
      res.status(403).json({
        message: 'Daily Salah Tracker is disabled in Settings.',
        code: 'FEATURE_DISABLED',
      });
      return;
    }
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Ensures the authenticated user's account is approved.
 * Pending and rejected accounts are blocked from protected APIs.
 */
export const requireApproved = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void => {
  const user = req.user;
  if (!user) {
    res.status(401).json({ message: 'Unauthorized.' });
    return;
  }

  if (user.status === 'pending') {
    res.status(403).json({
      message: 'Forbidden: Your account is pending admin approval.',
      code: 'ACCOUNT_PENDING',
    });
    return;
  }

  if (user.status === 'rejected') {
    res.status(403).json({
      message: 'Forbidden: Your account has been rejected.',
      code: 'ACCOUNT_REJECTED',
    });
    return;
  }

  if (user.status !== 'approved') {
    res.status(403).json({ message: 'Forbidden: Account is not approved.' });
    return;
  }

  next();
};

/**
 * Ensures the authenticated user is an approved admin.
 */
export const requireAdmin = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void => {
  const user = req.user;
  if (!user || user.role !== 'admin' || user.status !== 'approved') {
    res.status(403).json({
      message: 'Forbidden: Admin access required.',
      code: 'ADMIN_REQUIRED',
    });
    return;
  }
  next();
};

/**
 * Enforces resource ownership using the authenticated user's ID.
 * Rejects mismatched userId/userID in params, query, or body for non-admin users,
 * and binds body userId/userID to the authenticated user.
 */
export const enforceUserOwnership = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void => {
  const user = req.user;
  if (!user) {
    res.status(401).json({ message: 'Unauthorized.' });
    return;
  }

  const authUserId = user._id.toString();

  const paramId = req.params?.userId || req.params?.userID;
  if (paramId && paramId !== authUserId) {
    res.status(403).json({
      message: 'Forbidden: You can only access your own resources.',
    });
    return;
  }

  const queryId =
    (req.query?.userId as string | undefined) ||
    (req.query?.userID as string | undefined);
  if (queryId && queryId !== authUserId) {
    res.status(403).json({
      message: 'Forbidden: You can only access your own resources.',
    });
    return;
  }

  if (req.body && typeof req.body === 'object') {
    const bodyUserId = req.body.userId || req.body.userID;
    if (bodyUserId && bodyUserId !== authUserId) {
      res.status(403).json({
        message: 'Forbidden: Cannot act on behalf of another user.',
      });
      return;
    }
  }

  next();
};

/**
 * Registers router.param handlers for :userId and :userID so every
 * user-scoped route enforces ownership against req.user._id.
 */
export function protectUserRouter(router: Router): Router {
  const checkParam = (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
    paramVal: string,
  ): void => {
    const authUserId = req.user?._id?.toString();
    if (!authUserId || paramVal !== authUserId) {
      res.status(403).json({
        message: 'Forbidden: You can only access your own resources.',
      });
      return;
    }
    next();
  };

  router.param('userId', checkParam);
  router.param('userID', checkParam);
  return router;
}
