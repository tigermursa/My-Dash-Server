export interface AllTasks {
  id: string;
  title: string;
  text: string;
  description?: string;
  important: boolean;
  isCompleted: boolean;
  createdAt?: Date | string;
  order?: number;
}

export interface Tasks {
  userID: string;
  tasks: AllTasks[];
}
