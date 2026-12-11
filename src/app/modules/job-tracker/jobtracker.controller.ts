import { Request, Response } from 'express';
import * as jobApplicationService from './jobtracker.service';
import { User } from '../user/user.model';
import mongoose from 'mongoose';

// Utility function to check if an ID is a valid ObjectId
const isValidObjectId = (id: string): boolean =>
  mongoose.Types.ObjectId.isValid(id);

const STATUSES = ['pending', 'interview', 'rejected', 'no_response', 'offer'];
const TYPES = ['remote', 'onsite', 'hybrid'];
const SOURCES = ['LinkedIn', 'Company Website', 'Indeed', 'Referral', 'Other'];

/** Returns an error message, or null when valid. Partial=true for updates. */
const validateJobData = (
  data: Record<string, unknown>,
  partial: boolean,
): string | null => {
  const required = partial
    ? []
    : ['company', 'position', 'location', 'type', 'status', 'interest', 'source', 'appliedDate'];
  for (const f of required) if (!data[f]) return `${f} is required`;
  if (data.status !== undefined && !STATUSES.includes(data.status as string))
    return 'Invalid status';
  if (data.type !== undefined && !TYPES.includes(data.type as string))
    return 'Invalid type';
  if (data.source !== undefined && !SOURCES.includes(data.source as string))
    return 'Invalid source';
  if (
    data.interest !== undefined &&
    ![1, 2, 3, 4, 5].includes(Number(data.interest))
  )
    return 'Interest must be between 1 and 5';
  if (
    data.appliedDate !== undefined &&
    Number.isNaN(Date.parse(data.appliedDate as string))
  )
    return 'Invalid appliedDate';
  return null;
};

export const getAllJobApplications = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { userID } = req.params;
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(
      1000,
      Math.max(1, parseInt(req.query.limit as string) || 10),
    );

    if (!userID) {
      res.status(400).json({ message: 'User ID is required' });
      return;
    }

    const userExists = await User.findById(userID).exec();
    if (!userExists || userExists.isDeleted) {
      res.status(404).json({ message: 'Invalid User ID' });
      return;
    }

    const { total, jobApplications } =
      await jobApplicationService.getAllJobApplications(userID, page, limit);

    res.status(200).json({
      message: 'Job applications fetched successfully',
      total,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      jobApplications,
    });
  } catch (error) {
    res.status(500).json({
      message:
        error instanceof Error ? error.message : 'An unexpected error occurred',
    });
  }
};

export const createJobApplication = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const jobData = req.body;
    if (!jobData.userId) {
      res.status(400).json({ message: 'User ID is required' });
      return;
    }
    const validationError = validateJobData(jobData, false);
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }

    if (!isValidObjectId(jobData.userId)) {
      res.status(400).json({ message: 'Invalid User ID format' });
      return;
    }

    const userExists = await User.findById(jobData.userId).exec();
    if (!userExists || userExists.isDeleted) {
      res.status(404).json({ message: 'Invalid User ID' });
      return;
    }

    const newJobApplication =
      await jobApplicationService.createJobApplication(jobData);
    res.status(201).json({
      message: 'Job application created successfully',
      jobApplication: newJobApplication,
    });
  } catch (error) {
    res.status(500).json({
      message:
        error instanceof Error ? error.message : 'An unexpected error occurred',
    });
  }
};

export const updateJobApplication = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    // Extract parameters
    const { id: jobId } = req.params; // Job application ID from URL
    const { userId, ...updateData } = req.body; // User ID and update data from body

    // Validate required fields
    if (!userId) {
      res.status(400).json({ message: 'User ID is required' });
      return;
    }

    if (!mongoose.Types.ObjectId.isValid(userId)) {
      res.status(400).json({ message: 'Invalid User ID format' });
      return;
    }

    if (!mongoose.Types.ObjectId.isValid(jobId)) {
      res.status(400).json({ message: 'Invalid Job Application ID format' });
      return;
    }

    const validationError = validateJobData(updateData, true);
    if (validationError) {
      res.status(400).json({ message: validationError });
      return;
    }

    // Check if the user exists
    const userExists = await User.findById(userId).exec();
    if (!userExists || userExists.isDeleted) {
      res.status(404).json({ message: 'Invalid User ID' });
      return;
    }

    // Call the service layer to update the job application
    const updatedJobApplication =
      await jobApplicationService.updateJobApplication(
        userId,
        jobId,
        updateData,
      );

    if (!updatedJobApplication) {
      res.status(404).json({ message: 'Job application not found' });
      return;
    }

    // Respond with success
    res.status(200).json({
      message: 'Job application updated successfully',
      jobApplication: updatedJobApplication,
    });
  } catch (error) {
    res.status(500).json({
      message:
        error instanceof Error ? error.message : 'An unexpected error occurred',
    });
  }
};

export const deleteJobApplication = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { userID } = req.body;
    const { id } = req.params;

    if (!userID) {
      res.status(400).json({ message: 'User ID is required' });
      return;
    }

    const userExists = await User.findById(userID).exec();
    if (!userExists || userExists.isDeleted) {
      res.status(404).json({ message: 'Invalid User ID' });
      return;
    }

    const deletedJobApplication =
      await jobApplicationService.deleteJobApplication(userID, id);

    if (!deletedJobApplication) {
      res.status(404).json({ message: 'Job application not found' });
      return;
    }

    res.status(200).json({ message: 'Job application deleted successfully', success: true });
  } catch (error) {
    res.status(500).json({
      message:
        error instanceof Error ? error.message : 'An unexpected error occurred',
    });
  }
};

export const getJobApplicationById = async (
  req: Request,
  res: Response,
): Promise<void> => {
  try {
    const { userID, id } = req.params;
    if (!userID || !id) {
      res
        .status(400)
        .json({ message: 'User ID and Job Application ID are required' });
      return;
    }

    const jobApplication = await jobApplicationService.getJobApplicationById(
      userID,
      id,
    );

    if (!jobApplication) {
      res.status(404).json({ message: 'Job application not found' });
      return;
    }

    res.status(200).json({
      message: 'Job application fetched successfully',
      jobApplication,
    });
  } catch (error) {
    res.status(500).json({
      message:
        error instanceof Error ? error.message : 'An unexpected error occurred',
    });
  }
};
