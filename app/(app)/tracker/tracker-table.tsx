'use client'

import { useState, useTransition } from 'react'
import { Input } from '@/components/ui/input'
import { formatCAD } from '@/lib/utils/currency'
import { saveManualActual } from './actions'

type SubcategoryWithBucket = {
  id: string
  name: string
  planned_monthly: number
  bucket_id: number
  sort_order: number
  buckets: { name: string; sort_order: number } | null
}

type VarianceStatus = { label: string; className: string } | null

function getStatus(planned: number, actual: number): VarianceStatus {
  if (planned === 0 && actual === 0) return null
  if (planned === 0) return null
  const ratio = actual / planned
  if (ratio <= 0.95) return { label: '✓ Under', className: 'text-green-600' }
  if (ratio <= 1.05) return { label: '~ On target', className: 'text-yellow-600' }
  if (ratio <= 1.2) return { label: '⚠ Slightly over', className: 'text-orange-500' }
  return { label: '✗ Over', className: 'text-red-600' }
}

const BUCKET_ORDER = [1, 2, 3, 4]
const BUCKET_NAMES: Record<number, string> = {
  1: 'Fixed Costs',
  2: 'Investments',
  3: 'Savings Goals',
  4: 'Guilt-Free Spending',
}

export function TrackerTable({
  subcategories,
  initialActuals,
  month,
}: {
  subcategories: SubcategoryWithBucket[]
  initialActuals: Record<string, number>
  month: string
}) {
  const [actuals, setActuals] = useState<Record<string, number>>(initialActuals)
  const [, startTransition] = useTransition()

  const handleBlur = (subcategoryId: string, value: number) => {
    startTransition(async () => {
      await saveManualActual(subcategoryId, month, value)
    })
  }

  const byBucket = new Map<number, SubcategoryWithBucket[]>()
  for (const id of BUCKET_ORDER) byBucket.set(id, [])
  for (const sub of subcategories) {
    byBucket.get(sub.bucket_id)?.push(sub)
  }

  const totalPlanned = subcategories.reduce((sum, s) => sum + s.planned_monthly, 0)
  const totalActual = subcategories.reduce((sum, s) => sum + (actuals[s.id] ?? 0), 0)

  return (
    <div className="space-y-6">
      {BUCKET_ORDER.map((bucketId) => {
        const rows = byBucket.get(bucketId) ?? []
        if (rows.length === 0) return null
        const bucketPlanned = rows.reduce((sum, s) => sum + s.planned_monthly, 0)
        const bucketActual = rows.reduce((sum, s) => sum + (actuals[s.id] ?? 0), 0)
        const bucketVariance = bucketActual - bucketPlanned

        return (
          <section key={bucketId} className="space-y-1">
            <div className="flex items-baseline justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {BUCKET_NAMES[bucketId]}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatCAD(bucketActual)} actual / {formatCAD(bucketPlanned)} planned
              </p>
            </div>
            <div className="rounded-md border overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40">
                    <th className="px-4 py-2 text-left font-medium">Category</th>
                    <th className="px-4 py-2 text-right font-medium">Planned</th>
                    <th className="px-4 py-2 text-right font-medium">Actual</th>
                    <th className="px-4 py-2 text-right font-medium">Variance</th>
                    <th className="px-4 py-2 text-right font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => {
                    const actual = actuals[row.id] ?? 0
                    const variance = actual - row.planned_monthly
                    const status = getStatus(row.planned_monthly, actual)
                    return (
                      <tr key={row.id} className={i < rows.length - 1 ? 'border-b' : ''}>
                        <td className="px-4 py-2">{row.name}</td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          {formatCAD(row.planned_monthly)}
                        </td>
                        <td className="px-4 py-2 text-right">
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            value={actual}
                            onChange={(e) =>
                              setActuals((prev) => ({
                                ...prev,
                                [row.id]: parseFloat(e.target.value) || 0,
                              }))
                            }
                            onBlur={(e) =>
                              handleBlur(row.id, parseFloat(e.target.value) || 0)
                            }
                            className="h-7 w-28 text-right ml-auto"
                          />
                        </td>
                        <td
                          className={`px-4 py-2 text-right tabular-nums ${
                            variance > 0
                              ? 'text-red-600'
                              : variance < 0
                                ? 'text-green-600'
                                : 'text-muted-foreground'
                          }`}
                        >
                          {variance !== 0 ? (variance > 0 ? '+' : '') + formatCAD(variance) : '—'}
                        </td>
                        <td
                          className={`px-4 py-2 text-right text-xs ${status?.className ?? 'text-muted-foreground'}`}
                        >
                          {status?.label ?? '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t bg-muted/40 font-medium">
                    <td className="px-4 py-2">Total</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {formatCAD(bucketPlanned)}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {formatCAD(bucketActual)}
                    </td>
                    <td
                      className={`px-4 py-2 text-right tabular-nums ${
                        bucketVariance > 0 ? 'text-red-600' : bucketVariance < 0 ? 'text-green-600' : 'text-muted-foreground'
                      }`}
                    >
                      {bucketVariance !== 0
                        ? (bucketVariance > 0 ? '+' : '') + formatCAD(bucketVariance)
                        : '—'}
                    </td>
                    <td className="px-4 py-2" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        )
      })}

      {/* Grand total */}
      <div className="rounded-md border bg-muted/20 p-4 flex items-center justify-between text-sm">
        <span className="font-medium">Grand Total</span>
        <div className="text-right">
          <p className="tabular-nums">
            {formatCAD(totalActual)} actual / {formatCAD(totalPlanned)} planned
          </p>
          {totalPlanned > 0 && (
            <p
              className={`text-xs mt-0.5 ${totalActual > totalPlanned ? 'text-red-600' : 'text-green-600'}`}
            >
              {totalActual > totalPlanned ? '+' : ''}
              {formatCAD(totalActual - totalPlanned)} vs plan
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
