import { useCallback, useEffect, useState } from 'react'
import { Toaster, toast } from 'sonner'
import {
  Activity,
  Archive,
  Database,
  Menu,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Terminal,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ConnectionDrawer } from '@/components/connection-drawer'
import { BackupDialog } from '@/components/backup-dialog'
import { JobConsoleDrawer } from '@/components/job-console-drawer'
import { OverviewPage } from '@/pages/overview-page'
import { DatabasesPage } from '@/pages/databases-page'
import { BackupsPage } from '@/pages/backups-page'
import { RestorePage } from '@/pages/restore-page'
import { JobsPage } from '@/pages/jobs-page'
import { SettingsPage } from '@/pages/settings-page'
import { api } from '@/lib/api'
import type { BackupItem, Connection, Job, NavSection, RuntimeInfo, S3Config } from '@/types'

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof Activity }[] = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'databases', label: 'Databases', icon: Database },
  { id: 'backups', label: 'Backups', icon: Archive },
  { id: 'restore', label: 'Restore', icon: RotateCcw },
  { id: 'jobs', label: 'Jobs', icon: Terminal },
  { id: 'settings', label: 'Settings', icon: SlidersHorizontal },
]

const PAGE_TITLES: Record<NavSection, { title: string; subtitle: string }> = {
  overview: { title: 'Overview', subtitle: 'Hybrid MySQL backups at a glance.' },
  databases: { title: 'Databases', subtitle: 'Manage targets, cron schedules, and retention.' },
  backups: { title: 'Backups', subtitle: 'Inspect, download, sync, or restore .tar.gz bundles.' },
  restore: { title: 'Restore', subtitle: 'Automated physical restore into any target database.' },
  jobs: { title: 'Jobs', subtitle: 'Execution history and real-time log streams.' },
  settings: { title: 'Settings', subtitle: 'Object storage and runtime configuration.' },
}

