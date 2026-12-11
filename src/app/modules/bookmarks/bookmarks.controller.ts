import { Request, Response } from 'express';
import * as bookmarkService from './bookmarks.service';
import { IBookmark } from './bookmarks.interface';
import { User } from '../user/user.model';
import mongoose from 'mongoose';

const isValidObjectId = (id: string): boolean =>
  mongoose.Types.ObjectId.isValid(id);

export const BOOKMARK_EDITABLE_FIELDS = [
  'name',
  'url',
  'category',
  'description',
  'tags',
  'favorite',
] as const;

const isValidHttpUrl = (value: unknown): boolean => {
  if (typeof value !== 'string') return false;
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
};

/** Returns an error message, or null when valid. Partial=true for updates. */
const validateBookmarkData = (
  data: Record<string, unknown>,
  partial: boolean,
): string | null => {
  if (!partial) {
    if (!data.name || typeof data.name !== 'string' || !data.name.trim())
      return 'Name is required';
    if (!data.url) return 'URL is required';
  }
  if (data.name !== undefined && (typeof data.name !== 'string' || !data.name.trim()))
    return 'Name is required';
  if (data.url !== undefined && !isValidHttpUrl(data.url))
    return 'URL must be a valid http(s) link';
  if (
    data.category !== undefined &&
    (typeof data.category !== 'string' ||
      !data.category.trim() ||
      data.category.length > 60)
  )
    return 'Category must be 1-60 characters';
  if (
    data.description !== undefined &&
    (typeof data.description !== 'string' || data.description.length > 500)
  )
    return 'Description must be at most 500 characters';
  if (
    data.tags !== undefined &&
    (!Array.isArray(data.tags) ||
      data.tags.some((tag) => typeof tag !== 'string' || tag.length > 40) ||
      data.tags.length > 20)
  )
    return 'Tags must be an array of up to 20 short strings';
  if (data.favorite !== undefined && typeof data.favorite !== 'boolean')
    return 'Favorite must be a boolean';
  return null;
};

/** Keep only editable fields (never userId/_id/timestamps from the client). */
const sanitizeBookmarkData = (
  body: Record<string, unknown>,
): Record<string, unknown> => {
  const data: Record<string, unknown> = {};
  for (const field of BOOKMARK_EDITABLE_FIELDS) {
    if (body[field] !== undefined) data[field] = body[field];
  }
  if (typeof data.name === 'string') data.name = data.name.trim();
  if (typeof data.url === 'string') data.url = data.url.trim();
  if (typeof data.category === 'string')
    data.category = data.category.trim() || 'Other';
  if (Array.isArray(data.tags))
    data.tags = (data.tags as string[])
      .map((tag) => tag.trim())
      .filter(Boolean)
      .slice(0, 20);
  return data;
};

export const getAllBookmarks = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { userId } = req.params;
    if (!userId) {
      res.status(400).json({ message: 'User ID is required' });
      return;
    }
    const userExists = await User.findById(userId).exec();
    if (!userExists || userExists.isDeleted) {
      res.status(404).json({ message: 'Invalid User ID' });
      return;
    }
    const bookmarks = await bookmarkService.getAllBookmarks(userId);
    res
      .status(200)
      .json({ message: 'Bookmarks fetched successfully', bookmarks });
  } catch (error) {
    res
      .status(500)
      .json({
        message:
          error instanceof Error
            ? error.message
            : 'An unexpected error occurred',
      });
  }
};

export const createBookmark = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { userId } = req.body;
    const bookmarkData = sanitizeBookmarkData(req.body);
    if (!userId) {
      res.status(400).json({ message: 'User ID is required' });
      return;
    }
    const validationError = validateBookmarkData(bookmarkData, false);
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }
    if (!isValidObjectId(userId)) {
      res.status(400).json({ message: 'Invalid User ID format' });
      return;
    }
    const userExists = await User.findById(userId).exec();
    if (!userExists || userExists.isDeleted) {
      res.status(404).json({ message: 'Invalid User ID' });
      return;
    }
    const newBookmark = await bookmarkService.createBookmark({
      ...bookmarkData,
      userId,
    } as IBookmark);
    res
      .status(201)
      .json({
        message: 'Bookmark created successfully',
        bookmark: newBookmark,
      });
  } catch (error) {
    res
      .status(500)
      .json({
        message:
          error instanceof Error
            ? error.message
            : 'An unexpected error occurred',
      });
  }
};

export const updateBookmark = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { userId } = req.body;
    const { id } = req.params;
    if (!userId) {
      res.status(400).json({ message: 'User ID is required' });
      return;
    }
    const userExists = await User.findById(userId).exec();
    if (!userExists || userExists.isDeleted) {
      res.status(404).json({ message: 'Invalid User ID' });
      return;
    }
    if (!isValidObjectId(userId)) {
      res.status(400).json({ message: 'Invalid User ID format' });
      return;
    }
    const updateData = sanitizeBookmarkData(req.body) as Partial<IBookmark>;
    const validationError = validateBookmarkData(updateData, true);
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }
    const updatedBookmark = await bookmarkService.updateBookmark(
      userId,
      id,
      updateData,
    );
    if (!updatedBookmark) {
      res.status(404).json({ message: 'Bookmark not found' });
      return;
    }
    res
      .status(200)
      .json({
        message: 'Bookmark updated successfully',
        bookmark: updatedBookmark,
      });
  } catch (error) {
    res
      .status(500)
      .json({
        message:
          error instanceof Error
            ? error.message
            : 'An unexpected error occurred',
      });
  }
};

export const deleteBookmark = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { userId } = req.body;
    const { id } = req.params;
    if (!userId) {
      res.status(400).json({ message: 'User ID is required' });
      return;
    }
    const userExists = await User.findById(userId).exec();
    if (!userExists || userExists.isDeleted) {
      res.status(404).json({ message: 'Invalid User ID' });
      return;
    }
    const deletedBookmark = await bookmarkService.deleteBookmark(userId, id);
    if (!deletedBookmark) {
      res.status(404).json({ message: 'Bookmark not found' });
      return;
    }
    res.status(200).json({ message: 'Bookmark deleted successfully' });
  } catch (error) {
    res
      .status(500)
      .json({
        message:
          error instanceof Error
            ? error.message
            : 'An unexpected error occurred',
      });
  }
};
