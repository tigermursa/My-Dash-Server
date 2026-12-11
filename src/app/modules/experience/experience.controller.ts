import { Request, Response } from 'express';
import { IExperience } from './experience.interface';
import * as experienceService from './experience.service';
import { User } from '../user/user.model';
import mongoose from 'mongoose';

const isValidObjectId = (id: string): boolean =>
  mongoose.Types.ObjectId.isValid(id);

const normalizeDateOnly = (value: string): string | null => {
  const trimmed = String(value || '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
};

const META_FIELDS = ['_id', '__v', 'createdAt', 'updatedAt'];

const stripMetaFields = <T extends object>(data: T): T => {
  META_FIELDS.forEach((field) => {
    delete (data as unknown as Record<string, unknown>)[field];
  });
  return data;
};

export const getAllExperiences = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { userId } = req.params;
    if (!userId) {
      res.status(400).json({ message: 'User ID is required' });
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
    const experiences = await experienceService.getAllExperiences(userId);
    res
      .status(200)
      .json({ message: 'Experiences fetched successfully', experiences });
  } catch (error) {
    res.status(500).json({
      message:
        error instanceof Error ? error.message : 'An unexpected error occurred',
    });
  }
};

export const createExperience = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const experienceData: IExperience = req.body;
    const { userId, companyName, position, startDate, endDate, isCurrent } =
      experienceData;
    if (
      !userId ||
      !companyName ||
      !position ||
      !startDate ||
      isCurrent === undefined
    ) {
      res.status(400).json({ message: 'All fields are required' });
      return;
    }
    if (typeof isCurrent !== 'boolean') {
      res.status(400).json({ message: 'isCurrent must be a boolean' });
      return;
    }
    if (!isValidObjectId(userId)) {
      res.status(400).json({ message: 'Invalid User ID format' });
      return;
    }

    const normalizedStart = normalizeDateOnly(startDate);
    if (!normalizedStart) {
      res.status(400).json({ message: 'Invalid start date format (YYYY-MM-DD)' });
      return;
    }

    let normalizedEnd = '';
    if (!isCurrent) {
      if (!endDate) {
        res.status(400).json({
          message: 'End date is required when not currently working here',
        });
        return;
      }
      const parsedEnd = normalizeDateOnly(endDate);
      if (!parsedEnd) {
        res.status(400).json({ message: 'Invalid end date format (YYYY-MM-DD)' });
        return;
      }
      if (parsedEnd < normalizedStart) {
        res.status(400).json({
          message: 'End date cannot be earlier than start date',
        });
        return;
      }
      normalizedEnd = parsedEnd;
    }

    const userExists = await User.findById(userId).exec();
    if (!userExists || userExists.isDeleted) {
      res.status(404).json({ message: 'Invalid User ID' });
      return;
    }
    const payload = stripMetaFields({
      ...experienceData,
      companyName: companyName.trim(),
      position: position.trim(),
      startDate: normalizedStart,
      endDate: normalizedEnd,
      isCurrent,
    } as unknown as IExperience);
    const newExperience = await experienceService.createExperience(payload);
    res.status(201).json({
      message: 'Experience created successfully',
      experience: newExperience,
    });
  } catch (error) {
    res.status(500).json({
      message:
        error instanceof Error ? error.message : 'An unexpected error occurred',
    });
  }
};

export const updateExperience = async (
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
    if (!isValidObjectId(id)) {
      res.status(400).json({ message: 'Invalid Experience ID format' });
      return;
    }
    const userExists = await User.findById(userId).exec();
    if (!userExists || userExists.isDeleted) {
      res.status(404).json({ message: 'Invalid User ID' });
      return;
    }

    // Ownership is enforced by the { _id, userId } filter below.
    const existing = await experienceService.getExperienceById(userId, id);
    if (!existing) {
      res.status(404).json({ message: 'Experience not found' });
      return;
    }

    const updateData = stripMetaFields({ ...req.body } as Partial<IExperience>);
    if (updateData.companyName) {
      updateData.companyName = updateData.companyName.trim();
    }
    if (updateData.position) {
      updateData.position = updateData.position.trim();
    }

    // Dates are kept as plain YYYY-MM-DD values - never converted to
    // timestamps, so no timezone can shift them.
    let effectiveStart = existing.startDate;
    if (updateData.startDate !== undefined) {
      const normalizedStart = normalizeDateOnly(updateData.startDate);
      if (!normalizedStart) {
        res.status(400).json({ message: 'Invalid start date format (YYYY-MM-DD)' });
        return;
      }
      updateData.startDate = normalizedStart;
      effectiveStart = normalizedStart;
    }

    const willBeCurrent =
      typeof updateData.isCurrent === 'boolean'
        ? updateData.isCurrent
        : existing.isCurrent;

    if (willBeCurrent) {
      // A current experience never carries an end date.
      updateData.endDate = '';
    } else {
      const rawEnd =
        updateData.endDate !== undefined
          ? updateData.endDate
          : existing.endDate;
      const normalizedEnd = normalizeDateOnly(rawEnd);
      if (!normalizedEnd) {
        res.status(400).json({
          message: 'End date is required when not currently working here',
        });
        return;
      }
      if (normalizedEnd < effectiveStart) {
        res.status(400).json({
          message: 'End date cannot be earlier than start date',
        });
        return;
      }
      updateData.endDate = normalizedEnd;
    }

    const updatedExperience = await experienceService.updateExperience(
      userId,
      id,
      updateData,
    );
    if (!updatedExperience) {
      res.status(404).json({ message: 'Experience not found' });
      return;
    }
    res.status(200).json({
      message: 'Experience updated successfully',
      experience: updatedExperience,
    });
  } catch (error) {
    res.status(500).json({
      message:
        error instanceof Error ? error.message : 'An unexpected error occurred',
    });
  }
};

export const deleteExperience = async (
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
    if (!isValidObjectId(id)) {
      res.status(400).json({ message: 'Invalid Experience ID format' });
      return;
    }
    const userExists = await User.findById(userId).exec();
    if (!userExists || userExists.isDeleted) {
      res.status(404).json({ message: 'Invalid User ID' });
      return;
    }
    const deletedExperience = await experienceService.deleteExperience(
      userId,
      id,
    );
    if (!deletedExperience) {
      res.status(404).json({ message: 'Experience not found' });
      return;
    }
    res.status(200).json({ message: 'Experience deleted successfully' });
  } catch (error) {
    res.status(500).json({
      message:
        error instanceof Error ? error.message : 'An unexpected error occurred',
    });
  }
};
