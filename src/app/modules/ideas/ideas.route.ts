import { Router } from 'express';
import {
  getAllIdeas,
  createIdea,
  updateIdea,
  deleteIdea,
} from './ideas.controller';

const IdeaRouter = Router();

// Route to get all ideas (incl. one-time legacy migration) for a user
IdeaRouter.get('/get/:userId', getAllIdeas);

// Route to create a new idea
IdeaRouter.post('/create', createIdea);

// Route to update an idea (edit, pin/unpin, archive/restore)
IdeaRouter.put('/update/:id', updateIdea);

// Route to delete an idea
IdeaRouter.delete('/delete/:id', deleteIdea);

export default IdeaRouter;
