import { Request, Response } from 'express';
import { IIdea } from './ideas.interface';
import * as ideaService from './ideas.service';
import { User } from '../user/user.model';
import mongoose from 'mongoose';

const isValidObjectId = (id: string): boolean =>
  mongoose.Types.ObjectId.isValid(id);

const EDITABLE_FIELDS = [
  'title',
  'content',
  'category',
  'tags',
  'pinned',
  'archived',
] as const;

const validateIdeaData = (
  data: Record<string, unknown>,
  partial: boolean,
): string | null => {
  if (!partial && (!data.title || typeof data.title !== 'string' || !data.title.trim()))
    return 'Title is required';
  if (
    data.title !== undefined &&
    (typeof data.title !== 'string' || !data.title.trim() || data.title.length > 200)
  )
    return 'Title must be 1-200 characters';
  if (
    data.content !== undefined &&
    (typeof data.content !== 'string' || data.content.length > 20000)
  )
    return 'Content must be at most 20000 characters';
  if (
    data.category !== undefined &&
    data.category !== null &&
    data.category !== '' &&
    (typeof data.category !== 'string' || data.category.length > 60)
  )
    return 'Category must be at most 60 characters';
  if (
    data.tags !== undefined &&
    (!Array.isArray(data.tags) ||
      data.tags.some((t) => typeof t !== 'string' || t.length > 40) ||
      data.tags.length > 20)
  )
    return 'Tags must be an array of up to 20 short strings';
  if (data.pinned !== undefined && typeof data.pinned !== 'boolean')
    return 'Pinned must be a boolean';
  if (data.archived !== undefined && typeof data.archived !== 'boolean')
    return 'Archived must be a boolean';
  return null;
};

const sanitizeIdeaData = (
  body: Record<string, unknown>,
): Record<string, unknown> => {
  const data: Record<string, unknown> = {};
  for (const field of EDITABLE_FIELDS) {
    if (body[field] !== undefined) data[field] = body[field];
  }
  if (typeof data.title === 'string') data.title = data.title.trim();
  if (typeof data.category === 'string')
    data.category = data.category.trim() || undefined;
  if (Array.isArray(data.tags))
    data.tags = (data.tags as string[])
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 20);
  return data;
};

const checkUser = async (res: Response, userId: string): Promise<boolean> => {
  if (!userId) {
    res.status(400).json({ message: 'User ID is required' });
    return false;
  }
  if (!isValidObjectId(userId)) {
    res.status(400).json({ message: 'Invalid User ID format' });
    return false;
  }
  const userExists = await User.findById(userId).exec();
  if (!userExists || userExists.isDeleted) {
    res.status(404).json({ message: 'Invalid User ID' });
    return false;
  }
  return true;
};

const serverError = (res: Response, error: unknown) =>
  res.status(500).json({
    message:
      error instanceof Error ? error.message : 'An unexpected error occurred',
  });

export const getAllIdeas = async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId } = req.params;
    if (!(await checkUser(res, userId))) return;
    const ideas = await ideaService.getAllIdeas(userId);
    res.status(200).json({ message: 'Ideas fetched successfully', ideas });
  } catch (error) {
    serverError(res, error);
  }
};

export const createIdea = async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId } = req.body;
    if (!(await checkUser(res, userId))) return;

    const data = sanitizeIdeaData(req.body);
    const validationError = validateIdeaData(data, false);
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }

    const newIdea = await ideaService.createIdea({
      ...data,
      userId,
    } as IIdea);
    res
      .status(201)
      .json({ message: 'Idea created successfully', idea: newIdea });
  } catch (error) {
    serverError(res, error);
  }
};

export const updateIdea = async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId } = req.body;
    const { id } = req.params;
    if (!(await checkUser(res, userId))) return;
    if (!isValidObjectId(id)) {
      res.status(400).json({ message: 'Invalid idea ID format' });
      return;
    }

    const data = sanitizeIdeaData(req.body);
    const validationError = validateIdeaData(data, true);
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }

    const updatedIdea = await ideaService.updateIdea(
      userId,
      id,
      data as Partial<IIdea>,
    );
    if (!updatedIdea) {
      res.status(404).json({ message: 'Idea not found' });
      return;
    }
    res
      .status(200)
      .json({ message: 'Idea updated successfully', idea: updatedIdea });
  } catch (error) {
    serverError(res, error);
  }
};

export const deleteIdea = async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId } = req.body;
    const { id } = req.params;
    if (!(await checkUser(res, userId))) return;
    if (!isValidObjectId(id)) {
      res.status(400).json({ message: 'Invalid idea ID format' });
      return;
    }

    const deletedIdea = await ideaService.deleteIdea(userId, id);
    if (!deletedIdea) {
      res.status(404).json({ message: 'Idea not found' });
      return;
    }
    res
      .status(200)
      .json({ message: 'Idea deleted successfully', success: true });
  } catch (error) {
    serverError(res, error);
  }
};
