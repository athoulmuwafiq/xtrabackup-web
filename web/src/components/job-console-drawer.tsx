import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Loader2, Search, Terminal } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import type { Job } from '@/types'

interface JobConsoleDrawerProps {
  jobId: string | null
  onClose: () => void
  onJobEnded: () => void
}

export function JobConsoleDrawer({ jobId, onClose, onJobEnded }: JobConsoleDrawerProps) {
  const [job, setJob] = useState<Job | null>(null)
  const [lines, setLines] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [copied, setCopied] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!jobId) {
      setJob(null)
      setLines([])
      setQuery('')
      setStreaming(false)
      return
    }

    let closed = false
    let source: EventSource | null = null

    api
      .getJob(jobId)
      .then((data) => {
        if (closed) return
        setJob(data)
        setLines(data.logs ?? [])

        if (data.status === 'completed' || data.status === 'failed') {
          setStreaming(false)
          return
        }

        setStreaming(true)
        source = new EventSource(`/api/jobs/${encodeURIComponent(jobId)}/stream`)
        source.onmessage = (event) => {
          setLines((prev) => [...prev, event.data])
        }
        source.onerror = () => {
          setStreaming(false)
          source?.close()
          api
            .getJob(jobId)
            .then((fresh) => {
              if (!closed) setJob(fresh)
            })
            .catch(() => {})
          onJobEnded()
        }
      })
      .catch(() => {
        if (!closed) toast.error('Failed to load job logs')
      })

    return () => {
      closed = true
      source?.close()
    }
  }, [jobId, onJobEnded])

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [lines])

  const filteredLines = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return lines
    return lines.filter((line) => line.toLowerCase().includes(q))
  }, [lines, query])

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopied(true)
      toast.success('Logs copied to clipboard')
      setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error('Clipboard access denied')
    }
  }

  const statusBadge = () => {
    if (!job) return <Badge variant="outline">Loading</Badge>
    if (job.status === 'completed') return <Badge variant="success">Completed</Badge>
    if (job.status === 'failed') return <Badge variant="danger">Failed</Badge>
    return (
      <Badge variant="warning">
        <Loader2 className="h-3 w-3 animate-spin" />
        Running {job.progress}%
      </Badge>
    )
  }

  const lineClass = (text: string) => {
    if (text.includes('[ERROR]') || text.toLowerCase().includes('failed')) return 'text-red-400 font-medium'
    if (text.includes('[SUCCESS]') || text.includes('completed OK!')) return 'text-emerald-400 font-medium'
    if (text.includes('[STEP') || text.includes('==>') || text.includes('[S3]')) return 'text-sky-400'
    return 'text-zinc-300'
  }

  return (
    <Dialog open={Boolean(jobId)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent side="right" className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5">
            <Terminal className="h-4 w-4 text-muted-foreground" />
            <span className="truncate">{job?.title ?? 'Execution logs'}</span>
            {statusBadge()}
          </DialogTitle>
          <DialogDescription className="font-mono">
            Job ID: {jobId ?? '-'} {job?.duration_human ? `· Duration: ${job.duration_human}` : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2 border-b border-border px-6 py-2.5 bg-muted/20">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter log lines..."
              className="h-8 pl-8 font-mono text-xs"
            />
          </div>
          <Button variant="outline" size="sm" onClick={handleCopy} disabled={lines.length === 0}>
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            Copy
          </Button>
        </div>

        <div
          ref={scrollRef}
          className="log-scroll flex-1 overflow-auto bg-[#050507] p-5 font-mono text-[12px] leading-relaxed"
        >
          {filteredLines.length === 0 ? (
            <div className="text-zinc-500">
              {streaming ? 'Waiting for live output...' : 'No log lines match your filter.'}
            </div>
          ) : (
            filteredLines.map((line, idx) => (
              <div key={idx} className={`whitespace-pre-wrap break-all ${lineClass(line)}`}>
                {line}
              </div>
            ))
          )}
        </div>

        <DialogFooter className="justify-between">
          <span className="font-mono text-[11px] text-muted-foreground">
            {streaming ? 'Live SSE stream connected' : `${lines.length} lines`}
          </span>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
