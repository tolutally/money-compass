'use client'

import { useRouter } from 'next/navigation'
import { recentMonths, formatMonthLabel } from '@/lib/utils/date'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export function MonthSelect({ currentMonth }: { currentMonth: string }) {
  const router = useRouter()
  const months = recentMonths(18)

  return (
    <Select value={currentMonth} onValueChange={(m) => router.push(`/tracker?month=${m}`)}>
      <SelectTrigger className="w-44">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {months.map((m) => (
          <SelectItem key={m} value={m}>
            {formatMonthLabel(m)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
