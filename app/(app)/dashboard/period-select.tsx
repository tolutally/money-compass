'use client'

import { useRouter, useSearchParams } from 'next/navigation'

export type PeriodOption = { value: string; label: string }

export function PeriodSelect({
  options,
  current,
}: {
  options: PeriodOption[]
  current: string
}) {
  const router = useRouter()
  const searchParams = useSearchParams()

  function onChange(value: string) {
    const params = new URLSearchParams(searchParams.toString())
    if (value === 'latest') params.delete('period')
    else params.set('period', value)
    const qs = params.toString()
    router.push(qs ? `/dashboard?${qs}` : '/dashboard')
  }

  return (
    <select
      value={current}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-md border bg-background px-3 py-1.5 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"
      aria-label="Dashboard period"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}
