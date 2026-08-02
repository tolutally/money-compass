import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import {
  currentMonth,
  recentMonths,
  monthStart,
  monthEnd,
  formatMonthLabel,
  formatMonthShort,
} from '@/lib/utils/date'
import { formatCAD } from '@/lib/utils/currency'
import { isCardPayment } from '@/lib/finance/debt'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { SpendingBarChart, type MonthlyBucketRow } from '@/components/charts/spending-bar-chart'
import { SaveRateChart, type SaveRateRow } from '@/components/charts/save-rate-chart'
import { PeriodSelect, type PeriodOption } from './period-select'

const BUCKET_NAMES: Record<number, keyof MonthlyBucketRow> = {
  1: 'Fixed Costs',
  2: 'Investments',
  3: 'Savings Goals',
  4: 'Guilt-Free Spending',
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>
}) {
  const { period: periodParam } = await searchParams
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const months = recentMonths(12).reverse() // oldest → newest
  const rangeStart = monthStart(months[0])
  const rangeEnd = monthEnd(months[months.length - 1])
  const thisMonth = currentMonth()

  const [{ data: settings }, { data: transactions }, { data: transfers }, { data: subcategories }, { data: incomeTxns }] =
    await Promise.all([
      supabase
        .from('budget_settings')
        .select('net_monthly_income, investments_pct, savings_pct, fixed_costs_pct, guilt_free_pct')
        .eq('user_id', user.id)
        .single(),
      supabase
        .from('transactions')
        .select('transaction_date, amount, subcategory_id, is_internal_transfer')
        .eq('user_id', user.id)
        .gte('transaction_date', rangeStart)
        .lte('transaction_date', rangeEnd)
        .eq('is_internal_transfer', false)
        .gt('amount', 0),
      // Transfers are excluded from the spend query above. Card payments live here:
      // the chequing-side outflow has amount > 0; the credit-card-side mirror is < 0.
      supabase
        .from('transactions')
        .select('transaction_date, description, amount')
        .eq('user_id', user.id)
        .gte('transaction_date', rangeStart)
        .lte('transaction_date', rangeEnd)
        .eq('triage_type', 'transfer')
        .gt('amount', 0),
      supabase
        .from('subcategories')
        .select('id, name, bucket_id, is_debt_payment')
        .eq('user_id', user.id)
        .eq('is_active', true),
      supabase
        .from('transactions')
        .select('transaction_date, amount, income_type')
        .eq('user_id', user.id)
        .gte('transaction_date', rangeStart)
        .lte('transaction_date', rangeEnd)
        .eq('triage_type', 'income'),
    ])

  // Build subcategory → bucket / name maps
  const subcatToBucket = new Map<string, number>()
  const debtSubcatIds = new Set<string>()
  for (const s of subcategories ?? []) {
    subcatToBucket.set(s.id, s.bucket_id)
    if (s.is_debt_payment) debtSubcatIds.add(s.id)
  }

  // Aggregate: month → bucket_id → total (debt-service subcategories excluded — they're
  // tracked separately below so they aren't double-counted as regular Fixed Costs spend)
  const byMonth = new Map<string, Map<number, number>>()
  for (const m of months) {
    byMonth.set(m, new Map([[1, 0], [2, 0], [3, 0], [4, 0]]))
  }
  for (const t of transactions ?? []) {
    const m = t.transaction_date.slice(0, 7) // YYYY-MM
    if (!byMonth.has(m)) continue
    if (t.subcategory_id && debtSubcatIds.has(t.subcategory_id)) continue
    const bucketId = t.subcategory_id ? (subcatToBucket.get(t.subcategory_id) ?? 0) : 0
    if (bucketId < 1 || bucketId > 4) continue
    byMonth.get(m)!.set(bucketId, (byMonth.get(m)!.get(bucketId) ?? 0) + Number(t.amount))
  }

  // Debt & card payments (reporting lens — not added to category spend)
  const cardByMonth = new Map<string, number>(months.map((m) => [m, 0]))
  const debtByMonth = new Map<string, number>(months.map((m) => [m, 0]))
  for (const t of transfers ?? []) {
    const m = t.transaction_date.slice(0, 7)
    if (!cardByMonth.has(m)) continue
    if (!isCardPayment(t.description ?? '')) continue
    cardByMonth.set(m, (cardByMonth.get(m) ?? 0) + Number(t.amount))
  }
  for (const t of transactions ?? []) {
    const m = t.transaction_date.slice(0, 7)
    if (!debtByMonth.has(m)) continue
    if (!t.subcategory_id || !debtSubcatIds.has(t.subcategory_id)) continue
    debtByMonth.set(m, (debtByMonth.get(m) ?? 0) + Number(t.amount))
  }

  // Income (reporting lens — "unusual inflow" tagged rows are kept out of the real total)
  const incomeByMonth = new Map<string, number>(months.map((m) => [m, 0]))
  const unusualIncomeByMonth = new Map<string, number>(months.map((m) => [m, 0]))
  for (const t of incomeTxns ?? []) {
    const m = t.transaction_date.slice(0, 7)
    if (!incomeByMonth.has(m)) continue
    const amt = Math.abs(Number(t.amount))
    if (t.income_type === 'unusual_inflow') {
      unusualIncomeByMonth.set(m, (unusualIncomeByMonth.get(m) ?? 0) + amt)
    } else {
      incomeByMonth.set(m, (incomeByMonth.get(m) ?? 0) + amt)
    }
  }

  // Headline month: the most recent month that actually has data (fallback to current).
  // Avoids an all-zero dashboard when the latest statement isn't the current calendar month.
  const monthHasData = (m: string) => {
    const bm = byMonth.get(m)
    const spend = bm ? (bm.get(1) ?? 0) + (bm.get(2) ?? 0) + (bm.get(3) ?? 0) + (bm.get(4) ?? 0) : 0
    return spend > 0 || (cardByMonth.get(m) ?? 0) > 0 || (debtByMonth.get(m) ?? 0) > 0
  }
  const activeMonth = [...months].reverse().find(monthHasData) ?? thisMonth

  // Period selection (URL ?period=latest | YYYY-MM | year-YYYY)
  const yearsWithData = Array.from(
    new Set(months.filter(monthHasData).map((m) => m.slice(0, 4))),
  ).sort((a, b) => b.localeCompare(a)) // newest year first

  let selectedMonths: string[]
  let periodLabel: string
  let periodValue: string
  if (periodParam?.startsWith('year-') && months.some((m) => m.startsWith(periodParam.slice(5)))) {
    const y = periodParam.slice(5)
    selectedMonths = months.filter((m) => m.startsWith(y))
    periodLabel = `${y} — Full year`
    periodValue = periodParam
  } else if (periodParam && months.includes(periodParam)) {
    selectedMonths = [periodParam]
    periodLabel = formatMonthLabel(periodParam)
    periodValue = periodParam
  } else {
    selectedMonths = [activeMonth]
    periodLabel = `Latest — ${formatMonthLabel(activeMonth)}`
    periodValue = 'latest'
  }
  const isAnnual = selectedMonths.length > 1
  const selectedSet = new Set(selectedMonths)
  const periodHint = isAnnual
    ? (selectedMonths[0]?.slice(0, 4) ?? '')
    : formatMonthShort(selectedMonths[0])

  const periodOptions: PeriodOption[] = [
    { value: 'latest', label: `Latest (${formatMonthLabel(activeMonth)})` },
    ...yearsWithData.map((y) => ({ value: `year-${y}`, label: `${y} — Full year` })),
    ...[...months].reverse().map((m) => ({ value: m, label: formatMonthLabel(m) })),
  ]

  // Aggregate KPIs across the selected period
  const income = settings?.net_monthly_income ?? 0
  const investPct = ((settings?.investments_pct ?? 0) + (settings?.savings_pct ?? 0)) * 100
  const periodIncome = income * selectedMonths.length
  const fixedTarget = (settings?.fixed_costs_pct ?? 0) * periodIncome
  const investTarget = ((settings?.investments_pct ?? 0) + (settings?.savings_pct ?? 0)) * periodIncome

  const agg = new Map<number, number>([[1, 0], [2, 0], [3, 0], [4, 0]])
  let cmCardPmts = 0
  let cmDebtPmts = 0
  let cmActualIncome = 0
  let cmUnusualIncome = 0
  for (const m of selectedMonths) {
    const bm = byMonth.get(m)
    if (bm) for (const b of [1, 2, 3, 4]) agg.set(b, (agg.get(b) ?? 0) + (bm.get(b) ?? 0))
    cmCardPmts += cardByMonth.get(m) ?? 0
    cmDebtPmts += debtByMonth.get(m) ?? 0
    cmActualIncome += incomeByMonth.get(m) ?? 0
    cmUnusualIncome += unusualIncomeByMonth.get(m) ?? 0
  }
  const cmFixed = agg.get(1) ?? 0
  const cmInvested = (agg.get(2) ?? 0) + (agg.get(3) ?? 0)
  const cmGuiltFree = agg.get(4) ?? 0
  const cmTotal = cmFixed + cmInvested + cmGuiltFree
  const cmSaveRate = periodIncome > 0 ? (cmInvested / periodIncome) * 100 : 0
  const cmTotalDebt = cmCardPmts + cmDebtPmts

  // Chart data
  const barData: MonthlyBucketRow[] = months.map((m) => {
    const bm = byMonth.get(m)!
    return {
      label: formatMonthShort(m),
      'Fixed Costs': bm.get(1) ?? 0,
      Investments: bm.get(2) ?? 0,
      'Savings Goals': bm.get(3) ?? 0,
      'Guilt-Free Spending': bm.get(4) ?? 0,
    }
  })

  const lineData: SaveRateRow[] = months.map((m) => {
    const bm = byMonth.get(m)!
    const invested = (bm.get(2) ?? 0) + (bm.get(3) ?? 0)
    const total = Array.from(bm.values()).reduce((a, b) => a + b, 0)
    const hasData = total > 0
    return {
      label: formatMonthShort(m),
      actual: hasData && income > 0 ? Math.round((invested / income) * 1000) / 10 : null,
      target: investPct,
    }
  })

  // Monthly rollup table rows
  const rollupRows = months
    .slice()
    .reverse() // newest first
    .map((m) => {
      const bm = byMonth.get(m)!
      const fixed = bm.get(1) ?? 0
      const invested = (bm.get(2) ?? 0) + (bm.get(3) ?? 0)
      const guiltFree = bm.get(4) ?? 0
      const total = fixed + invested + guiltFree
      return { month: m, label: formatMonthLabel(m), fixed, invested, guiltFree, total }
    })

  const hasData = cmTotal > 0

  // Debt & card payment rollup rows (newest first)
  const debtRows = months
    .slice()
    .reverse()
    .map((m) => {
      const card = cardByMonth.get(m) ?? 0
      const debt = debtByMonth.get(m) ?? 0
      return { month: m, label: formatMonthLabel(m), card, debt, total: card + debt }
    })
  const hasDebtData = debtRows.some((r) => r.total > 0)

  // Income rollup rows (newest first) — "unusual" inflows are shown but kept out of the total
  const incomeRows = months
    .slice()
    .reverse()
    .map((m) => {
      const actual = incomeByMonth.get(m) ?? 0
      const unusual = unusualIncomeByMonth.get(m) ?? 0
      return { month: m, label: formatMonthLabel(m), actual, unusual, total: actual + unusual }
    })
  const hasIncomeData = incomeRows.some((r) => r.total > 0)

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-sm text-muted-foreground">{periodLabel}</p>
        </div>
        <PeriodSelect options={periodOptions} current={periodValue} />
      </div>

      {/* KPI tiles */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <KpiCard
          title={isAnnual ? 'Total Spent (year)' : 'Total Spent'}
          value={formatCAD(cmTotal)}
          sub={periodIncome > 0 ? `${Math.round((cmTotal / periodIncome) * 100)}% of income` : undefined}
          highlight={cmTotal > periodIncome}
        />
        <KpiCard
          title="Fixed Costs"
          value={formatCAD(cmFixed)}
          sub={fixedTarget > 0 ? `target ${formatCAD(fixedTarget)}` : undefined}
          highlight={cmFixed > fixedTarget * 1.05}
        />
        <KpiCard
          title="Saved & Invested"
          value={formatCAD(cmInvested)}
          sub={investTarget > 0 ? `target ${formatCAD(investTarget)}` : undefined}
          good={cmInvested >= investTarget * 0.95}
        />
        <KpiCard
          title="Save Rate"
          value={`${cmSaveRate.toFixed(1)}%`}
          sub={`target ${investPct.toFixed(0)}%`}
          good={cmSaveRate >= investPct * 0.95}
          highlight={cmSaveRate < investPct * 0.7}
        />
      </div>

      {!hasData && (
        <div className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
          No transaction data for {periodLabel} yet.{' '}
          <a href="/upload" className="underline">Upload a statement</a> or{' '}
          <a href="/tracker" className="underline">enter actuals manually</a>.
        </div>
      )}

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Monthly Spending by Bucket</CardTitle>
          </CardHeader>
          <CardContent>
            <SpendingBarChart data={barData} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Save Rate</CardTitle>
          </CardHeader>
          <CardContent>
            <SaveRateChart data={lineData} target={investPct} />
          </CardContent>
        </Card>
      </div>

      {/* Monthly rollup table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">12-Month Rollup</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40">
                  <th className="px-4 py-2 text-left font-medium">Month</th>
                  <th className="px-4 py-2 text-right font-medium">Fixed Costs</th>
                  <th className="px-4 py-2 text-right font-medium">Saved & Inv.</th>
                  <th className="px-4 py-2 text-right font-medium">Guilt-Free</th>
                  <th className="px-4 py-2 text-right font-medium">Total</th>
                  <th className="px-4 py-2 text-right font-medium">Save Rate</th>
                </tr>
              </thead>
              <tbody>
                {rollupRows.map((row, i) => {
                  const saveRate = income > 0 ? (row.invested / income) * 100 : 0
                  const isCurrentMonth = selectedSet.has(row.month)
                  return (
                    <tr
                      key={row.month}
                      className={`${i < rollupRows.length - 1 ? 'border-b' : ''} ${isCurrentMonth ? 'font-medium bg-muted/20' : ''}`}
                    >
                      <td className="px-4 py-2">{row.label}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{formatCAD(row.fixed)}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-green-600">{formatCAD(row.invested)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{formatCAD(row.guiltFree)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{formatCAD(row.total)}</td>
                      <td className={`px-4 py-2 text-right tabular-nums ${saveRate >= investPct * 0.95 ? 'text-green-600' : row.total > 0 ? 'text-red-600' : 'text-muted-foreground'}`}>
                        {row.total > 0 ? `${saveRate.toFixed(1)}%` : '—'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Debt & card payments */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">Debt &amp; Card Payments</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <DebtStat label="Cash to cards / LOC" value={formatCAD(cmCardPmts)} hint={periodHint} />
            <DebtStat label="Installment & loan pmts" value={formatCAD(cmDebtPmts)} hint={periodHint} />
            <DebtStat label="Total debt service" value={formatCAD(cmTotalDebt)} hint={periodHint} emphasis />
          </div>
          <p className="text-xs text-muted-foreground">
            Card payments are excluded from category spending (the underlying purchases are
            already counted). This view tracks money going toward debt.
          </p>
          {hasDebtData ? (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40">
                    <th className="px-4 py-2 text-left font-medium">Month</th>
                    <th className="px-4 py-2 text-right font-medium">Cards / LOC</th>
                    <th className="px-4 py-2 text-right font-medium">Installments & Loans</th>
                    <th className="px-4 py-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {debtRows.map((row, i) => {
                    const isCurrentMonth = selectedSet.has(row.month)
                    return (
                      <tr
                        key={row.month}
                        className={`${i < debtRows.length - 1 ? 'border-b' : ''} ${isCurrentMonth ? 'font-medium bg-muted/20' : ''}`}
                      >
                        <td className="px-4 py-2">{row.label}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{formatCAD(row.card)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{formatCAD(row.debt)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{row.total > 0 ? formatCAD(row.total) : '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              No card or debt payments detected yet.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Income */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">Income</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <DebtStat label="Income" value={formatCAD(cmActualIncome)} hint={periodHint} emphasis />
            <DebtStat label="Unusual inflows (excluded)" value={formatCAD(cmUnusualIncome)} hint={periodHint} />
            <DebtStat label="Total inflow" value={formatCAD(cmActualIncome + cmUnusualIncome)} hint={periodHint} />
          </div>
          <p className="text-xs text-muted-foreground">
            Tag a deposit &quot;Unusual inflow&quot; on the review screen (e.g. moving existing
            holdings, not new earnings) to keep it out of the Income total above.
          </p>
          {hasIncomeData ? (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40">
                    <th className="px-4 py-2 text-left font-medium">Month</th>
                    <th className="px-4 py-2 text-right font-medium">Income</th>
                    <th className="px-4 py-2 text-right font-medium">Unusual (excluded)</th>
                    <th className="px-4 py-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {incomeRows.map((row, i) => {
                    const isCurrentMonth = selectedSet.has(row.month)
                    return (
                      <tr
                        key={row.month}
                        className={`${i < incomeRows.length - 1 ? 'border-b' : ''} ${isCurrentMonth ? 'font-medium bg-muted/20' : ''}`}
                      >
                        <td className="px-4 py-2">{row.label}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{formatCAD(row.actual)}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">{formatCAD(row.unusual)}</td>
                        <td className="px-4 py-2 text-right tabular-nums">{row.total > 0 ? formatCAD(row.total) : '—'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              No income transactions detected yet.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function DebtStat({
  label,
  value,
  hint,
  emphasis,
}: {
  label: string
  value: string
  hint?: string
  emphasis?: boolean
}) {
  return (
    <div className="rounded-md border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`mt-1 tabular-nums ${emphasis ? 'text-lg font-semibold' : 'text-base font-medium'}`}>
        {value}
      </p>
      {hint && <p className="text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  )
}

function KpiCard({
  title,
  value,
  sub,
  good,
  highlight,
}: {
  title: string
  value: string
  sub?: string
  good?: boolean
  highlight?: boolean
}) {
  return (
    <Card>
      <CardContent className="pt-4 pb-4">
        <p className="text-xs text-muted-foreground">{title}</p>
        <p className={`mt-1 text-xl font-semibold tabular-nums ${good ? 'text-green-600' : highlight ? 'text-red-600' : ''}`}>
          {value}
        </p>
        {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
      </CardContent>
    </Card>
  )
}
