import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { currentMonth, monthStart, monthEnd, formatMonthLabel } from '@/lib/utils/date'
import { MonthSelect } from './month-select'
import { TrackerTable } from './tracker-table'

type SubcategoryWithBucket = {
  id: string
  name: string
  planned_monthly: number
  bucket_id: number
  sort_order: number
  buckets: { name: string; sort_order: number } | null
}

export default async function TrackerPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>
}) {
  const { month: rawMonth } = await searchParams
  const month = rawMonth ?? currentMonth()

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [{ data: subcategories }, { data: transactions }] = await Promise.all([
    supabase
      .from('subcategories')
      .select('id, name, planned_monthly, bucket_id, sort_order, buckets(name, sort_order)')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .order('sort_order'),
    supabase
      .from('transactions')
      .select('subcategory_id, amount')
      .eq('user_id', user.id)
      .gte('transaction_date', monthStart(month))
      .lte('transaction_date', monthEnd(month))
      .eq('is_internal_transfer', false),
  ])

  // Aggregate actuals by subcategory
  const actuals: Record<string, number> = {}
  for (const t of transactions ?? []) {
    if (!t.subcategory_id) continue
    actuals[t.subcategory_id] = (actuals[t.subcategory_id] ?? 0) + Number(t.amount)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Tracker</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Planned vs actual — {formatMonthLabel(month)}
          </p>
        </div>
        <MonthSelect currentMonth={month} />
      </div>

      <TrackerTable
        key={month}
        subcategories={(subcategories ?? []) as unknown as SubcategoryWithBucket[]}
        initialActuals={actuals}
        month={month}
      />
    </div>
  )
}
