import { Request, Response } from 'express';
import { ISkill } from './skills.interface';

import * as skillService from './skills.service';
import Skill from './skills.model';
import { User } from '../user/user.model';
import mongoose from 'mongoose';

// Utility function to check if an ID is a valid ObjectId
const isValidObjectId = (id: string): boolean =>
  mongoose.Types.ObjectId.isValid(id);

const CATEGORIES = [
  'frontend',
  'backend',
  'tool',
  'plan-to-learn',
  'extra',
  'language',
  'design',
  'devops',
  'data',
  'other',
];
const LEVELS = ['beginner', 'medium', 'advanced'];
const SECTIONS = ['my-skills', 'up-next'];
const STATUSES = ['planned', 'learning', 'completed'];
const EDITABLE_FIELDS = [
  'skillName',
  'description',
  'category',
  'level',
  'section',
  'learningStatus',
  'targetDate',
  'order',
  'fromGoal',
] as const;

const isValidDateString = (value: unknown): boolean => {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, y, m, d] = match.map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
};

/** Returns an error message, or null when the payload is valid. */
const validateSkillData = (
  data: Partial<ISkill>,
  { requireName }: { requireName: boolean },
): string | null => {
  if (requireName && !data.skillName?.trim())
    return 'Skill name is required';
  if (data.skillName !== undefined && !data.skillName.trim())
    return 'Skill name is required';
  if (data.category && !CATEGORIES.includes(data.category))
    return 'Invalid category';
  if (data.level && !LEVELS.includes(data.level)) return 'Invalid level';
  if (data.section && !SECTIONS.includes(data.section))
    return 'Invalid section';
  if (data.learningStatus && !STATUSES.includes(data.learningStatus))
    return 'Invalid learning status';
  if (
    data.targetDate !== undefined &&
    data.targetDate !== null &&
    data.targetDate !== '' &&
    !isValidDateString(data.targetDate)
  )
    return 'Target date must be a valid YYYY-MM-DD date';
  if (
    data.order !== undefined &&
    (!Number.isInteger(data.order) || data.order < 0)
  )
    return 'Order must be a non-negative integer';
  return null;
};

/** Keep only editable fields; blank optional strings become null (cleared). */
const sanitizeSkillData = (body: Record<string, unknown>): Partial<ISkill> => {
  const data: Record<string, unknown> = {};
  for (const field of EDITABLE_FIELDS) {
    if (body[field] !== undefined) data[field] = body[field];
  }
  if (data.targetDate === '') data.targetDate = null;
  if (data.category === '') data.category = null;
  if (data.description === '') data.description = '';
  return data as Partial<ISkill>;
};

const checkUser = async (res: Response, userID: string): Promise<boolean> => {
  if (!userID) {
    res.status(400).json({ message: 'User ID is required' });
    return false;
  }
  if (!isValidObjectId(userID)) {
    res.status(400).json({ message: 'Invalid User ID format' });
    return false;
  }
  const userExists = await User.findById(userID).exec();
  if (!userExists || userExists.isDeleted) {
    res.status(404).json({ message: 'Invalid User ID' });
    return false;
  }
  return true;
};

export const getAllSkills = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { userID } = req.params;
    if (!(await checkUser(res, userID))) return;

    const skills = await skillService.getAllSkills(userID);
    res.status(200).json({ message: 'Skills fetched successfully', skills });
  } catch (error) {
    res.status(500).json({
      message:
        error instanceof Error ? error.message : 'An unexpected error occurred',
    });
  }
};

export const createSkill = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { userID } = req.body;
    if (!(await checkUser(res, userID))) return;

    const data = sanitizeSkillData(req.body);
    const validationError = validateSkillData(data, { requireName: true });
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }

    const duplicate = await skillService.findSkillByName(
      userID,
      data.skillName as string,
    );
    if (duplicate) {
      res.status(409).json({ message: 'A skill with this name already exists' });
      return;
    }

    const newSkill = await skillService.createSkill({
      ...data,
      userID,
      // Category 'plan-to-learn' was the legacy way to mark a goal.
      section:
        data.section ??
        (data.category === 'plan-to-learn' ? 'up-next' : 'my-skills'),
    } as ISkill);
    res
      .status(201)
      .json({ message: 'Skill created successfully', skill: newSkill });
  } catch (error) {
    res.status(500).json({
      message:
        error instanceof Error ? error.message : 'An unexpected error occurred',
    });
  }
};

export const updateSkill = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { userID } = req.body;
    const { id } = req.params;
    if (!(await checkUser(res, userID))) return;

    const updateData = sanitizeSkillData(req.body);
    const validationError = validateSkillData(updateData, {
      requireName: false,
    });
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }

    if (updateData.skillName) {
      const duplicate = await skillService.findSkillByName(
        userID,
        updateData.skillName,
        id,
      );
      if (duplicate) {
        res
          .status(409)
          .json({ message: 'A skill with this name already exists' });
        return;
      }
    }

    const updatedSkill = await skillService.updateSkill(userID, id, updateData);

    if (!updatedSkill) {
      res.status(404).json({ message: 'Skill not found' });
      return;
    }

    res
      .status(200)
      .json({ message: 'Skill updated successfully', skill: updatedSkill });
  } catch (error) {
    res.status(500).json({
      message:
        error instanceof Error ? error.message : 'An unexpected error occurred',
    });
  }
};

export const reorderSkills = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { userID, orderedIds } = req.body;
    if (!(await checkUser(res, userID))) return;

    if (
      !Array.isArray(orderedIds) ||
      orderedIds.length === 0 ||
      orderedIds.some((id) => typeof id !== 'string' || !isValidObjectId(id)) ||
      new Set(orderedIds).size !== orderedIds.length
    ) {
      res.status(400).json({ message: 'orderedIds must be a unique id array' });
      return;
    }

    const owned = await Skill.find({ userID, _id: { $in: orderedIds } })
      .select('_id')
      .lean()
      .exec();
    if (owned.length !== orderedIds.length) {
      res.status(404).json({ message: 'Skill not found' });
      return;
    }

    await skillService.reorderSkills(userID, orderedIds);
    const skills = await skillService.getAllSkills(userID);
    res
      .status(200)
      .json({ message: 'Skills reordered successfully', skills });
  } catch (error) {
    res.status(500).json({
      message:
        error instanceof Error ? error.message : 'An unexpected error occurred',
    });
  }
};

export const deleteSkill = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { userID } = req.body;
    const { id } = req.params;
    if (!(await checkUser(res, userID))) return;

    const deletedSkill = await skillService.deleteSkill(userID, id);

    if (!deletedSkill) {
      res.status(404).json({ message: 'Skill not found' });
      return;
    }

    res.status(200).json({ message: 'Skill deleted successfully', success: true });
  } catch (error) {
    res.status(500).json({
      message:
        error instanceof Error ? error.message : 'An unexpected error occurred',
    });
  }
};
