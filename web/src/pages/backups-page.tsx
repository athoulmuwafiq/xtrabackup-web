import { useMemo, useState } from 'react'
import { Archive, CloudUpload, Download, RefreshCw, RotateCcw, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/utils'
import type { BackupItem, Job } from '@/types'

interface BackupsPageProps {
  backups: BackupItem[]
  onRefresh: () => void
  onRestoreArchive: (fileName: string) => void
  onJobStarted: (job: Job) => void
}

export function BackupsPage({
  backups,
  onRefresh,
  onRestoreArchive,
  onJobStarted,
}: BackupsPageProps) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 's3' | 'local'>('all')
  const [deleteTarget, setDeleteTarget] = useState<BackupItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return backups.filter((b) => {
      if (filter === 's3' && !b.s3_uploaded) return false
      if (filter === 'local' && b.s3_uploaded) return false
      if (!q) return true
      const db = b.metadata?.source_db || ''
      return b.file_name.toLowerCase().includes(q) || db.toLowerCase().includes(q)
    })
  }, [backups, query, filter])

  async function handleUploadS3(item: BackupItem) {
    try {
      const job = await api.uploadBackupS3(item.file_name)
      toast.success('S3 upload started')
      onJobStarted(job)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to start S3 upload')
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await api.deleteBackup(deleteTarget.file_name)
      toast.success(`Deleted ${deleteTarget.file_name}`)
      setDeleteTarget(null)
      onRefresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete archive')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search archives..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="inline-flex items-center rounded-lg border border-border p-1 bg-muted/40">
            {(['all', 's3', 'local'] as const).map((key) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors cursor-pointer ${
                  filter === key
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {key === 's3' ? 'S3 synced' : key}
              </button>
            ))}
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={onRefresh}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <Archive className="mx-auto h-6 w-6 text-muted-foreground/70" />
            <p className="text-sm font-medium">No backup archives found</p>
            <p className="text-xs text-muted-foreground">
              {backups.length === 0
                ? 'Run a backup to generate your first single-file .tar.gz bundle.'
                : 'Try adjusting your search or filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/30 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-3 pl-6 pr-4 font-medium">Archive</th>
                  <th className="py-3 px-4 font-medium">Tables</th>
                  <th className="py-3 px-4 font-medium">Size</th>
                  <th className="py-3 px-4 font-medium">Duration</th>
                  <th className="py-3 px-4 font-medium">Storage</th>
                  <th className="py-3 px-4 font-medium">Created</th>
                  <th className="py-3 pl-4 pr-6 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((b) => {
                  const dbName = b.metadata?.source_db || b.file_name.split('_')[0]
                  const encoded = encodeURIComponent(b.file_name)
                  return (
                    <tr key={b.file_name} className="hover:bg-muted/25 transition-colors">
                      <td className="py-4 pl-6 pr-4">
                        <div className="font-medium text-foreground text-[13px]">{dbName}</div>
                        <div className="font-mono text-[11px] text-muted-foreground mt-0.5 truncate max-w-[260px]">
                          {b.file_name}
                        </div>
                      </td>
                      <td className="py-4 px-4 font-mono text-muted-foreground tabular-nums">
                        {b.metadata?.total_tables ?? '-'}
                      </td>
                      <td className="py-4 px-4 font-mono font-medium tabular-nums">{b.size_human}</td>
                      <td className="py-4 px-4 font-mono text-muted-foreground tabular-nums">
                        {b.metadata?.duration_human || '-'}
                      </td>
                      <td className="py-4 px-4">
                        {b.s3_uploaded ? (
                          <Badge variant="success" title={b.s3_url}>
                            S3 synced
                          </Badge>
                        ) : (
                          <Badge variant="outline">Local</Badge>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-muted-foreground">
                        {formatDateTime(b.mod_time)}
                      </td>
                      <td className="py-3.5 pl-3 pr-5">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Restore archive"
                            onClick={() => onRestoreArchive(b.file_name)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Upload to S3"
                            onClick={() => handleUploadS3(b)}
                          >
                            <CloudUpload className="h-3.5 w-3.5" />
                          </Button>
                          <a
                            href={`/api/backups/${encoded}/download`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                            title="Download archive"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Delete archive"
                            className="hover:text-red-500"
                            onClick={() => setDeleteTarget(b)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete backup archive?"
        description={`This permanently removes "${deleteTarget?.file_name}" from local storage and S3 (if enabled).`}
        confirmLabel="Delete permanently"
        destructive
        loading={deleting}
        onConfirm={confirmDelete}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      />
    </div>
  )
}
