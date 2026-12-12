import { Request, Response } from 'express';
import mongoose from 'mongoose';
import * as notesService from './notes.service';
import { INotes } from './notes.interface';

const isValidObjectId = (id: string): boolean =>
  mongoose.Types.ObjectId.isValid(id);

const EDITABLE_FIELDS = [
  'title',
  'description',
  'content',
  'drawing',
  'pinned',
  'tags',
] as const;

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const isFiniteNum = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);

const validateDrawing = (drawing: unknown): string | null => {
  if (drawing === undefined || drawing === null) return null;
  if (typeof drawing !== 'object' || Array.isArray(drawing))
    return 'Drawing must be an object';
  const d = drawing as { version?: unknown; elements?: unknown };
  if (d.version !== 1) return 'Drawing version must be 1';
  if (!Array.isArray(d.elements) || d.elements.length > 3000)
    return 'Drawing elements must be an array of at most 3000 items';

  for (const el of d.elements as Record<string, unknown>[]) {
    if (!el || typeof el !== 'object') return 'Invalid drawing element';
    if (typeof el.color !== 'string' || !COLOR_RE.test(el.color))
      return 'Drawing element color must be a hex color';
    if (!isFiniteNum(el.width) || el.width < 1 || el.width > 60)
      return 'Drawing element width must be 1-60';
    switch (el.type) {
      case 'stroke': {
        if (!Array.isArray(el.points) || el.points.length > 5000)
          return 'Stroke points must be an array of at most 5000';
        for (const p of el.points) {
          if (
            !Array.isArray(p) ||
            p.length !== 2 ||
            !isFiniteNum(p[0]) ||
            !isFiniteNum(p[1])
          )
            return 'Stroke point must be [x, y] numbers';
        }
        break;
      }
      case 'line':
      case 'rect':
      case 'circle':
      case 'arrow': {
        if (
          !isFiniteNum(el.x1) ||
          !isFiniteNum(el.y1) ||
          !isFiniteNum(el.x2) ||
          !isFiniteNum(el.y2)
        )
          return 'Shape coordinates must be numbers';
        break;
      }
      case 'text': {
        if (!isFiniteNum(el.x) || !isFiniteNum(el.y))
          return 'Text coordinates must be numbers';
        if (typeof el.text !== 'string' || el.text.length > 200)
          return 'Text annotation must be at most 200 characters';
        break;
      }
      default:
        return 'Unknown drawing element type';
    }
  }
  return null;
};

const validateNoteData = (
  data: Record<string, unknown>,
): string | null => {
  if (
    data.title !== undefined &&
    (typeof data.title !== 'string' || data.title.length > 200)
  )
    return 'Title must be at most 200 characters';
  if (
    data.description !== undefined &&
    (typeof data.description !== 'string' || data.description.length > 500)
  )
    return 'Description must be at most 500 characters';
  if (
    data.content !== undefined &&
    (typeof data.content !== 'string' || data.content.length > 50000)
  )
    return 'Content must be at most 50000 characters';
  if (
    data.tags !== undefined &&
    (!Array.isArray(data.tags) ||
      data.tags.some((t) => typeof t !== 'string' || t.length > 40) ||
      data.tags.length > 20)
  )
    return 'Tags must be an array of up to 20 short strings';
  if (data.pinned !== undefined && typeof data.pinned !== 'boolean')
    return 'Pinned must be a boolean';
  return validateDrawing(data.drawing);
};

const sanitizeNoteData = (
  body: Record<string, unknown>,
): Record<string, unknown> => {
  const data: Record<string, unknown> = {};
  for (const field of EDITABLE_FIELDS) {
    if (body[field] !== undefined) data[field] = body[field];
  }
  if (typeof data.title === 'string') data.title = data.title.trim();
  if (typeof data.description === 'string')
    data.description = data.description.trim();
  if (Array.isArray(data.tags))
    data.tags = (data.tags as string[])
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 20);
  return data;
};

const serverError = (res: Response, error: unknown) =>
  res.status(500).json({
    message:
      error instanceof Error ? error.message : 'An unexpected error occurred',
  });

export const getAllNotes = async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId } = req.params;
    const notes = await notesService.getAllNotes(userId);
    res.status(200).json({ message: 'Notes fetched successfully', notes });
  } catch (error) {
    serverError(res, error);
  }
};

export const getNoteById = async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId, id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ message: 'Invalid note ID format' });
      return;
    }
    const note = await notesService.getNoteById(userId, id);
    if (!note) {
      res.status(404).json({ message: 'Note not found' });
      return;
    }
    res.status(200).json({ message: 'Note fetched successfully', note });
  } catch (error) {
    serverError(res, error);
  }
};

export const createNote = async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId } = req.params;
    const data = sanitizeNoteData(req.body ?? {});
    const validationError = validateNoteData(data);
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }
    if (!data.title) data.title = 'Untitled note';
    const newNote = await notesService.createNote({
      ...data,
      userId,
    } as Partial<INotes>);
    res.status(201).json({ message: 'Note created successfully', note: newNote });
  } catch (error) {
    serverError(res, error);
  }
};

export const updateNote = async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId, id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ message: 'Invalid note ID format' });
      return;
    }
    const data = sanitizeNoteData(req.body ?? {});
    const validationError = validateNoteData(data);
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }
    // Empty title on save would violate schema; fall back to a placeholder.
    if (data.title === '') data.title = 'Untitled note';
    const updatedNote = await notesService.updateNote(
      userId,
      id,
      data as Partial<INotes>,
    );
    if (!updatedNote) {
      res.status(404).json({ message: 'Note not found' });
      return;
    }
    res.status(200).json({ message: 'Note updated successfully', note: updatedNote });
  } catch (error) {
    serverError(res, error);
  }
};

export const deleteNote = async (req: Request, res: Response): Promise<void> => {
  try {
    const { userId, id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({ message: 'Invalid note ID format' });
      return;
    }
    const deletedNote = await notesService.deleteNote(userId, id);
    if (!deletedNote) {
      res.status(404).json({ message: 'Note not found' });
      return;
    }
    res.status(200).json({ message: 'Note deleted successfully', success: true });
  } catch (error) {
    serverError(res, error);
  }
};
