import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Cloud,
  Database,
  Loader2,
  Radio,
  Server,
  Shield,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api'
import type { Connection } from '@/types'

interface ConnectionDrawerProps {
  open: boolean
  connection: Connection | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}

type Step = 1 | 2 | 3

const STEPS: { id: Step; label: string }[] = [
  { id: 1, label: 'Connect' },
  { id: 2, label: 'Target' },
  { id: 3, label: 'Policies' },
]

const CRON_PRESETS = [
  { value: '0 */6 * * *', label: 'Every 6 hours (recommended)' },
  { value: '0 */12 * * *', label: 'Every 12 hours' },
  { value: '0 2 * * *', label: 'Daily at 02:00' },
  { value: '0 3 * * *', label: 'Daily at 03:00' },
  { value: '0 6,12,18,0 * * *', label: '4 times daily (00, 06, 12, 18)' },
  { value: '0 * * * *', label: 'Every hour' },
  { value: 'custom', label: 'Custom cron expression' },
]

function emptyConnection(): Partial<Connection> {
  return {
    id: '',
    name: '',
    database: '',
    host: '127.0.0.1',
    port: 3306,
    user: 'root',
    password: '',
    data_dir: '',
    use_ssh: false,
    ssh_host: '',
    ssh_port: 22,
    ssh_user: 'root',
    ssh_password: '',
    ssh_key: '',
    cron_enabled: false,
    cron_schedule: '0 */6 * * *',
    retention_days: 7,
    upload_s3: false,
    delete_local_after_s3: false,
  }
}

