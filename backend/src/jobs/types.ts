export type JobType = 'build_launcher' | 'import_archive' | 'gc_orphan_objects';

export type JobStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface JobRecord<T = any> {
  id: string;
  type: JobType;
  payload: T;
  status: JobStatus;
  priority: number;
  attempts: number;
  max_attempts: number;
  endpoint_id: string | null;
  user_id: string | null;
  error_message: string | null;
  result: any | null;
  created_at: Date;
}
