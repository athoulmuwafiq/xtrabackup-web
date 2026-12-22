export interface Connection {
  id: string
  name: string
  host: string
  port: number
  user: string
  password: string
  database: string
  data_dir: string
  use_ssh: boolean
  ssh_host?: string
  ssh_port?: number
  ssh_user?: string
  ssh_password?: string
  ssh_key?: string
  cron_enabled: boolean
  cron_schedule?: string
  retention_days?: number
  upload_s3: boolean
  delete_local_after_s3: boolean
  last_backup_at?: string
  next_backup_at?: string
  last_status?: 'idle' | 'running' | 'completed' | 'failed' | ''
  created_at?: string
}

export interface S3Config {
  enabled: boolean
  endpoint: string
  region: string
  bucket: string
  access_key: string
  secret_key: string
  prefix: string
  use_ssl: boolean
  path_style: boolean
}

export interface BackupMetadata {
  version: string
  source_db: string
  timestamp: string
  duration_sec: number
  duration_human: string
  tables: string[]
  total_tables: number
  engine: string
  archive_name: string
  size_bytes: number
  s3_uploaded?: boolean
  s3_url?: string
}

export interface BackupItem {
  file_name: string
  file_path?: string
  size_bytes: number
  size_human: string
  mod_time: string
  metadata?: BackupMetadata
  s3_uploaded: boolean
  s3_url?: string
}

export type JobType = 'backup' | 'scheduled_backup' | 'restore' | 's3_upload'
export type JobStatus = 'pending' | 'running' | 'completed' | 'failed'

export interface Job {
  id: string
  type: JobType
  title: string
  status: JobStatus
  progress: number
  error?: string
  duration_sec: number
  duration_human: string
  created_at: string
  finished_at?: string
  logs: string[]
}

export interface RuntimeInfo {
  version: string
  port: string
  storage_dir: string
  docker_runner: boolean
  docker_image: string
  default_auth_warning: boolean
}

export type NavSection = 'overview' | 'databases' | 'backups' | 'restore' | 'jobs' | 'settings'
