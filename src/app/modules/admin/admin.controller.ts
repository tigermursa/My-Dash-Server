import { Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { User } from '../user/user.model';
import { AuthenticatedRequest } from '../../middleware/authMiddleware';

export const getUsersForAdmin = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const statusFilter = req.query.status as string | undefined;
    const query: Record<string, unknown> = { isDeleted: { $ne: true } };

    if (
      statusFilter &&
      ['pending', 'approved', 'rejected'].includes(statusFilter)
    ) {
      query.status = statusFilter;
    }

    const users = await User.find(query)
      .select('-password')
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      data: users,
    });
  } catch (error) {
    next(error);
  }
};

export const approveUser = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, message: 'Invalid user ID.' });
      return;
    }

    const targetUser = await User.findById(id).select('-password');
    if (!targetUser || targetUser.isDeleted) {
      res.status(404).json({ success: false, message: 'User not found.' });
      return;
    }

    if (targetUser.role === 'admin') {
      res.status(400).json({
        success: false,
        message: 'Cannot modify admin account status.',
      });
      return;
    }

    if (targetUser.status === 'approved') {
      res.status(409).json({
        success: false,
        message: 'User is already approved.',
      });
      return;
    }

    targetUser.status = 'approved';
    targetUser.approvedAt = new Date();
    targetUser.approvedBy = req.user?._id ?? null;
    targetUser.rejectedAt = null;
    await targetUser.save();

    res.status(200).json({
      success: true,
      message: 'User approved successfully.',
      data: targetUser,
    });
  } catch (error) {
    next(error);
  }
};

export const rejectUser = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, message: 'Invalid user ID.' });
      return;
    }

    const targetUser = await User.findById(id).select('-password');
    if (!targetUser || targetUser.isDeleted) {
      res.status(404).json({ success: false, message: 'User not found.' });
      return;
    }

    if (targetUser.role === 'admin') {
      res.status(400).json({
        success: false,
        message: 'Cannot reject admin account.',
      });
      return;
    }

    if (targetUser.status === 'rejected') {
      res.status(409).json({
        success: false,
        message: 'User is already rejected.',
      });
      return;
    }

    targetUser.status = 'rejected';
    targetUser.rejectedAt = new Date();
    // Revoke any active sessions/JWTs immediately
    targetUser.tokenVersion = (targetUser.tokenVersion ?? 0) + 1;
    await targetUser.save();

    res.status(200).json({
      success: true,
      message: 'User rejected successfully.',
      data: targetUser,
    });
  } catch (error) {
    next(error);
  }
};
