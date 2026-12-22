import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1))} ${sizes[i]}`
}

export function formatRelativeTime(dateInput?: string): string {
  if (!dateInput) return 'Never'
  const date = new Date(dateInput)
  if (Number.isNaN(date.getTime())) return '-'
  const diffSec = Math.round((date.getTime() - Date.now()) / 1000)
  const abs = Math.abs(diffSec)
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
  if (abs < 60) return rtf.format(diffSec, 'second')
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour')
  return rtf.format(Math.round(diffSec / 86400), 'day')
}

export function formatDateTime(dateInput?: string): string {
  if (!dateInput) return '-'
  const date = new Date(dateInput)
  if (Number.isNaN(date.getTime())) return '-'
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function cronLabel(expr?: string): string {
  if (!expr) return 'Custom'
  switch (expr.trim()) {
    case '0 * * * *':
      return 'Hourly'
    case '0 */6 * * *':
      return 'Every 6h'
    case '0 */12 * * *':
      return 'Every 12h'
    case '0 2 * * *':
      return 'Daily 02:00'
    case '0 3 * * *':
      return 'Daily 03:00'
    case '0 6,12,18,0 * * *':
      return '4x daily'
    default:
      return expr
  }
}
