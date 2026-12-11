import { Router } from 'express';
import {
  getAllSkills,
  createSkill,
  updateSkill,
  deleteSkill,
  reorderSkills,
} from './skills.controller';

const SkillRouter = Router();

// Route to get all skills for a user
SkillRouter.get('/get-skills/:userID', getAllSkills);

// Route to create a new skill
SkillRouter.post('/create', createSkill);

// Route to update a specific skill
SkillRouter.put('/update/:id', updateSkill);

// Route to persist drag & drop learning order (must precede /update/:id is not required, paths differ)
SkillRouter.put('/reorder', reorderSkills);

// Route to delete a specific skill
SkillRouter.delete('/delete/:id', deleteSkill);

export default SkillRouter;
