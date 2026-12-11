import mongoose, { Schema } from 'mongoose';
import { ISkill } from './skills.interface';

const isValidDateString = (value: string): boolean => {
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

// Define the Skill schema. `category`/`level` are optional now (not every
// skill/goal has them); legacy records keep working via their stored values.
const SkillSchema: Schema = new Schema(
  {
    userID: { type: String, required: true, index: true },
    skillName: { type: String, required: true, trim: true },
    description: { type: String, trim: true, maxlength: 500 },
    category: {
      type: String,
      enum: [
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
      ],
    },
    level: {
      type: String,
      enum: ['beginner', 'medium', 'advanced'],
    },
    section: {
      type: String,
      enum: ['my-skills', 'up-next'],
      default: 'my-skills',
    },
    learningStatus: {
      type: String,
      enum: ['planned', 'learning', 'completed'],
      default: 'planned',
    },
    targetDate: {
      type: String,
      validate: {
        validator: (v: string) => v == null || v === '' || isValidDateString(v),
        message: 'targetDate must be a valid YYYY-MM-DD date',
      },
    },
    order: { type: Number, default: 0 },
    fromGoal: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// Export the Skill model
export default mongoose.model<ISkill>('Skill', SkillSchema);
