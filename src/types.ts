export interface OvertimeEntry {
  id: string;
  employeeName: string;
  /** Original employee voice transcript or typed report */
  transcript: string;
  /** ISO timestamp of when the overtime was worked */
  workedAt: string;
  task: string;
  hours: number;
  /** ISO timestamp when the record was submitted */
  createdAt: string;
  status: 'submitted' | 'approved' | 'rejected';
}

export interface ParsedDraft {
  workedAt: string;
  task: string;
  hours: string;
}

export interface ParseInfo {
  languages: string[];
  techTerms: string[];
}