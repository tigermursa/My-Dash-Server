export interface MyDutySession {
  name: string;
}

export interface MyDutyDaySchedule {
  _id: string;
  day: string;
  sessions: MyDutySession[];
  groupMonitoring: string;
  doubleSession: boolean;
}
