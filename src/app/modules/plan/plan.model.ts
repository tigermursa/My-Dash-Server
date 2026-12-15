import mongoose, { Schema, Document } from 'mongoose';

export interface AllTasksDocument extends Document {
  _id: mongoose.Types.ObjectId;
  title: 'todo' | 'week' | 'month' | 'year';
  text: string;
  description?: string;
  important: boolean;
  isCompleted: boolean;
  createdAt?: Date;
  /** Set when completed (cleared on un-complete). Absent on legacy tasks —
   *  never backfilled with invented dates. */
  completedAt?: Date | null;
  order?: number;
}

export interface TasksDocument extends Document {
  userID: string;
  tasks: mongoose.Types.DocumentArray<AllTasksDocument>;
}

const AllTasksSchema = new Schema<AllTasksDocument>({
  title: {
    type: String,
    enum: ['todo', 'week', 'month', 'year'],
    required: true,
  },
  text: { type: String, required: true },
  description: { type: String, default: '' },
  important: { type: Boolean, default: false },
  isCompleted: { type: Boolean, default: false },
  completedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  order: { type: Number, default: 0 },
});

const TasksSchema = new Schema<TasksDocument>({
  userID: { type: String, required: true, index: true },
  tasks: { type: [AllTasksSchema], required: true },
});

const TasksModel = mongoose.model<TasksDocument>('Tasks', TasksSchema);
export default TasksModel;
