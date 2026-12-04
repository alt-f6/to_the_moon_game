const usdFmt = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const fmtUsd = (v: number) => usdFmt.format(v)
export const fmtSignedUsd = (v: number) => (v > 0 ? '+' : '') + usdFmt.format(v)
export const fmtBtc = (v: number) => `${v.toFixed(6)} BTC`
export const fmtPct = (v: number) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(2)}%`
export const fmtPrice = (v: number) => v.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function fmtDate(unix: number, withTime = true): string {
  const d = new Date(unix * 1000)
  const date = d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
  if (!withTime) return date
  const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })
  return `${date}, ${time}`
}

export const pnlClass = (v: number) => (v > 0 ? 'up' : v < 0 ? 'down' : '')

/** Parses a user-typed number, accepting both "1 234,5" and "1234.5". Empty → undefined. */
export function parseNum(s: string): number | undefined {
  const t = s.replace(/\s/g, '').replace(',', '.')
  if (t === '') return undefined
  const n = Number(t)
  return Number.isFinite(n) ? n : NaN
}
