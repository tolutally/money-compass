'use client'

import { useState, useTransition } from 'react'
import { Input } from '@/components/ui/input'
import { formatCAD } from '@/lib/utils/currency'
import { updatePlanned, updateAllocation } from './actions'

type SubcategoryRow = {
  id: string
  name: string
  planned_monthly: number
  sort_order: number
  bucket_id: number
}

type BudgetSettings = {
  net_monthly_income: number
  fixed_costs_pct: number
  investments_pct: number
  savings_pct: number
  guilt_free_pct: number
}

type PctField = 'fixed_costs_pct' | 'investments_pct' | 'savings_pct' | 'guilt_free_pct'

const BUCKETS: { id: number; name: string; pctField: PctField }[] = [
  { id: 1, name: 'Fixed Costs', pctField: 'fixed_costs_pct' },
  { id: 2, name: 'Investments', pctField: 'investments_pct' },
  { id: 3, name: 'Savings Goals', pctField: 'savings_pct' },
  { id: 4, name: 'Guilt-Free Spending', pctField: 'guilt_free_pct' },
]

export function SpendingPlanClient({
  settings,
  subcategories,
}: {
  settings: BudgetSettings
  subcategories: SubcategoryRow[]
}) {
  const netIncome = settings.net_monthly_income

  // Allocation % as display values (0–100)
  const [pcts, setPcts] = useState<Record<PctField, number>>({
    fixed_costs_pct: settings.fixed_costs_pct * 100,
    investments_pct: settings.investments_pct * 100,
    savings_pct: settings.savings_pct * 100,
    guilt_free_pct: settings.guilt_free_pct * 100,
  })

  // Planned amounts per subcategory
  const [planned, setPlanned] = useState<Record<string, number>>(
    Object.fromEntries(subcategories.map((s) => [s.id, s.planned_monthly])),
  )

  const [, startTransition] = useTransition()

  const handlePctBlur = (field: PctField, displayVal: number) => {
    startTransition(async () => {
      await updateAllocation(field, displayVal / 100)
    })
  }

  const handlePlannedBlur = (id: string, value: number) => {
    startTransition(async () => {
      await updatePlanned(id, value)
    })
  }

  const totalPct = (Object.values(pcts) as number[]).reduce((a, b) => a + b, 0)
  const isBalanced = Math.abs(totalPct - 100) < 0.5

  return (
    <div className="space-y-8">
      {/* Allocation summary */}
      <section className="space-y-2">
        <h2 className="text-base font-medium">Bucket Allocations</h2>
        <div className="rounded-md border overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40">
                <th className="px-4 py-2 text-left font-medium">Bucket</th>
                <th className="px-4 py-2 text-center font-medium">Target %</th>
                <th className="px-4 py-2 text-right font-medium">Target $</th>
                <th className="px-4 py-2 text-right font-medium">Planned $</th>
                <th className="px-4 py-2 text-right font-medium">Diff</th>
              </tr>
            </thead>
            <tbody>
              {BUCKETS.map((bucket, i) => {
                const pct = pcts[bucket.pctField]
                const targetAmt = (pct / 100) * netIncome
                const rows = subcategories.filter((s) => s.bucket_id === bucket.id)
                const plannedTotal = rows.reduce((sum, s) => sum + (planned[s.id] ?? 0), 0)
                const diff = plannedTotal - targetAmt
                return (
                  <tr key={bucket.id} className={i < BUCKETS.length - 1 ? 'border-b' : ''}>
                    <td className="px-4 py-2 font-medium">{bucket.name}</td>
                    <td className="px-4 py-2">
                      <div className="flex items-center justify-center gap-1">
                        <Input
                          type="number"
                          step="0.5"
                          min="0"
                          max="100"
                          value={pct}
                          onChange={(e) =>
                            setPcts((prev) => ({
                              ...prev,
                              [bucket.pctField]: parseFloat(e.target.value) || 0,
                            }))
                          }
                          onBlur={(e) =>
                            handlePctBlur(bucket.pctField, parseFloat(e.target.value) || 0)
                          }
                          className="h-7 w-20 text-center"
                        />
                        <span className="text-muted-foreground">%</span>
                      </div>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatCAD(targetAmt)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatCAD(plannedTotal)}</td>
                    <td
                      className={`px-4 py-2 text-right tabular-nums ${
                        Math.abs(diff) < 1
                          ? 'text-muted-foreground'
                          : diff > 0
                            ? 'text-red-600'
                            : 'text-green-600'
                      }`}
                    >
                      {diff > 0 ? '+' : ''}
                      {formatCAD(diff)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr className="border-t bg-muted/40 font-medium">
                <td className="px-4 py-2">Total</td>
                <td
                  className={`px-4 py-2 text-center ${isBalanced ? 'text-green-600' : 'text-red-600'}`}
                >
                  {totalPct.toFixed(1)}%
                </td>
                <td className="px-4 py-2 text-right tabular-nums">{formatCAD(netIncome)}</td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {formatCAD(subcategories.reduce((sum, s) => sum + (planned[s.id] ?? 0), 0))}
                </td>
                <td className="px-4 py-2" />
              </tr>
            </tfoot>
          </table>
        </div>
        {!isBalanced && (
          <p className="text-sm text-red-600">
            ⚠ Allocations add up to {totalPct.toFixed(1)}% — adjust to reach 100%
          </p>
        )}
      </section>

      {/* Per-bucket subcategory tables */}
      {BUCKETS.map((bucket) => {
        const rows = subcategories.filter((s) => s.bucket_id === bucket.id)
        const pct = pcts[bucket.pctField]
        const targetAmt = (pct / 100) * netIncome
        const plannedTotal = rows.reduce((sum, s) => sum + (planned[s.id] ?? 0), 0)

        return (
          <section key={bucket.id} className="space-y-1">
            <div className="flex items-baseline justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {bucket.name}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatCAD(plannedTotal)} / {formatCAD(targetAmt)} target
              </p>
            </div>
            <div className="rounded-md border overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40">
                    <th className="px-4 py-2 text-left font-medium">Category</th>
                    <th className="px-4 py-2 text-right font-medium">Planned / mo</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => (
                    <tr key={row.id} className={i < rows.length - 1 ? 'border-b' : ''}>
                      <td className="px-4 py-2">{row.name}</td>
                      <td className="px-4 py-2 text-right">
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          value={planned[row.id] ?? 0}
                          onChange={(e) =>
                            setPlanned((prev) => ({
                              ...prev,
                              [row.id]: parseFloat(e.target.value) || 0,
                            }))
                          }
                          onBlur={(e) =>
                            handlePlannedBlur(row.id, parseFloat(e.target.value) || 0)
                          }
                          className="h-7 w-28 text-right ml-auto"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t bg-muted/40 font-medium">
                    <td className="px-4 py-2">Total</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {formatCAD(plannedTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        )
      })}
    </div>
  )
}
