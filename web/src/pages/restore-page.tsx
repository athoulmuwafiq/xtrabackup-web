import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, CheckCircle2, Info, Loader2, RotateCcw, Terminal } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input, Label } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { api } from '@/lib/api'
import { formatDateTime, formatRelativeTime } from '@/lib/utils'
import type { BackupItem, Connection, Job } from '@/types'

interface RestorePageProps {
  backups: BackupItem[]
  connections: Connection[]
  jobs: Job[]
  preselectedArchive?: string
  onJobStarted: (job: Job) => void
  onOpenJob: (jobId: string) => void
}

export function RestorePage({
  backups,
  connections,
  jobs,
  preselectedArchive,
  onJobStarted,
  onOpenJob,
}: RestorePageProps) {
  const [selectedArchive, setSelectedArchive] = useState(preselectedArchive || '')
  const [targetConnId, setTargetConnId] = useState('')
  const [targetDb, setTargetDb] = useState('')
  const [checking, setChecking] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [preflight, setPreflight] = useState<{
    database: string
    exists: boolean
    table_count: number
    estimated_rows: number
  } | null>(null)

  useEffect(() => {
    if (preselectedArchive) {
      setSelectedArchive(preselectedArchive)
      const item = backups.find((b) => b.file_name === preselectedArchive)
      if (item && !targetDb) {
        const src = item.metadata?.source_db || item.file_name.split('_')[0]
        setTargetDb(`${src}_restored`)
      }
      return
    }
    if (!selectedArchive && backups.length > 0) {
      const latest = backups[0]
      setSelectedArchive(latest.file_name)
      if (!targetDb) {
        const src = latest.metadata?.source_db || latest.file_name.split('_')[0]
        setTargetDb(`${src}_restored`)
      }
    }
  }, [preselectedArchive, backups, selectedArchive, targetDb])

  useEffect(() => {
    if (!targetConnId && connections.length > 0) {
      setTargetConnId(connections[0].id)
    }
  }, [connections, targetConnId])

  const activeBackup = backups.find((b) => b.file_name === selectedArchive)
  const activeConn = connections.find((c) => c.id === targetConnId)

  function handleSelectArchive(fileName: string) {
    setSelectedArchive(fileName)
    const item = backups.find((b) => b.file_name === fileName)
    if (item) {
      const src = item.metadata?.source_db || item.file_name.split('_')[0]
      setTargetDb(`${src}_restored`)
    }
  }

  async function handleRequestRestore(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedArchive || !targetConnId || !targetDb.trim()) {
      toast.error('Complete all three steps before starting restore')
      return
    }
    setChecking(true)
    try {
      const check = await api.preflightRestore(targetConnId, targetDb.trim())
      setPreflight(check)
      setConfirmOpen(true)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to inspect target database')
    } finally {
      setChecking(false)
    }
  }

  async function handleConfirmRestore() {
    if (!selectedArchive || !targetConnId || !targetDb.trim()) return
    setSubmitting(true)
    try {
      const job = await api.startRestore(selectedArchive, targetConnId, targetDb.trim())
      toast.success(`Restore started into ${targetDb.trim()}`)
      setConfirmOpen(false)
      onJobStarted(job)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to start restore')
    } finally {
      setSubmitting(false)
    }
  }

  const hasExistingData = Boolean(preflight?.exists && preflight.table_count > 0)

  const restoreHistory = useMemo(() => {
    return [...jobs]
      .filter((j) => j.type === 'restore')
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  }, [jobs])

  return (
    <div className="space-y-6">
    <form onSubmit={handleRequestRestore} className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
      <div className="lg:col-span-3 space-y-5">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="font-mono">01</Badge>
              <CardTitle>Choose backup archive</CardTitle>
            </div>
            <CardDescription>Pick a local or S3-synced .tar.gz bundle to restore from.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {backups.length === 0 ? (
              <div className="px-5 py-8 text-xs text-muted-foreground text-center">
                No backup archives available yet.
              </div>
            ) : (
              <div className="divide-y divide-border max-h-72 overflow-y-auto">
                {backups.map((b) => {
                  const selected = b.file_name === selectedArchive
                  const dbName = b.metadata?.source_db || b.file_name.split('_')[0]
                  return (
                    <button
                      type="button"
                      key={b.file_name}
                      onClick={() => handleSelectArchive(b.file_name)}
                      className={`flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition-colors cursor-pointer ${
                        selected ? 'bg-muted/70' : 'hover:bg-muted/30'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium">{dbName}</span>
                          {selected && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
                        </div>
                        <p className="font-mono text-[11px] text-muted-foreground truncate">
                          {b.file_name}
                        </p>
                      </div>
                      <div className="shrink-0 text-right space-y-0.5">
                        <p className="font-mono text-xs">{b.size_human}</p>
                        <p className="text-[11px] text-muted-foreground">{formatDateTime(b.mod_time)}</p>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="font-mono">02</Badge>
              <CardTitle>Select destination</CardTitle>
            </div>
            <CardDescription>
              Restore into any new or existing MySQL database name. Tablespaces are imported automatically.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="restore-conn">Target MySQL connection</Label>
              <Select value={targetConnId} onValueChange={setTargetConnId}>
                <SelectTrigger id="restore-conn">
                  <SelectValue placeholder="Select connection..." />
                </SelectTrigger>
                <SelectContent>
                  {connections.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} ({c.host}:{c.port})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="restore-db">Target database name</Label>
              <Input
                id="restore-db"
                className="font-mono"
                placeholder="billing_restored"
                value={targetDb}
                onChange={(e) => setTargetDb(e.target.value)}
                required
              />
              <p className="text-[11px] text-muted-foreground">
                If the database does not exist, XtraWeb creates it automatically before importing.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="lg:col-span-2 lg:sticky lg:top-24">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="font-mono">03</Badge>
              <CardTitle>Review &amp; run</CardTitle>
            </div>
            <CardDescription>Hybrid restore pipeline summary.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="rounded-md border border-border bg-muted/25 p-3.5 space-y-2.5 font-mono">
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Source</span>
                <span className="truncate text-right">
                  {activeBackup ? activeBackup.metadata?.source_db || activeBackup.file_name : 'Not selected'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Archive</span>
                <span className="truncate text-right">{activeBackup?.size_human || '-'}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-muted-foreground">Server</span>
                <span className="truncate text-right">
                  {activeConn ? `${activeConn.host}:${activeConn.port}` : 'Not selected'}
                </span>
              </div>
              <div className="flex justify-between gap-2 pt-2 border-t border-border">
                <span className="text-muted-foreground">Target DB</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400 truncate">
                  {targetDb.trim() || '-'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <span>Unpack</span>
              <ArrowRight className="h-3 w-3 shrink-0" />
              <span>Prepare</span>
              <ArrowRight className="h-3 w-3 shrink-0" />
              <span>Import tablespace</span>
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={checking || submitting || !selectedArchive || !targetConnId || !targetDb.trim()}
            >
              {checking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              {checking ? 'Checking target database...' : 'Start restore job'}
            </Button>
            {(!selectedArchive || !targetConnId || !targetDb.trim()) && (
              <p className="text-[11px] text-muted-foreground text-center">
                {!selectedArchive
                  ? 'Select a backup archive in step 01.'
                  : !targetConnId
                    ? 'Select a target MySQL connection in step 02.'
                    : 'Enter a target database name in step 02.'}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </form>

    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle>Restore history</CardTitle>
          <CardDescription>Recent physical restore executions and their logs.</CardDescription>
        </div>
        <span className="text-xs font-mono text-muted-foreground tabular-nums">
          {restoreHistory.length} {restoreHistory.length === 1 ? 'run' : 'runs'}
        </span>
      </CardHeader>
      <CardContent className="p-0">
        {restoreHistory.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-muted-foreground">
            No restore jobs have been run yet.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {restoreHistory.map((job) => (
              <div
                key={job.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 hover:bg-muted/25 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[13px] font-medium truncate">{job.title}</span>
                    {job.status === 'completed' && <Badge variant="success">Completed</Badge>}
                    {job.status === 'failed' && <Badge variant="danger">Failed</Badge>}
                    {job.status === 'running' && (
                      <Badge variant="warning">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Running {job.progress}%
                      </Badge>
                    )}
                    {job.status === 'pending' && <Badge variant="outline">Pending</Badge>}
                  </div>
                  <p className="text-[11px] font-mono text-muted-foreground tabular-nums">
                    {job.id} · {formatRelativeTime(job.created_at)} ({formatDateTime(job.created_at)})
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-xs font-mono text-muted-foreground tabular-nums">
                    {job.duration_human || (job.status === 'running' ? 'In progress' : '-')}
                  </span>
                  <Button variant="outline" size="sm" onClick={() => onOpenJob(job.id)}>
                    <Terminal className="h-3.5 w-3.5" />
                    Logs
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>

    <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Confirm restore</DialogTitle>
          <DialogDescription>
            Review target database status before starting the restore job.
          </DialogDescription>
        </DialogHeader>

        <div className="px-6 py-5 space-y-4 text-xs">
          {preflight && (
            <div
              className={`flex items-start gap-2.5 rounded-lg border p-3.5 ${
                hasExistingData
                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                  : 'border-border bg-muted/30 text-muted-foreground'
              }`}
            >
              {hasExistingData ? (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
              ) : (
                <Info className="h-4 w-4 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1 leading-relaxed">
                {hasExistingData ? (
                  <>
                    <p className="font-semibold text-amber-300">Target database is not empty</p>
                    <p>
                      Database <code className="font-mono">{preflight.database}</code> already exists with{' '}
                      <span className="font-mono font-semibold">{preflight.table_count}</span>{' '}
                      {preflight.table_count === 1 ? 'table' : 'tables'} (~
                      <span className="font-mono">{preflight.estimated_rows.toLocaleString()}</span> rows).
                      Restoring will overwrite matching tables.
                    </p>
                  </>
                ) : preflight.exists ? (
                  <p>
                    Database <code className="font-mono text-foreground">{preflight.database}</code> already
                    exists and is empty (0 tables).
                  </p>
                ) : (
                  <p>
                    Database <code className="font-mono text-foreground">{preflight.database}</code> does not
                    exist yet and will be created automatically.
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="rounded-md border border-border bg-muted/20 p-3.5 space-y-2 font-mono">
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Archive</span>
              <span className="truncate text-right">{selectedArchive}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Server</span>
              <span className="truncate text-right">
                {activeConn ? `${activeConn.host}:${activeConn.port}` : '-'}
              </span>
            </div>
            <div className="flex justify-between gap-2 pt-2 border-t border-border">
              <span className="text-muted-foreground">Target DB</span>
              <span className="font-semibold text-foreground truncate">{targetDb.trim()}</span>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setConfirmOpen(false)}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant={hasExistingData ? 'destructive' : 'default'}
            size="sm"
            onClick={handleConfirmRestore}
            disabled={submitting}
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" />
            )}
            {hasExistingData ? 'Overwrite & restore' : 'Confirm & restore'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </div>
  )
}
