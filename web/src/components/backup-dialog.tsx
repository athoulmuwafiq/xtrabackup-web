import { useEffect, useState } from 'react'
import { Loader2, Play } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { api } from '@/lib/api'
import type { Connection, Job } from '@/types'

interface BackupDialogProps {
  open: boolean
  connections: Connection[]
  defaultConnectionId?: string
  onOpenChange: (open: boolean) => void
  onStarted: (job: Job) => void
}

export function BackupDialog({
  open,
  connections,
  defaultConnectionId,
  onOpenChange,
  onStarted,
}: BackupDialogProps) {
  const [selectedId, setSelectedId] = useState('')
  const [starting, setStarting] = useState(false)

  useEffect(() => {
    if (!open) return
    if (defaultConnectionId) {
      setSelectedId(defaultConnectionId)
    } else if (connections.length > 0) {
      setSelectedId(connections[0].id)
    }
  }, [open, defaultConnectionId, connections])

  async function handleStart(e: React.FormEvent) {
    e.preventDefault()
    const conn = connections.find((c) => c.id === selectedId)
    if (!conn) {
      toast.error('Please select a database target')
      return
    }
    setStarting(true)
    try {
      const job = await api.startBackup(conn.id, conn.database)
      toast.success(`Backup started for ${conn.database}`)
      onOpenChange(false)
      onStarted(job)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to start backup')
    } finally {
      setStarting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Run backup now</DialogTitle>
          <DialogDescription>
            Creates a single-file bundle (.tar.gz) containing DDL schema, XtraBackup stream, and metadata.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleStart}>
          <div className="px-6 py-5 space-y-3">
            {connections.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No database targets configured yet. Add a target first.
              </p>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="backup-target">Target database</Label>
                <Select value={selectedId} onValueChange={setSelectedId}>
                  <SelectTrigger id="backup-target">
                    <SelectValue placeholder="Select a database target" />
                  </SelectTrigger>
                  <SelectContent>
                    {connections.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name} ({c.database} @ {c.host}:{c.port})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={starting || connections.length === 0}>
              {starting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              Start backup
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
