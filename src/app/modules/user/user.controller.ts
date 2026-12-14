import { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import bcryptjs from 'bcryptjs';
import jwt from 'jsonwebtoken';
import ms from 'ms';
import {
  deleteUserByID,
  getDeletedUsers,
  getUserByID,
  getUserWithPassword,
  setUserPassword,
  toggleUserDeleteStatus,
  updateOwnProfile,
  updateUserByID,
} from './user.service';
import {
  MAX_PROFILE_IMAGE_BYTES,
  derivePublicIdFromUrl,
  destroyProfileImage,
  detectImageType,
  getCloudinaryCloudName,
  isCloudinaryConfigured,
  isPresetAvatarUrl,
  uploadProfileImageBuffer,
} from './cloudinary.util';

export const getUserByIDController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<any> => {
  try {
    const { id } = req.params;
    const user = await getUserByID(new Types.ObjectId(id));

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    res.status(200).json({
      success: true,
      message: 'User fetched successfully',
      data: user,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteUserByIDController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<any> => {
  try {
    const { id } = req.params;
    const user = await deleteUserByID(new Types.ObjectId(id));

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    res.status(200).json({
      success: true,
      message: 'User deleted successfully',
    });
  } catch (error) {
    next(error);
  }
};

export const updateUserByIDController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<any> => {
  try {
    const { id } = req.params;
    const {
      role: _role,
      status: _status,
      tokenVersion: _tokenVersion,
      approvedAt: _approvedAt,
      approvedBy: _approvedBy,
      rejectedAt: _rejectedAt,
      isDemo: _isDemo, // server-owned demo flag/counters: never mass-assignable
      demoTodoCount: _demoTodoCount,
      demoNoteSlot: _demoNoteSlot,
      password: _password, // never mass-assign credentials (plaintext risk)
      ...safeBody
    } = req.body || {};
    const updatedUser = await updateUserByID(new Types.ObjectId(id), safeBody);

    if (!updatedUser) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    res.status(200).json({
      success: true,
      message: 'User updated successfully',
      data: updatedUser,
    });
  } catch (error) {
    next(error);
  }
};

export const toggleUserDeleteStatusController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<any> => {
  try {
    const { id } = req.params;
    const user = await toggleUserDeleteStatus(new Types.ObjectId(id));

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    res.status(200).json({
      success: true,
      message: `User ${user.isDeleted ? 'marked as deleted' : 'restored'}`,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Self-service profile update. Identity comes from the verified token
 * (req.user set by authenticateToken) — never from client-supplied ids.
 * Email is read-only: a differing `email` in the body is rejected.
 */
export const updateOwnProfileController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<any> => {
  try {
    const authUserId = (req as any).user?._id as Types.ObjectId | undefined;
    if (!authUserId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    const current = await getUserWithPassword(authUserId);
    if (!current) {
      return res
        .status(404)
        .json({ success: false, message: 'User not found' });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    if (body.email !== undefined && body.email !== current.email) {
      return res.status(400).json({
        success: false,
        message: 'Email cannot be changed',
      });
    }

    const updateData: {
      username?: string;
      profileImage?: string;
      profileImagePublicId?: string;
    } = {};

    if (body.username !== undefined) {
      if (typeof body.username !== 'string' || !body.username.trim()) {
        return res.status(400).json({
          success: false,
          message: 'Name must not be empty',
        });
      }
      if (body.username.trim().length > 50) {
        return res.status(400).json({
          success: false,
          message: 'Name must be at most 50 characters',
        });
      }
      updateData.username = body.username.trim();
    }

    if (body.profileImage !== undefined) {
      if (
        typeof body.profileImage !== 'string' ||
        !body.profileImage ||
        body.profileImage.length > 2048
      ) {
        return res.status(400).json({
          success: false,
          message: 'Invalid profile image',
        });
      }
      const cloudName = getCloudinaryCloudName();
      const cloudPrefix = cloudName
        ? `https://res.cloudinary.com/${cloudName}/image/upload/`
        : null;
      const isCurrentImage = body.profileImage === current.profileImage;
      const isPresetAvatar = isPresetAvatarUrl(body.profileImage);
      const isOurCloudinaryImage =
        cloudPrefix !== null && body.profileImage.startsWith(cloudPrefix);
      if (!isCurrentImage && !isPresetAvatar && !isOurCloudinaryImage) {
        return res.status(400).json({
          success: false,
          message: 'Profile image must be uploaded through the app',
        });
      }
      updateData.profileImage = body.profileImage;
      // Preset avatars carry no upload public_id; any client-supplied one is
      // ignored so the previously uploaded image reference is preserved.
      if (!isPresetAvatar && typeof body.profileImagePublicId === 'string' && body.profileImagePublicId) {
        if (body.profileImagePublicId.length > 255) {
          return res.status(400).json({
            success: false,
            message: 'Invalid profile image reference',
          });
        }
        updateData.profileImagePublicId = body.profileImagePublicId;
      } else if (isOurCloudinaryImage && !isCurrentImage) {
        updateData.profileImagePublicId =
          derivePublicIdFromUrl(body.profileImage) ?? undefined;
      }
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Nothing to update',
      });
    }

    const updatedUser = await updateOwnProfile(authUserId, updateData);
    if (!updatedUser) {
      return res
        .status(404)
        .json({ success: false, message: 'User not found' });
    }

    // Clean up the replaced Cloudinary image (best effort) — only when a
    // newly uploaded image (with its own public_id) replaces the old one.
    // Selecting a preset avatar sets no public_id, so a previously uploaded
    // photo is deliberately NOT deleted.
    const oldPublicId = current.profileImagePublicId;
    if (
      updateData.profileImagePublicId &&
      oldPublicId &&
      oldPublicId !== updateData.profileImagePublicId &&
      updateData.profileImage !== current.profileImage
    ) {
      await destroyProfileImage(oldPublicId);
    }

    return res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      data: updatedUser,
    });
  } catch (error) {
    next(error);
  }
};

const passwordValidationError = (password: unknown): string | null => {
  if (typeof password !== 'string' || password.length < 8)
    return 'Password must be at least 8 characters';
  if (!/[A-Z]/.test(password))
    return 'Password must contain at least one uppercase letter';
  if (!/[0-9]/.test(password))
    return 'Password must contain at least one number';
  if (!/[!@#$%^&*(),.?":{}|<>]/.test(password))
    return 'Password must contain at least one special character';
  return null;
};

/**
 * Change password: verifies current password, validates the new one with
 * the same rules as signup, stores bcrypt hash, bumps tokenVersion
 * (revoking all other sessions) and re-issues the current session cookie.
 */
export const changeOwnPasswordController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<any> => {
  try {
    const authUserId = (req as any).user?._id as Types.ObjectId | undefined;
    if (!authUserId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    const { currentPassword, newPassword } = (req.body ?? {}) as {
      currentPassword?: unknown;
      newPassword?: unknown;
    };
    if (typeof currentPassword !== 'string' || !currentPassword) {
      return res.status(400).json({
        success: false,
        message: 'Current password is required',
      });
    }
    const validationError = passwordValidationError(newPassword);
    if (validationError) {
      return res.status(400).json({ success: false, message: validationError });
    }

    const user = await getUserWithPassword(authUserId);
    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: 'User not found' });
    }
    if (!bcryptjs.compareSync(currentPassword, user.password)) {
      return res.status(401).json({
        success: false,
        message: 'Current password is incorrect',
      });
    }

    if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not defined');
    const hashed = bcryptjs.hashSync(newPassword as string, 10);
    const updated = await setUserPassword(authUserId, hashed);
    if (!updated) {
      return res
        .status(404)
        .json({ success: false, message: 'User not found' });
    }

    const expiresIn = process.env.JWT_EXPIRES_IN || '30d';
    const token = jwt.sign(
      { id: updated._id, tokenVersion: updated.tokenVersion ?? 0 },
      process.env.JWT_SECRET,
      { expiresIn },
    );
    const maxAge: number = (ms as unknown as (value: string) => number)(expiresIn);
    res.cookie('access_token', token, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      maxAge,
    });

    return res.status(200).json({
      success: true,
      message: 'Password changed successfully. Other sessions have been signed out.',
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Server-side profile photo upload (multipart, parsed by multer in the
 * route). Validates size + real image type from magic bytes, uploads to
 * Cloudinary via the SDK, saves URL + public_id on the token user's record,
 * and cleans up the replaced image. Identity comes from the token only.
 */
export const uploadProfileImageController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<any> => {
  try {
    const authUserId = (req as any).user?._id as Types.ObjectId | undefined;
    if (!authUserId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
    if (!isCloudinaryConfigured()) {
      return res.status(500).json({
        success: false,
        message:
          'Image upload is not configured on the server (set CLOUDINARY_URL)',
      });
    }
    const file = (req as any).file as
      | { buffer: Buffer; size: number }
      | undefined;
    if (!file?.buffer?.length) {
      return res.status(400).json({
        success: false,
        message: 'No image file provided',
      });
    }
    if (file.buffer.length > MAX_PROFILE_IMAGE_BYTES) {
      return res.status(400).json({
        success: false,
        message: 'Image must be at most 5 MB',
      });
    }
    if (!detectImageType(file.buffer)) {
      return res.status(400).json({
        success: false,
        message: 'Only JPG, PNG or WebP images are supported',
      });
    }

    const current = await getUserWithPassword(authUserId);
    if (!current) {
      return res
        .status(404)
        .json({ success: false, message: 'User not found' });
    }

    let uploaded;
    try {
      uploaded = await uploadProfileImageBuffer(file.buffer);
    } catch {
      return res.status(502).json({
        success: false,
        message: 'Image upload failed. Please try again.',
      });
    }

    const updatedUser = await updateOwnProfile(authUserId, {
      profileImage: uploaded.secure_url,
      profileImagePublicId: uploaded.public_id,
    });
    if (!updatedUser) {
      return res
        .status(404)
        .json({ success: false, message: 'User not found' });
    }

    const oldPublicId = current.profileImagePublicId;
    if (oldPublicId && oldPublicId !== uploaded.public_id) {
      await destroyProfileImage(oldPublicId);
    }

    return res.status(200).json({
      success: true,
      message: 'Profile image updated successfully',
      data: updatedUser,
    });
  } catch (error) {
    next(error);
  }
};

// New controller to fetch deleted users
export const getDeletedUsersController = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<any> => {
  try {
    const deletedUsers = await getDeletedUsers();

    res.status(200).json({
      success: true,
      data: deletedUsers,
    });
  } catch (error) {
    next(error);
  }
};
