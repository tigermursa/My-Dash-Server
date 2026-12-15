import mongoose from 'mongoose';

import TasksModel, { AllTasksDocument, TasksDocument } from './plan.model';
import { ITask, ServiceResponse, TaskResponse } from '../../types/plan';
import { handleServiceError } from '../../Error/handleError';

const getUserTasks = async (userID: string) => {
  return TasksModel.findOneAndUpdate(
    { userID },
    { $setOnInsert: { userID, tasks: [] } },
    { new: true, upsert: true },
  );
};

const formatTaskResponse = (task: TasksDocument['tasks'][0]): TaskResponse => ({
  id: task._id.toString(),
  text: task.text,
  description: task.description || '',
  title: task.title,
  important: task.important,
  isCompleted: task.isCompleted,
  createdAt: task.createdAt || task._id.getTimestamp(),
  completedAt: task.completedAt ? task.completedAt.toISOString() : null,
  order: task.order ?? 0,
});

export const createTask = async (
  userID: string,
  taskData: Omit<TasksDocument['tasks'][0], '_id'>,
): Promise<ServiceResponse<TaskResponse>> => {
  try {
    const userTasks = await getUserTasks(userID);
    const { completedAt: _ignored, ...rest } = taskData as Record<string, unknown>;
    const newTask = userTasks.tasks.create({
      ...rest,
      description: taskData.description || '',
      createdAt: taskData.createdAt || new Date(),
      // Completion time is only ever "now" at the moment of completion —
      // never an invented/backfilled date.
      completedAt: taskData.isCompleted ? new Date() : null,
      order: userTasks.tasks.length,
      _id: new mongoose.Types.ObjectId(),
    });

    userTasks.tasks.push(newTask);
    await userTasks.save();
    return { success: true, data: formatTaskResponse(newTask) };
  } catch (error) {
    return handleServiceError(error);
  }
};

const modifyTask = async (
  userID: string,
  taskId: string,
  modifier: (task: TasksDocument['tasks'][0]) => void,
): Promise<ServiceResponse<TaskResponse>> => {
  try {
    const userTasks = await TasksModel.findOne({ userID });
    if (!userTasks) return { success: false, error: 'User not found' };

    const task = userTasks.tasks.id(taskId);
    if (!task) return { success: false, error: 'Task not found' };

    modifier(task);
    await userTasks.save();
    return { success: true, data: formatTaskResponse(task) };
  } catch (error) {
    return handleServiceError(error);
  }
};

export const toggleTaskField = (
  userID: string,
  taskId: string,
  field: keyof Pick<ITask, 'important' | 'isCompleted'>,
) =>
  modifyTask(userID, taskId, (task) => {
    task[field] = !task[field];
    if (field === 'isCompleted') {
      task.completedAt = task.isCompleted ? new Date() : null;
    }
  });

export const removeTask = async (
  userID: string,
  taskId: string,
): Promise<ServiceResponse<{ deletedTaskId: string }>> => {
  try {
    const userTasks = await TasksModel.findOne({ userID });
    if (!userTasks) return { success: false, error: 'User not found' };

    const task = userTasks.tasks.id(taskId);
    if (!task) return { success: false, error: 'Task not found' };

    userTasks.tasks.pull(taskId);
    await userTasks.save();
    return { success: true, data: { deletedTaskId: taskId } };
  } catch (error) {
    return handleServiceError(error);
  }
};

export const getTasks = async (
  userID: string,
): Promise<ServiceResponse<TaskResponse[]>> => {
  try {
    const userTasks = await TasksModel.findOne({ userID });
    if (!userTasks) return { success: false, error: 'User not found' };

    const tasks = userTasks.tasks.map(formatTaskResponse);
    return { success: true, data: tasks };
  } catch (error) {
    return handleServiceError(error);
  }
};

export const updateTaskText = async (
  userID: string,
  taskId: string,
  newText: string,
  newDescription?: string,
): Promise<ServiceResponse<TaskResponse>> => {
  return modifyTask(userID, taskId, (task) => {
    task.text = newText;
    if (newDescription !== undefined) {
      task.description = newDescription;
    }
  });
};

export const reorderTasks = async (
  userID: string,
  orderedIds: string[],
): Promise<ServiceResponse<TaskResponse[]>> => {
  try {
    const userTasks = await TasksModel.findOne({ userID });
    if (!userTasks) return { success: false, error: 'User not found' };

    const orderMap = new Map<string, number>();
    orderedIds.forEach((id, index) => orderMap.set(id, index));

    userTasks.tasks.forEach((task) => {
      const idx = orderMap.get(task._id.toString());
      if (idx !== undefined) {
        task.order = idx;
      }
    });

    userTasks.tasks.sort((a, b) => {
      const orderA = orderMap.get(a._id.toString());
      const orderB = orderMap.get(b._id.toString());
      if (orderA !== undefined && orderB !== undefined) {
        return orderA - orderB;
      }
      if (orderA !== undefined) return -1;
      if (orderB !== undefined) return 1;
      return (a.order ?? 0) - (b.order ?? 0);
    });

    await userTasks.save();
    return { success: true, data: userTasks.tasks.map(formatTaskResponse) };
  } catch (error) {
    return handleServiceError(error);
  }
};
