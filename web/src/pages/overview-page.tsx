import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Check,
  Cloud,
  Database,
  HardDrive,
  Play,
  Plus,
  Terminal,
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatBytes, formatRelativeTime } from '@/lib/utils'
import type { BackupItem, Connection, Job, NavSection, RuntimeInfo, S3Config } from '@/types'

interface OverviewPageProps {
  connections: Connection[]
  backups: BackupItem[]
  jobs: Job[]
  s3: S3Config | null
  info: RuntimeInfo | null
  onNavigate: (section: NavSection) => void
  onAddDatabase: () => void
  onBackupNow: () => void
  onOpenJob: (jobId: string) => void
}

export function OverviewPage({
  connections,
  backups,
  jobs,
  s3,
  info,
  onNavigate,
  onAddDatabase,
  onBackupNow,
  onOpenJob,
}: OverviewPageProps) {
  const totalBytes = backups.reduce((acc, b) => acc + (b.size_bytes || 0), 0)
  const scheduledCount = connections.filter((c) => c.cron_enabled).length
  const runningJobs = jobs.filter((j) => j.status === 'running')
  const recentJobs = [...jobs]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 6)
  const recentBackups = [...backups]
    .sort((a, b) => new Date(b.mod_time).getTime() - new Date(a.mod_time).getTime())
    .slice(0, 5)

  return (
    <div className="space-y-6">
      {info?.default_auth_warning && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-4 py-2.5">
          <div className="flex items-center gap-2.5 text-xs text-amber-700 dark:text-amber-300/90">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              Default credentials active. Set <code className="font-mono px-1 py-0.5 rounded bg-amber-500/15">AUTH_USER</code> and{' '}
              <code className="font-mono px-1 py-0.5 rounded bg-amber-500/15">AUTH_PASS</code> before exposing externally.
            </span>
          </div>
          <Button variant="ghost" size="sm" className="shrink-0 h-7 text-xs" onClick={() => onNavigate('settings')}>
            Security
            <ArrowRight className="h-3 w-3" />
          </Button>
        </div>
      )}

      {connections.length === 0 ? (
        <Card className="max-w-2xl mx-auto">
          <CardHeader className="pb-4">
            <CardTitle className="text-base">Get started with XtraWeb</CardTitle>
            <CardDescription>
              Three quick steps to configure automated hybrid backups for your MySQL databases.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 divide-y divide-border">
            <div className="flex items-center justify-between gap-4 px-6 py-4">
              <div className="flex items-start gap-3.5">
                <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-[11px] font-mono font-medium">
                  1
                </div>
                <div className="space-y-0.5">
                  <p className="text-sm font-medium">Connect a MySQL database</p>
                  <p className="text-xs text-muted-foreground">
                    Add a local or SSH-tunneled MySQL server and verify connectivity.
                  </p>
                </div>
              </div>
              <Button size="sm" className="shrink-0" onClick={onAddDatabase}>
                <Plus className="h-3.5 w-3.5" />
                Add database
              </Button>
            </div>

            <div className="flex items-center justify-between gap-4 px-6 py-4">
              <div className="flex items-start gap-3.5">
                <div
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-mono font-medium ${
                    s3?.enabled
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-500'
                      : 'border-border bg-muted text-muted-foreground'
                  }`}
                >
                  {s3?.enabled ? <Check className="h-3.5 w-3.5" /> : '2'}
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium">Configure S3 object storage</p>
                    <Badge variant="outline" className="text-[10px]">Optional</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {s3?.enabled && s3.bucket
                      ? `Connected to bucket ${s3.bucket}.`
                      : 'Sync .tar.gz bundles offsite to AWS S3, Cloudflare R2, or MinIO.'}
                  </p>
                </div>
              </div>
              <Button variant="outline" size="sm" className="shrink-0" onClick={() => onNavigate('settings')}>
                {s3?.enabled ? 'Edit S3' : 'Configure S3'}
              </Button>
            </div>

            <div className="flex items-center justify-between gap-4 px-6 py-4 opacity-60">
              <div className="flex items-start gap-3.5">
                <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-[11px] font-mono font-medium text-muted-foreground">
                  3
                </div>
                <div className="space-y-0.5">
                  <p className="text-sm font-medium">Run your first backup</p>
                  <p className="text-xs text-muted-foreground">
                    Create a portable .tar.gz archive or enable a cron schedule.
                  </p>
                </div>
              </div>
              <Button variant="outline" size="sm" className="shrink-0" disabled>
                <Play className="h-3.5 w-3.5" />
                Backup now
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardContent className="p-5 space-y-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Databases</span>
                  <Database className="h-3.5 w-3.5" />
                </div>
                <div className="text-2xl font-semibold tracking-tight font-mono">{connections.length}</div>
                <p className="text-[11px] text-muted-foreground">{scheduledCount} with cron schedule</p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5 space-y-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Backup archives</span>
                  <Archive className="h-3.5 w-3.5" />
                </div>
                <div className="text-2xl font-semibold tracking-tight font-mono">{backups.length}</div>
                <p className="text-[11px] text-muted-foreground">
                  {backups.filter((b) => b.s3_uploaded).length} synced to S3
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5 space-y-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Stored size</span>
                  <HardDrive className="h-3.5 w-3.5" />
                </div>
                <div className="text-2xl font-semibold tracking-tight font-mono">{formatBytes(totalBytes)}</div>
                <p className="text-[11px] text-muted-foreground">Compressed .tar.gz bundles</p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5 space-y-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Object storage</span>
                  <Cloud className="h-3.5 w-3.5" />
                </div>
                <div className="flex items-center gap-2 pt-0.5">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      s3?.enabled ? 'bg-emerald-500' : 'bg-zinc-500'
                    }`}
                  />
                  <span className="text-lg font-semibold tracking-tight">
                    {s3?.enabled ? 'Connected' : 'Disabled'}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground truncate font-mono">
                  {s3?.enabled && s3.bucket ? s3.bucket : 'Configure in Settings'}
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <Card className="lg:col-span-3">
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Recent activity</CardTitle>
                <CardDescription>
                  {runningJobs.length > 0
                    ? `${runningJobs.length} job currently running`
                    : 'Latest backup, restore, and S3 upload runs'}
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => onNavigate('jobs')}>
                View all
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              {recentJobs.length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-muted-foreground">
                  No jobs executed yet. Click <button className="underline text-foreground cursor-pointer" onClick={onBackupNow}>Backup now</button> to run your first backup.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {recentJobs.map((job) => (
                    <button
                      key={job.id}
                      onClick={() => onOpenJob(job.id)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left hover:bg-muted/40 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium truncate">{job.title}</span>
                          <Badge
                            variant={
                              job.status === 'completed'
                                ? 'success'
                                : job.status === 'failed'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {job.status}
                          </Badge>
                        </div>
                        <p className="text-[11px] font-mono text-muted-foreground">
                          {job.id} · {formatRelativeTime(job.created_at)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-xs text-muted-foreground font-mono">
                        <span>{job.duration_human || '...'}</span>
                        <Terminal className="h-3.5 w-3.5" />
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Latest archives</CardTitle>
                <CardDescription>Portable .tar.gz bundles</CardDescription>
              </div>
              <Button variant="ghost" size="sm" onClick={() => onNavigate('backups')}>
                All
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              {recentBackups.length === 0 ? (
                <div className="px-5 py-10 text-center space-y-2">
                  <p className="text-xs text-muted-foreground">No archives yet.</p>
                  <Button variant="outline" size="sm" onClick={onBackupNow}>
                    <Play className="h-3 w-3" />
                    Run backup
                  </Button>
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {recentBackups.map((b) => (
                    <div
                      key={b.file_name}
                      className="flex items-center justify-between gap-3 px-5 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium font-mono truncate">
                          {b.metadata?.source_db || b.file_name.split('_')[0]}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {formatRelativeTime(b.mod_time)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {b.s3_uploaded && <Badge variant="success">S3</Badge>}
                        <span className="text-xs font-mono text-muted-foreground">{b.size_human}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
        </>
      )}
    </div>
  )
}