export function App() {
  const [section, setSection] = useState<NavSection>('overview')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const [connections, setConnections] = useState<Connection[]>([])
  const [backups, setBackups] = useState<BackupItem[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [s3, setS3] = useState<S3Config | null>(null)
  const [info, setInfo] = useState<RuntimeInfo | null>(null)

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editingConn, setEditingConn] = useState<Connection | null>(null)
  const [backupModalOpen, setBackupModalOpen] = useState(false)
  const [backupDefaultConnId, setBackupDefaultConnId] = useState<string | undefined>()
  const [activeJobId, setActiveJobId] = useState<string | null>(null)
  const [restoreArchive, setRestoreArchive] = useState<string | undefined>()

  const loadAll = useCallback(async () => {
    const [connRes, backupRes, jobRes, s3Res, infoRes] = await Promise.allSettled([
      api.listConnections(),
      api.listBackups(),
      api.listJobs(),
      api.getS3(),
      api.getInfo(),
    ])
    if (connRes.status === 'fulfilled') setConnections(connRes.value ?? [])
    if (backupRes.status === 'fulfilled') setBackups(backupRes.value ?? [])
    if (jobRes.status === 'fulfilled') setJobs(jobRes.value ?? [])
    if (s3Res.status === 'fulfilled') setS3(s3Res.value)
    if (infoRes.status === 'fulfilled') setInfo(infoRes.value)
  }, [])

  const loadJobs = useCallback(async () => {
    try {
      const list = await api.listJobs()
      setJobs(list ?? [])
    } catch {
      // ignore transient polling failure
    }
  }, [])

  const loadBackups = useCallback(async () => {
    try {
      const list = await api.listBackups()
      setBackups(list ?? [])
    } catch {
      toast.error('Failed to refresh backups')
    }
  }, [])

  const loadConnections = useCallback(async () => {
    try {
      const list = await api.listConnections()
      setConnections(list ?? [])
    } catch {
      toast.error('Failed to refresh databases')
    }
  }, [])

  const loadS3 = useCallback(async () => {
    try {
      const cfg = await api.getS3()
      setS3(cfg)
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    loadAll()
  }, [loadAll])

  const runningCount = jobs.filter((j) => j.status === 'running').length

  useEffect(() => {
    const interval = setInterval(() => {
      loadJobs()
    }, runningCount > 0 ? 3000 : 12000)
    return () => clearInterval(interval)
  }, [loadJobs, runningCount])

  function handleNavigate(next: NavSection) {
    setSection(next)
    setMobileMenuOpen(false)
  }

  function openNewDatabase() {
    setEditingConn(null)
    setDrawerOpen(true)
  }

  function openEditDatabase(conn: Connection) {
    setEditingConn(conn)
    setDrawerOpen(true)
  }

  function openBackupFor(conn?: Connection) {
    setBackupDefaultConnId(conn?.id)
    setBackupModalOpen(true)
  }

  function handleJobStarted(job: Job) {
    setJobs((prev) => [job, ...prev.filter((j) => j.id !== job.id)])
    setActiveJobId(job.id)
  }

  function handleRestoreArchive(fileName: string) {
    setRestoreArchive(fileName)
    setSection('restore')
  }

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-sidebar-border px-5">
        <button
          onClick={() => handleNavigate('overview')}
          className="flex items-center gap-2.5 text-left cursor-pointer group"
        >
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/60 text-foreground transition-colors group-hover:border-foreground/30">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
              aria-hidden="true"
            >
              <path d="M12 3L4 7.5v9L12 21l8-4.5v-9L12 3z" />
              <path d="M4 7.5L12 12l8-4.5" />
              <path d="M12 12v9" />
            </svg>
          </div>
          <div className="leading-tight min-w-0">
            <div className="text-[13px] font-semibold tracking-tight text-foreground truncate">
              xtrabackup-web
            </div>
            <div className="text-[10px] font-mono text-muted-foreground tabular-nums">
              v{info?.version ?? '2.0.0'}
            </div>
          </div>
        </button>
        <button
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden rounded-md p-1 text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const active = section === item.id
          return (
            <button
              key={item.id}
              onClick={() => handleNavigate(item.id)}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-[13px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-accent text-foreground'
                  : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon
                  className={`h-4 w-4 transition-colors ${
                    active ? 'text-foreground' : 'text-muted-foreground'
                  }`}
                />
                {item.label}
              </span>
              {item.id === 'jobs' && runningCount > 0 && (
                <Badge variant="warning" className="px-1.5 py-0 text-[10px]">
                  {runningCount}
                </Badge>
              )}
            </button>
          )
        })}
      </nav>

      <div className="border-t border-sidebar-border p-3">
        <div className="flex items-center justify-between px-2 py-1 text-[11px] text-muted-foreground">
          <span className="font-mono">{info?.docker_runner ? 'Docker runner' : 'Host binary'}</span>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      <Toaster
        position="bottom-right"
        theme="dark"
        toastOptions={{
          className: 'font-sans text-xs border border-border',
        }}
      />

      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 border-r border-sidebar-border bg-sidebar sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-60 max-w-[80vw] border-r border-sidebar-border bg-sidebar h-full">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-border bg-background/85 backdrop-blur px-6 sm:px-8 lg:px-10">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0 space-y-0.5">
              <h1 className="text-[15px] font-semibold tracking-tight truncate">
                {PAGE_TITLES[section].title}
              </h1>
              <p className="hidden sm:block text-xs text-muted-foreground truncate">
                {PAGE_TITLES[section].subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {section === 'databases' && (
              <Button size="sm" onClick={openNewDatabase}>
                <Plus className="h-3.5 w-3.5" />
                <span>Add database</span>
              </Button>
            )}
            {(section === 'backups' || (section === 'overview' && connections.length > 0)) && (
              <Button size="sm" onClick={() => openBackupFor()}>
                <Play className="h-3.5 w-3.5" />
                <span>Backup now</span>
              </Button>
            )}
          </div>
        </header>

        <main className="flex-1 px-6 sm:px-8 lg:px-10 py-8 max-w-6xl w-full mx-auto">
          {section === 'overview' && (
            <OverviewPage
              connections={connections}
              backups={backups}
              jobs={jobs}
              s3={s3}
              info={info}
              onNavigate={handleNavigate}
              onAddDatabase={openNewDatabase}
              onBackupNow={() => openBackupFor()}
              onOpenJob={(id) => setActiveJobId(id)}
            />
          )}

          {section === 'databases' && (
            <DatabasesPage
              connections={connections}
              onEdit={openEditDatabase}
              onBackup={(c) => openBackupFor(c)}
              onRefresh={loadConnections}
            />
          )}

          {section === 'backups' && (
            <BackupsPage
              backups={backups}
              onRefresh={loadBackups}
              onRestoreArchive={handleRestoreArchive}
              onJobStarted={handleJobStarted}
            />
          )}

          {section === 'restore' && (
            <RestorePage
              backups={backups}
              connections={connections}
              jobs={jobs}
              preselectedArchive={restoreArchive}
              onJobStarted={handleJobStarted}
              onOpenJob={(id) => setActiveJobId(id)}
            />
          )}

          {section === 'jobs' && (
            <JobsPage
              jobs={jobs}
              onRefresh={loadJobs}
              onOpenJob={(id) => setActiveJobId(id)}
            />
          )}

          {section === 'settings' && (
            <SettingsPage s3={s3} info={info} onSaved={loadS3} />
          )}
        </main>
      </div>

      <ConnectionDrawer
        open={drawerOpen}
        connection={editingConn}
        onOpenChange={setDrawerOpen}
        onSaved={loadConnections}
      />

      <BackupDialog
        open={backupModalOpen}
        connections={connections}
        defaultConnectionId={backupDefaultConnId}
        onOpenChange={setBackupModalOpen}
        onStarted={handleJobStarted}
      />

      <JobConsoleDrawer
        jobId={activeJobId}
        onClose={() => setActiveJobId(null)}
        onJobEnded={() => {
          loadBackups()
          loadJobs()
          loadConnections()
        }}
      />
    </div>
  )
}
export default App
