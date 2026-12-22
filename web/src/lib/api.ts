import type { BackupItem, Connection, Job, RuntimeInfo, S3Config } from '@/types'

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })

  if (!res.ok) {
    let message = `Request failed (${res.status})`
    try {
      const data = await res.json()
      if (data?.error) message = data.error
    } catch {
      // ignore non-JSON body
    }
    throw new Error(message)
  }

  return res.json() as Promise<T>
}

export const api = {
  getInfo: () => request<RuntimeInfo>('/api/info'),
  listConnections: () => request<Connection[]>('/api/connections'),
  saveConnection: (conn: Partial<Connection>) =>
    request<Connection>('/api/connections', {
      method: 'POST',
      body: JSON.stringify(conn),
    }),
  deleteConnection: (id: string) =>
    request<{ status: string }>(`/api/connections/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  testConnection: (conn: Partial<Connection>) =>
    request<{
      status: string
      message: string
      detected_datadir?: string
      databases?: string[]
    }>('/api/connections/test', {
      method: 'POST',
      body: JSON.stringify(conn),
    }),
  listBackups: () => request<BackupItem[]>('/api/backups'),
  deleteBackup: (name: string) =>
    request<{ status: string }>(`/api/backups/${encodeURIComponent(name)}`, {
      method: 'DELETE',
    }),
  uploadBackupS3: (name: string) =>
    request<Job>(`/api/backups/${encodeURIComponent(name)}/upload-s3`, {
      method: 'POST',
    }),
  startBackup: (connectionId: string, database: string) =>
    request<Job>('/api/backup', {
      method: 'POST',
      body: JSON.stringify({ connection_id: connectionId, database }),
    }),
  preflightRestore: (targetConnectionId: string, targetDatabase: string) =>
    request<{
      database: string
      exists: boolean
      table_count: number
      estimated_rows: number
    }>('/api/restore/preflight', {
      method: 'POST',
      body: JSON.stringify({
        target_connection_id: targetConnectionId,
        target_database: targetDatabase,
      }),
    }),
  startRestore: (backupFileName: string, targetConnectionId: string, targetDatabase: string) =>
    request<Job>('/api/restore', {
      method: 'POST',
      body: JSON.stringify({
        backup_file_name: backupFileName,
        target_connection_id: targetConnectionId,
        target_database: targetDatabase,
      }),
    }),
  getS3: () => request<S3Config>('/api/s3'),
  saveS3: (cfg: S3Config) =>
    request<{ status: string }>('/api/s3', {
      method: 'POST',
      body: JSON.stringify(cfg),
    }),
  testS3: (cfg: S3Config) =>
    request<{ status: string; message: string }>('/api/s3/test', {
      method: 'POST',
      body: JSON.stringify(cfg),
    }),
  listJobs: () => request<Job[]>('/api/jobs'),
  getJob: (id: string) => request<Job>(`/api/jobs/${encodeURIComponent(id)}`),
}
