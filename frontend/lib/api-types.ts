/** TypeScript contracts mirroring FileForge FastAPI OpenAPI schemas. */

export interface ApiErrorDetail {
  code: string;
  message: string;
  request_id: string;
  details?: Record<string, unknown> | null;
}

export interface ApiErrorEnvelope {
  error: ApiErrorDetail;
}

export interface OptionSpec {
  name: string;
  type: string;
  required: boolean;
  default: unknown;
  min_value: number | null;
  max_value: number | null;
  choices: string[] | null;
  description: string;
}

export interface PresetSpec {
  id: string;
  label: string;
  width: number;
  height: number;
  target_kb: number;
  output_format: string;
  description: string;
}

export interface OperationCapability {
  id: string;
  category: string;
  label: string;
  description: string;
  input_formats: string[];
  output_formats: string[];
  engine: string;
  lossy: boolean;
  preview_supported: boolean;
  supports_batch: boolean;
  min_files: number;
  max_files: number;
  max_input_bytes: number;
  enabled: boolean;
  options: OptionSpec[];
  presets: PresetSpec[];
}

export interface CapabilitiesResponse {
  version: string;
  retention_seconds: number;
  limits: {
    max_image_upload_bytes: number;
    max_pdf_upload_bytes: number;
    max_image_pixels: number;
    max_pdf_pages: number;
    max_batch_files: number;
  };
  operations: OperationCapability[];
}

export interface UploadedFileResponse {
  id: string;
  original_filename: string;
  detected_mime_type: string;
  extension: string;
  size_bytes: number;
  checksum_sha256: string;
  created_at: string;
  expires_at: string;
}

export type JobStatus =
  | "UPLOADING"
  | "QUEUED"
  | "VALIDATING"
  | "PROCESSING"
  | "FINALIZING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED"
  | "EXPIRED";

export interface JobOutputResponse {
  id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  checksum_sha256: string;
  metadata: Record<string, unknown>;
  created_at: string;
  expires_at: string;
}

export interface JobResponse {
  id: string;
  batch_id: string | null;
  input_file_id: string;
  operation: string;
  input_format: string;
  output_format: string;
  status: JobStatus;
  progress_stage: string;
  progress_percent: number | null;
  error_code: string | null;
  error_message: string | null;
  processing_duration_ms: number | null;
  input_filename: string;
  input_size_bytes: number;
  input_total_size_bytes: number;
  options: Record<string, unknown>;
  outputs: JobOutputResponse[];
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  expires_at: string;
}

export interface CreateJobRequest {
  operation: string;
  input_file_ids: string[];
  output_format: string;
  options: Record<string, unknown>;
  batch_id?: string | null;
}

export interface CreateBatchJobsRequest {
  operation: string;
  input_file_ids: string[];
  output_format: string;
  options: Record<string, unknown>;
}

export interface BatchJobsResponse {
  batch_id: string;
  jobs: JobResponse[];
}

export interface DeleteVerificationResponse {
  deleted_files: number;
  deleted_jobs: number;
  deleted_outputs: number;
  storage_objects_removed: number;
  verified: boolean;
}
