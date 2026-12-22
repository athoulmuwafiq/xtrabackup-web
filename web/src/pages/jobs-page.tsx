import { useMemo, useState } from 'react'
import { Loader2, RefreshCw, Terminal } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/utils'
import type { Job, JobStatus } from '@/types'

interface JobsPageProps {
  jobs: Job[]
  onRefresh: () => void
  onOpenJob: (jobId: string) => void
}

export function JobsPage({ jobs, onRefresh, onOpenJob }: JobsPageProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | JobStatus>('all')

  const sorted = useMemo(() => {
    return [...jobs]
      .filter((j) => statusFilter === 'all' || j.status === statusFilter)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  }, [jobs, statusFilter])

  const renderStatus = (job: Job) => {
    if (job.status === 'completed') return <Badge variant="success">Completed</Badge>
    if (job.status === 'failed') return <Badge variant="danger">Failed</Badge>
    if (job.status === 'running') {
      return (
        <Badge variant="warning">
          <Loader2 className="h-3 w-3 animate-spin" />
          Running {job.progress}%
        </Badge>
      )
    }
    return <Badge variant="outline">Pending</Badge>
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center rounded-lg border border-border p-1 bg-muted/40">
          {(['all', 'running', 'completed', 'failed'] as const).map((status) => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors cursor-pointer ${
                statusFilter === status
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={onRefresh}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      <Card className="overflow-hidden">
        {sorted.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <Terminal className="mx-auto h-6 w-6 text-muted-foreground/70" />
            <p className="text-sm font-medium">No jobs recorded</p>
            <p className="text-xs text-muted-foreground">
              Backup, restore, and S3 upload logs will appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/30 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-3 pl-6 pr-4 font-medium">Job</th>
                  <th className="py-3 px-4 font-medium">Type</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Duration</th>
                  <th className="py-3 px-4 font-medium">Started</th>
                  <th className="py-3 pl-4 pr-6 font-medium text-right">Logs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sorted.map((job) => (
                  <tr key={job.id} className="hover:bg-muted/25 transition-colors">
                    <td className="py-4 pl-6 pr-4">
                      <div className="font-medium text-foreground text-[13px]">{job.title}</div>
                      <div className="font-mono text-[11px] text-muted-foreground mt-0.5 tabular-nums">{job.id}</div>
                    </td>
                    <td className="py-4 px-4 font-mono text-[11px] text-muted-foreground uppercase">
                      {job.type.replace('_', ' ')}
                    </td>
                    <td className="py-4 px-4">{renderStatus(job)}</td>
                    <td className="py-4 px-4 font-mono text-muted-foreground tabular-nums">
                      {job.duration_human || (job.status === 'running' ? 'In progress' : '-')}
                    </td>
                    <td className="py-4 px-4 text-muted-foreground tabular-nums">
                      {formatDateTime(job.created_at)}
                    </td>
                    <td className="py-4 pl-4 pr-6 text-right">
                      <Button variant="outline" size="sm" onClick={() => onOpenJob(job.id)}>
                        <Terminal className="h-3.5 w-3.5" />
                        Logs
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
