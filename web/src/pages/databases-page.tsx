import { useMemo, useState } from 'react'
import { Clock, Cloud, Database, Loader2, Pencil, Play, Radio, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { api } from '@/lib/api'
import { cronLabel, formatRelativeTime } from '@/lib/utils'
import type { Connection } from '@/types'

interface DatabasesPageProps {
  connections: Connection[]
  onEdit: (conn: Connection) => void
  onBackup: (conn: Connection) => void
  onRefresh: () => void
}

export function DatabasesPage({ connections, onEdit, onBackup, onRefresh }: DatabasesPageProps) {
  const [query, setQuery] = useState('')
  const [testingId, setTestingId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Connection | null>(null)
  const [deleting, setDeleting] = useState(false)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return connections
    return connections.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.database.toLowerCase().includes(q) ||
        c.host.toLowerCase().includes(q),
    )
  }, [connections, query])

  async function handlePing(conn: Connection) {
    setTestingId(conn.id)
    try {
      const res = await api.testConnection(conn)
      toast.success(
        res.detected_datadir
          ? `${conn.name}: reachable (${res.detected_datadir})`
          : `${conn.name}: MySQL reachable`,
      )
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Connection failed')
    } finally {
      setTestingId(null)
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await api.deleteConnection(deleteTarget.id)
      toast.success(`Removed ${deleteTarget.name}`)
      setDeleteTarget(null)
      onRefresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete target')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search databases..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <span className="text-xs font-mono text-muted-foreground">
          {filtered.length} {filtered.length === 1 ? 'target' : 'targets'}
        </span>
      </div>

      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <Database className="mx-auto h-6 w-6 text-muted-foreground/70" />
            <p className="text-sm font-medium">
              {connections.length === 0 ? 'No database targets yet' : 'No matching databases'}
            </p>
            <p className="text-xs text-muted-foreground">
              {connections.length === 0
                ? 'Add a MySQL database target to configure schedules and run backups.'
                : 'Try another search term.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/30 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-3 pl-6 pr-4 font-medium">Target</th>
                  <th className="py-3 px-4 font-medium">Endpoint</th>
                  <th className="py-3 px-4 font-medium">Schedule</th>
                  <th className="py-3 px-4 font-medium">Retention</th>
                  <th className="py-3 px-4 font-medium">S3</th>
                  <th className="py-3 px-4 font-medium">Last backup</th>
                  <th className="py-3 pl-4 pr-6 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/25 transition-colors">
                    <td className="py-4 pl-6 pr-4">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-foreground text-[13px]">{c.name}</span>
                        {c.use_ssh && <Badge variant="warning">SSH</Badge>}
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground mt-0.5">{c.database}</div>
                    </td>
                    <td className="py-4 px-4 font-mono text-muted-foreground tabular-nums">
                      {c.user}@{c.host}:{c.port}
                    </td>
                    <td className="py-4 px-4">
                      {c.cron_enabled ? (
                        <Badge variant="success">
                          <Clock className="h-3 w-3" />
                          {cronLabel(c.cron_schedule)}
                        </Badge>
                      ) : (
                        <Badge variant="outline">Manual</Badge>
                      )}
                    </td>
                    <td className="py-4 px-4 font-mono text-muted-foreground tabular-nums">
                      {c.retention_days || 7}d
                    </td>
                    <td className="py-4 px-4">
                      {c.upload_s3 ? (
                        <Badge variant="info">
                          <Cloud className="h-3 w-3" />
                          Auto
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">Off</span>
                      )}
                    </td>
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-2">
                        {c.last_status === 'completed' && (
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        )}
                        {c.last_status === 'failed' && (
                          <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                        )}
                        <span className="text-muted-foreground">
                          {formatRelativeTime(c.last_backup_at)}
                        </span>
                      </div>
                    </td>
                    <td className="py-3.5 pl-3 pr-5">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Test connection"
                          onClick={() => handlePing(c)}
                          disabled={testingId === c.id}
                        >
                          {testingId === c.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Radio className="h-3.5 w-3.5" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Run backup now"
                          onClick={() => onBackup(c)}
                        >
                          <Play className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Edit target"
                          onClick={() => onEdit(c)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Delete target"
                          className="hover:text-red-500"
                          onClick={() => setDeleteTarget(c)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete database target?"
        description={`This removes "${deleteTarget?.name}" and its cron schedule. Existing backup archives are kept.`}
        confirmLabel="Delete"
        destructive
        loading={deleting}
        onConfirm={confirmDelete}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      />
    </div>
  )
}
