import { Router } from 'express';
import {
  getAllNotes,
  getNoteById,
  createNote,
  updateNote,
  deleteNote,
} from './notes.controller';
import {
  demoNoteCreateGuard,
  demoNoteDeleteGuard,
} from '../../middleware/demoMiddleware';

const NotesRouter = Router();

// All routes carry :userId so protectUserRouter/enforceUserOwnership bind
// them to the authenticated user; services additionally scope by {userId}.
NotesRouter.get('/:userId', getAllNotes);
NotesRouter.get('/:userId/:id', getNoteById);
NotesRouter.post('/:userId', demoNoteCreateGuard, createNote);
NotesRouter.put('/:userId/:id', updateNote);
NotesRouter.delete('/:userId/:id', demoNoteDeleteGuard, deleteNote);

export default NotesRouter;
