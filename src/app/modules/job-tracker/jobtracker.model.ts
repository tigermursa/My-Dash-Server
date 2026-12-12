import mongoose, { Schema } from 'mongoose';
import { IJobApplication } from './jobtracker.interface';

// Create the Mongoose Schema
const JobApplicationSchema: Schema = new Schema(
  {
    userId: {
      type: String,
      required: true,
      index: true,
    },
    company: {
      type: String,
      required: true,
    },
    position: {
      type: String,
      required: true,
    },
    skills: {
      type: String,
    },
    location: {
      type: String,
      required: true,
    },
    type: {
      type: String,
      enum: ['remote', 'onsite', 'hybrid'], // Matches EmploymentType
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'interview', 'rejected', 'no_response', 'offer'], // Matches ApplicationStatus
      required: true,
    },
    salary: {
      type: String,
    },
    interest: {
      type: Number,
      enum: [1, 2, 3, 4, 5], // Matches InterestLevel
      required: true,
    },
    source: {
      type: String,
      enum: ['LinkedIn', 'Company Website', 'Indeed', 'Referral', 'Other'], // Matches ApplicationSource
      required: true,
    },
    easyApply: {
      type: Boolean,
      default: false,
    },
    appliedDate: {
      type: String, // ISO Date as string
      required: true,
    },
  },
  { timestamps: true },
);

// Export the Mongoose model with the TypeScript interface
export default mongoose.model<IJobApplication>(
  'JobApplication',
  JobApplicationSchema,
);
