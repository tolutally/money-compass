export function currentMonth(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

export function monthStart(month: string): string {
  return `${month}-01`
}

export function monthEnd(month: string): string {
  const [year, mo] = month.split('-').map(Number)
  const lastDay = new Date(year, mo, 0).getDate()
  return `${month}-${String(lastDay).padStart(2, '0')}`
}

export function formatMonthLabel(month: string): string {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString('en-CA', {
    year: 'numeric',
    month: 'long',
  })
}

export function formatMonthShort(month: string): string {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString('en-CA', {
    month: 'short',
    year: '2-digit',
  })
}

/** Most recent n months, newest first */
export function recentMonths(n = 12): string[] {
  const months: string[] = []
  const now = new Date()
  for (let i = 0; i < n; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }
  return months
}