export function ConnectionDrawer({ open, connection, onOpenChange, onSaved }: ConnectionDrawerProps) {
  const [step, setStep] = useState<Step>(1)
  const [form, setForm] = useState<Partial<Connection>>(emptyConnection())
  const [cronPreset, setCronPreset] = useState('0 */6 * * *')
  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)
  const [discoveredDbs, setDiscoveredDbs] = useState<string[]>([])
  const [manualDbInput, setManualDbInput] = useState(false)

  useEffect(() => {
    if (!open) return
    const next = connection ? { ...connection } : emptyConnection()
    setStep(1)
    setForm(next)
    setTestResult(null)
    setDiscoveredDbs([])
    setManualDbInput(false)
    const match = CRON_PRESETS.find((p) => p.value === next.cron_schedule && p.value !== 'custom')
    setCronPreset(match ? match.value : 'custom')
  }, [open, connection])

  const update = <K extends keyof Connection>(key: K, value: Connection[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function runTest(advanceOnSuccess: boolean) {
    if (!form.host?.trim() || !form.user?.trim()) {
      toast.error('Host and username are required')
      return
    }
    setTesting(true)
    setTestResult(null)
    try {
      const res = await api.testConnection({
        ...form,
        port: Number(form.port) || 3306,
        ssh_port: Number(form.ssh_port) || 22,
      })
      const dbs = res.databases ?? []
      setDiscoveredDbs(dbs)
      if (dbs.length > 0 && !form.database) {
        update('database', dbs[0])
        if (!form.name) update('name', dbs[0])
      }
      if (res.detected_datadir && !form.data_dir) {
        update('data_dir', res.detected_datadir)
      }
      const dbNote = dbs.length > 0 ? `${dbs.length} databases found` : 'Connection verified'
      setTestResult({ ok: true, message: dbNote })
      toast.success('Database connection verified')
      if (advanceOnSuccess) {
        setStep(2)
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection failed'
      setTestResult({ ok: false, message: msg })
      toast.error(msg)
    } finally {
      setTesting(false)
    }
  }

  function handleNextFromStep2() {
    if (!form.database?.trim() || !form.name?.trim()) {
      toast.error('Database name and label are required')
      return
    }
    setStep(3)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name?.trim() || !form.database?.trim() || !form.host?.trim()) {
      toast.error('Label, database, and host are required')
      return
    }
    setSaving(true)
    try {
      await api.saveConnection({
        ...form,
        port: Number(form.port) || 3306,
        ssh_port: Number(form.ssh_port) || 22,
        retention_days: Math.max(1, Number(form.retention_days) || 7),
        cron_schedule:
          cronPreset === 'custom' ? form.cron_schedule?.trim() || '0 */6 * * *' : cronPreset,
      })
      toast.success(connection ? 'Database updated' : 'Database added')
      onSaved()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save database')
    } finally {
      setSaving(false)
    }
  }

  const useDbSelect = discoveredDbs.length > 0 && !manualDbInput

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Server className="h-4 w-4 text-muted-foreground" />
            {connection ? 'Edit database target' : 'Add database target'}
          </DialogTitle>
          <DialogDescription>
            {step === 1 && 'Enter MySQL credentials and verify connectivity.'}
            {step === 2 && 'Select the database you want to back up and give it a label.'}
            {step === 3 && 'Configure optional backup schedule, retention, and S3 sync.'}
          </DialogDescription>
        </DialogHeader>

        {/* Resend-grade horizontal stepper */}
        <div className="border-b border-border px-6 py-3 bg-muted/15">
          <div className="grid grid-cols-3 gap-3">
            {STEPS.map((item) => {
              const isDone = step > item.id
              const isActive = step === item.id
              const canJump = Boolean(connection) || item.id <= step
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!canJump}
                  onClick={() => canJump && setStep(item.id)}
                  className={`group flex flex-col gap-1.5 text-left transition-opacity ${
                    canJump ? 'cursor-pointer' : 'cursor-default opacity-50'
                  }`}
                >
                  <div
                    className={`h-1 w-full rounded-full transition-colors ${
                      isActive
                        ? 'bg-foreground'
                        : isDone
                          ? 'bg-emerald-500'
                          : 'bg-border'
                    }`}
                  />
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded-full font-mono text-[10px] ${
                        isDone
                          ? 'bg-emerald-500/15 text-emerald-500'
                          : isActive
                            ? 'bg-foreground text-background font-semibold'
                            : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {isDone ? <Check className="h-2.5 w-2.5" /> : item.id}
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        isActive ? 'text-foreground' : 'text-muted-foreground'
                      }`}
                    >
                      {item.label}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-6 py-5">
            {/* STEP 1: CONNECT */}
            {step === 1 && (
              <div className="space-y-5">
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2 space-y-1.5">
                    <Label htmlFor="conn-host">Host</Label>
                    <Input
                      id="conn-host"
                      className="font-mono"
                      placeholder="127.0.0.1"
                      value={form.host ?? ''}
                      onChange={(e) => update('host', e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="conn-port">Port</Label>
                    <Input
                      id="conn-port"
                      type="number"
                      className="font-mono"
                      value={form.port ?? 3306}
                      onChange={(e) => update('port', Number(e.target.value))}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="conn-user">Username</Label>
                    <Input
                      id="conn-user"
                      className="font-mono"
                      value={form.user ?? ''}
                      onChange={(e) => update('user', e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="conn-pass">Password</Label>
                    <Input
                      id="conn-pass"
                      type="password"
                      className="font-mono"
                      placeholder={connection ? 'Leave unchanged' : 'Optional'}
                      value={form.password ?? ''}
                      onChange={(e) => update('password', e.target.value)}
                    />
                  </div>
                </div>

                {/* Optional SSH Tunnel inside Connect step */}
                <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2.5">
                      <Shield className="h-4 w-4 text-muted-foreground" />
                      <div>
                        <p className="text-xs font-medium">Connect via SSH tunnel</p>
                        <p className="text-[11px] text-muted-foreground">
                          Required when MySQL runs on a remote host.
                        </p>
                      </div>
                    </div>
                    <Switch
                      checked={Boolean(form.use_ssh)}
                      onCheckedChange={(checked) => update('use_ssh', checked)}
                    />
                  </div>

                  {form.use_ssh && (
                    <div className="space-y-3 pt-2 border-t border-border">
                      <div className="grid grid-cols-3 gap-3">
                        <div className="col-span-2 space-y-1.5">
                          <Label htmlFor="conn-ssh-host">SSH host</Label>
                          <Input
                            id="conn-ssh-host"
                            className="font-mono"
                            placeholder="192.168.1.10"
                            value={form.ssh_host ?? ''}
                            onChange={(e) => update('ssh_host', e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="conn-ssh-port">Port</Label>
                          <Input
                            id="conn-ssh-port"
                            type="number"
                            className="font-mono"
                            value={form.ssh_port ?? 22}
                            onChange={(e) => update('ssh_port', Number(e.target.value))}
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label htmlFor="conn-ssh-user">SSH user</Label>
                          <Input
                            id="conn-ssh-user"
                            className="font-mono"
                            value={form.ssh_user ?? ''}
                            onChange={(e) => update('ssh_user', e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="conn-ssh-pass">SSH password</Label>
                          <Input
                            id="conn-ssh-pass"
                            type="password"
                            className="font-mono"
                            placeholder={connection ? 'Leave unchanged' : 'Optional'}
                            value={form.ssh_password ?? ''}
                            onChange={(e) => update('ssh_password', e.target.value)}
                          />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="conn-ssh-key">SSH private key (optional)</Label>
                        <Textarea
                          id="conn-ssh-key"
                          className="font-mono text-xs"
                          placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                          value={form.ssh_key ?? ''}
                          onChange={(e) => update('ssh_key', e.target.value)}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {testResult && (
                  <div
                    className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-mono ${
                      testResult.ok
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                        : 'border-red-500/30 bg-red-500/10 text-red-400'
                    }`}
                  >
                    {testResult.ok && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                    <span className="truncate">{testResult.message}</span>
                  </div>
                )}
              </div>
            )}

            {/* STEP 2: TARGET */}
            {step === 2 && (
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="conn-db">Database name</Label>
                    {discoveredDbs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setManualDbInput((v) => !v)}
                        className="text-[11px] text-muted-foreground hover:text-foreground underline cursor-pointer"
                      >
                        {manualDbInput ? 'Pick from discovered list' : 'Type manually'}
                      </button>
                    )}
                  </div>
                  {useDbSelect ? (
                    <Select
                      value={form.database ?? ''}
                      onValueChange={(val) => {
                        update('database', val)
                        if (!form.name) update('name', val)
                      }}
                    >
                      <SelectTrigger id="conn-db" className="font-mono">
                        <SelectValue placeholder="Select database..." />
                      </SelectTrigger>
                      <SelectContent>
                        {discoveredDbs.map((db) => (
                          <SelectItem key={db} value={db} className="font-mono">
                            {db}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id="conn-db"
                      className="font-mono"
                      placeholder="billing_db"
                      value={form.database ?? ''}
                      onChange={(e) => {
                        const val = e.target.value
                        update('database', val)
                      }}
                      required
                    />
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    {discoveredDbs.length > 0
                      ? `${discoveredDbs.length} databases discovered from ${form.host}.`
                      : 'Enter the exact MySQL schema name to back up.'}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="conn-name">Friendly label</Label>
                  <Input
                    id="conn-name"
                    placeholder="Production Billing"
                    value={form.name ?? ''}
                    onChange={(e) => update('name', e.target.value)}
                    required
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Shown in the dashboard, backup archives, and job logs.
                  </p>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-border">
                  <Label htmlFor="conn-datadir">MySQL data directory (optional)</Label>
                  <Input
                    id="conn-datadir"
                    className="font-mono"
                    placeholder="Auto-detected from @@datadir"
                    value={form.data_dir ?? ''}
                    onChange={(e) => update('data_dir', e.target.value)}
                  />
                </div>

                <div className="rounded-md border border-border bg-muted/20 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-muted-foreground font-mono">
                  <Database className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {form.user}@{form.host}:{form.port}
                    {form.use_ssh ? ` via ${form.ssh_host}` : ''}
                  </span>
                </div>
              </div>
            )}

            {/* STEP 3: POLICIES */}
            {step === 3 && (
              <div className="space-y-4">
                {/* Automated Schedule Card */}
                <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-2.5">
                      <Clock className="h-4 w-4 text-muted-foreground" />
                      <div>
                        <p className="text-xs font-medium">Automated schedule</p>
                        <p className="text-[11px] text-muted-foreground">
                          Run backups in the background with cron.
                        </p>
                      </div>
                    </div>
                    <Switch
                      checked={Boolean(form.cron_enabled)}
                      onCheckedChange={(checked) => update('cron_enabled', checked)}
                    />
                  </div>

                  {form.cron_enabled && (
                    <div className="space-y-3 pt-3 border-t border-border">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2 space-y-1.5">
                          <Label htmlFor="conn-cron-preset">Frequency</Label>
                          <Select
                            value={cronPreset}
                            onValueChange={(val) => {
                              setCronPreset(val)
                              if (val !== 'custom') {
                                update('cron_schedule', val)
                              }
                            }}
                          >
                            <SelectTrigger id="conn-cron-preset">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {CRON_PRESETS.map((p) => (
                                <SelectItem key={p.value} value={p.value}>
                                  {p.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="conn-retention">Retention (days)</Label>
                          <Input
                            id="conn-retention"
                            type="number"
                            min={1}
                            className="font-mono"
                            value={form.retention_days ?? 7}
                            onChange={(e) => update('retention_days', Number(e.target.value))}
                          />
                        </div>
                      </div>
                      {cronPreset === 'custom' && (
                        <div className="space-y-1.5">
                          <Label htmlFor="conn-cron-expr">Cron expression (5 fields)</Label>
                          <Input
                            id="conn-cron-expr"
                            className="font-mono"
                            placeholder="0 */6 * * *"
                            value={form.cron_schedule ?? ''}
                            onChange={(e) => update('cron_schedule', e.target.value)}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* S3 Sync Card */}
                <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-3.5">
                  <div className="flex items-center gap-2.5">
                    <Cloud className="h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="text-xs font-medium">S3 object storage</p>
                      <p className="text-[11px] text-muted-foreground">
                        Sync completed archives to your configured S3 bucket.
                      </p>
                    </div>
                  </div>
                  <div className="space-y-3 pt-2 border-t border-border">
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-xs text-muted-foreground">
                        Upload archive after backup completes
                      </span>
                      <Switch
                        checked={Boolean(form.upload_s3)}
                        onCheckedChange={(checked) => update('upload_s3', checked)}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-xs text-muted-foreground">
                        Delete local file after S3 upload succeeds
                      </span>
                      <Switch
                        checked={Boolean(form.delete_local_after_s3)}
                        onCheckedChange={(checked) => update('delete_local_after_s3', checked)}
                      />
                    </div>
                  </div>
                </div>

                {/* Summary Pill */}
                <div className="rounded-md border border-border bg-background px-3.5 py-2.5 text-xs flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Target</span>
                  <span className="font-mono truncate">
                    {form.name} ({form.database})
                  </span>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="justify-between">
            {step === 1 ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </Button>
            )}

            <div className="flex items-center gap-2">
              {step === 1 && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setStep(2)}
                    disabled={testing}
                  >
                    Skip test
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => runTest(true)}
                    disabled={testing}
                  >
                    {testing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Radio className="h-3.5 w-3.5" />
                    )}
                    Test &amp; continue
                  </Button>
                </>
              )}

              {step === 2 && (
                <Button type="button" size="sm" onClick={handleNextFromStep2}>
                  Continue
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              )}

              {step === 3 && (
                <Button type="submit" size="sm" disabled={saving}>
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  {connection ? 'Save changes' : 'Save target'}
                </Button>
              )}
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
