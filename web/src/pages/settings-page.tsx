import { useEffect, useState } from 'react'
import { Check, Cloud, Loader2, Radio, Server, ShieldAlert, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api'
import type { RuntimeInfo, S3Config } from '@/types'

interface SettingsPageProps {
  s3: S3Config | null
  info: RuntimeInfo | null
  onSaved: () => void
}

type SettingsTab = 'storage' | 'security' | 'runtime'

const DEFAULT_S3: S3Config = {
  enabled: false,
  endpoint: '',
  region: 'us-east-1',
  bucket: '',
  access_key: '',
  secret_key: '',
  prefix: '',
  use_ssl: true,
  path_style: false,
}

const PRESET_CHIPS: { id: string; label: string; config?: Partial<S3Config> }[] = [
  { id: 'custom', label: 'Custom S3' },
  {
    id: 'aws',
    label: 'AWS S3',
    config: { endpoint: 's3.ap-southeast-1.amazonaws.com', region: 'ap-southeast-1', use_ssl: true, path_style: false },
  },
  {
    id: 'r2',
    label: 'Cloudflare R2',
    config: { endpoint: '<account-id>.r2.cloudflarestorage.com', region: 'auto', use_ssl: true, path_style: false },
  },
  {
    id: 'minio',
    label: 'MinIO',
    config: { endpoint: 'minio:9000', region: 'us-east-1', use_ssl: false, path_style: true },
  },
  {
    id: 'wasabi',
    label: 'Wasabi',
    config: { endpoint: 's3.wasabisys.com', region: 'us-east-1', use_ssl: true, path_style: false },
  },
]

export function SettingsPage({ s3, info, onSaved }: SettingsPageProps) {
  const [tab, setTab] = useState<SettingsTab>('storage')
  const [form, setForm] = useState<S3Config>(s3 ?? DEFAULT_S3)
  const [preset, setPreset] = useState('custom')
  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (s3) setForm({ ...DEFAULT_S3, ...s3 })
  }, [s3])

  const update = <K extends keyof S3Config>(key: K, value: S3Config[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  function applyPreset(next: string) {
    setPreset(next)
    const found = PRESET_CHIPS.find((c) => c.id === next)
    if (found?.config) {
      setForm((prev) => ({ ...prev, ...found.config }))
    }
  }

  async function handleTest() {
    setTesting(true)
    try {
      await api.testS3(form)
      toast.success('S3 connection verified')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'S3 connection failed')
    } finally {
      setTesting(false)
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      await api.saveS3(form)
      toast.success('S3 settings saved')
      onSaved()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save S3 settings')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-1">
        {(
          [
            { id: 'storage', label: 'Storage', icon: Cloud },
            { id: 'security', label: 'Security', icon: ShieldCheck },
            { id: 'runtime', label: 'Runtime', icon: Server },
          ] as const
        ).map((item) => {
          const Icon = item.icon
          const active = tab === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          )
        })}
      </div>

      {tab === 'storage' && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2">
                  <Cloud className="h-4 w-4 text-muted-foreground" />
                  S3 &amp; object storage
                </CardTitle>
                <CardDescription>
                  Compatible with AWS S3, Cloudflare R2, MinIO, Wasabi, and other S3 APIs.
                </CardDescription>
              </div>
              <Switch
                checked={form.enabled}
                onCheckedChange={(checked) => update('enabled', checked)}
              />
            </div>
          </CardHeader>
          <form onSubmit={handleSave}>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label>Provider preset</Label>
                <div className="flex flex-wrap gap-2">
                  {PRESET_CHIPS.map((chip) => {
                    const active = preset === chip.id
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => applyPreset(chip.id)}
                        className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-foreground bg-foreground text-background'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/50'
                        }`}
                      >
                        {chip.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1.5">
                  <Label htmlFor="s3-endpoint">Endpoint host</Label>
                  <Input
                    id="s3-endpoint"
                    className="font-mono"
                    placeholder="s3.ap-southeast-1.amazonaws.com"
                    value={form.endpoint}
                    onChange={(e) => update('endpoint', e.target.value)}
                    required={form.enabled}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s3-region">Region</Label>
                  <Input
                    id="s3-region"
                    className="font-mono"
                    placeholder="us-east-1"
                    value={form.region}
                    onChange={(e) => update('region', e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="s3-bucket">Bucket</Label>
                  <Input
                    id="s3-bucket"
                    className="font-mono"
                    placeholder="mysql-backups"
                    value={form.bucket}
                    onChange={(e) => update('bucket', e.target.value)}
                    required={form.enabled}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s3-prefix">Prefix (optional)</Label>
                  <Input
                    id="s3-prefix"
                    className="font-mono"
                    placeholder="production/"
                    value={form.prefix}
                    onChange={(e) => update('prefix', e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="s3-access">Access key ID</Label>
                  <Input
                    id="s3-access"
                    className="font-mono"
                    placeholder="AKIA..."
                    value={form.access_key}
                    onChange={(e) => update('access_key', e.target.value)}
                    required={form.enabled}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="s3-secret">Secret access key</Label>
                  <Input
                    id="s3-secret"
                    type="password"
                    className="font-mono"
                    placeholder="Leave unchanged to keep current secret"
                    value={form.secret_key}
                    onChange={(e) => update('secret_key', e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="flex items-center justify-between rounded-md border border-border px-3 py-2.5">
                  <span className="text-xs">Use TLS / HTTPS</span>
                  <Switch
                    checked={form.use_ssl}
                    onCheckedChange={(checked) => update('use_ssl', checked)}
                  />
                </div>
                <div className="flex items-center justify-between rounded-md border border-border px-3 py-2.5">
                  <span className="text-xs">Force path style</span>
                  <Switch
                    checked={form.path_style}
                    onCheckedChange={(checked) => update('path_style', checked)}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-border pt-4">
                <Button type="button" variant="outline" size="sm" onClick={handleTest} disabled={testing}>
                  {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radio className="h-3.5 w-3.5" />}
                  Test connection
                </Button>
                <Button type="submit" size="sm" disabled={saving}>
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  Save settings
                </Button>
              </div>
            </CardContent>
          </form>
        </Card>
      )}

      {tab === 'security' && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-muted-foreground" />
              Authentication &amp; secrets
            </CardTitle>
            <CardDescription>
              Basic auth protection and local credential storage guarantees.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="flex items-center justify-between rounded-md border border-border px-4 py-3">
              <div>
                <p className="font-medium">HTTP Basic Auth</p>
                <p className="text-[11px] text-muted-foreground">
                  Configured via <code className="font-mono">AUTH_USER</code> and <code className="font-mono">AUTH_PASS</code> environment variables.
                </p>
              </div>
              <Badge variant={info?.default_auth_warning ? 'warning' : 'success'}>
                {info?.default_auth_warning ? 'Default credentials' : 'Custom credentials'}
              </Badge>
            </div>

            {info?.default_auth_warning && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300 font-medium">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Action recommended before production use
                </div>
                <p className="text-[11px] text-amber-700/90 dark:text-amber-300/90 leading-relaxed">
                  Start the server with custom <code className="font-mono">AUTH_USER</code> and <code className="font-mono">AUTH_PASS</code> values.
                </p>
              </div>
            )}

            <div className="rounded-md border border-border bg-muted/20 p-4 space-y-1.5">
              <p className="font-medium">Secret handling</p>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Database passwords, SSH keys, and S3 secret keys in <code className="font-mono">connections.json</code> and <code className="font-mono">s3_config.json</code> are written with <code className="font-mono">0600</code> file permissions and masked in API responses.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {tab === 'runtime' && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Server className="h-4 w-4 text-muted-foreground" />
              Runtime environment
            </CardTitle>
            <CardDescription>Server diagnostics and active XtraBackup runner mode.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="divide-y divide-border rounded-md border border-border font-mono">
              <div className="flex justify-between gap-4 px-4 py-3">
                <span className="text-muted-foreground">Version</span>
                <span>v{info?.version ?? '2.0.0'}</span>
              </div>
              <div className="flex justify-between gap-4 px-4 py-3">
                <span className="text-muted-foreground">Listen port</span>
                <span>{info?.port ?? '8080'}</span>
              </div>
              <div className="flex justify-between gap-4 px-4 py-3">
                <span className="text-muted-foreground">Execution mode</span>
                <Badge variant="outline">{info?.docker_runner ? 'Docker runner' : 'Host binary'}</Badge>
              </div>
              {info?.docker_image && (
                <div className="flex justify-between gap-4 px-4 py-3">
                  <span className="text-muted-foreground">Docker image</span>
                  <span className="truncate">{info.docker_image}</span>
                </div>
              )}
              {info?.storage_dir && (
                <div className="flex justify-between gap-4 px-4 py-3">
                  <span className="text-muted-foreground">Storage directory</span>
                  <span className="truncate">{info.storage_dir}</span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
