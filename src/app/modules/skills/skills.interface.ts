export type SkillSection = 'my-skills' | 'up-next';
export type LearningStatus = 'planned' | 'learning' | 'completed';
export type SkillCategory =
  | 'frontend'
  | 'backend'
  | 'tool'
  | 'plan-to-learn'
  | 'extra'
  | 'language'
  | 'design'
  | 'devops'
  | 'data'
  | 'other';

export interface ISkill {
  userID: string;
  skillName: string;
  description?: string;
  category?: SkillCategory;
  level?: 'beginner' | 'medium' | 'advanced';
  /** 'my-skills' = already known, 'up-next' = learning goal. Legacy records without it are derived from category. */
  section?: SkillSection;
  learningStatus?: LearningStatus;
  /** Target completion date as YYYY-MM-DD (stored as string to avoid timezone shifting). */
  targetDate?: string | null;
  /** Manual learning-sequence position for up-next skills (drag & drop order). */
  order?: number;
  /** True when a completed goal was moved into My Skills. */
  fromGoal?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}
