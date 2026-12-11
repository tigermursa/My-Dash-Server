import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../middleware/authMiddleware';

export async function signout(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    // Revoke all outstanding tokens for this user (tokenVersion check in
    // authenticateToken) so a copied/stolen token dies on logout too.
    if (req.user) {
      req.user.tokenVersion = (req.user.tokenVersion ?? 0) + 1;
      await req.user.save();
    }
    res.clearCookie('access_token', {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
    });
    res.status(200).json({
      message: 'User has been logged out successfully!',
    });
  } catch (error) {
    next(error);
  }
}

// secure: process.env.NODE_ENV === 'production',
//       sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
