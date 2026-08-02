'use client'

import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { formatCAD } from '@/lib/utils/currency'
import {
  approveTransaction,
  updateCategory,
  updateIncomeType,
  bulkApprove,
  markInternalTransfer,
  markTransferPair,
  deleteTransaction,
} from './actions'
import { findTransferPairSuggestions } from '@/lib/finance/transfer-matching'

type Transaction = {
  id: string
  transaction_date: string
  description: string
  amount: number
  subcategory_id: string | null
  category_source: string | null
  category_confidence: number | null
  is_reviewed: boolean
  is_internal_transfer: boolean
  triage_type: string | null
  upload_id: string | null
  income_type: string | null
}

const INCOME_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: 'salary', label: 'Salary / Pay' },
  { value: 'unusual_inflow', label: 'Unusual inflow' },
  { value: 'gift', label: 'Gift' },
  { value: 'reimbursement', label: 'Reimbursement / Refund' },
  { value: 'other', label: 'Other' },
]

type TriageType = 'expense' | 'income' | 'transfer' | 'cash_withdrawal' | 'refund' | 'fee' | 'unknown'

const TRIAGE_ORDER: TriageType[] = ['expense', 'transfer', 'income', 'refund', 'fee', 'cash_withdrawal', 'unknown']

const TRIAGE_LABELS: Record<TriageType, string> = {
  expense: 'Expense',
  income: 'Income',
  transfer: 'Transfer',
  cash_withdrawal: 'Cash withdrawal',
  refund: 'Refund',
  fee: 'Fee',
  unknown: 'Unknown',
}

function triageOf(t: Transaction): TriageType {
  return (t.triage_type ?? 'expense') as TriageType
}

function triageChip(triage: TriageType) {
  if (triage === 'expense') return null
  const styles: Record<string, string> = {
    transfer: 'border-blue-400 text-blue-600 bg-blue-50',
    income: 'border-green-500 text-green-700 bg-green-50',
    refund: 'border-purple-400 text-purple-600 bg-purple-50',
    fee: 'border-orange-400 text-orange-600 bg-orange-50',
    cash_withdrawal: 'border-amber-500 text-amber-700 bg-amber-50',
    unknown: 'border-muted-foreground/40 text-muted-foreground bg-muted',
  }
  return (
    <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-medium ${styles[triage] ?? ''}`}>
      {TRIAGE_LABELS[triage]}
    </span>
  )
}

type Subcategory = {
  id: string
  name: string
  bucket_id: number
  buckets: { name: string; sort_order: number } | { name: string; sort_order: number }[] | null
}

function getBucketName(s: Subcategory): string {
  if (!s.buckets) return ''
  return Array.isArray(s.buckets) ? (s.buckets[0]?.name ?? '') : s.buckets.name
}

function getBucketOrder(s: Subcategory): number {
  if (!s.buckets) return 99
  return Array.isArray(s.buckets) ? (s.buckets[0]?.sort_order ?? 99) : s.buckets.sort_order
}

function confidenceBadge(source: string | null, confidence: number | null) {
  if (source === 'failed')
    return (
      <Badge
        variant="outline"
        className="text-xs border-red-500 text-red-700 bg-red-50"
        title="Categorization failed, please pick manually"
      >
        failed
      </Badge>
    )
  if (source === 'rule') return <Badge variant="outline" className="text-xs border-blue-400 text-blue-600">rule</Badge>
  if (source === 'manual') return <Badge variant="outline" className="text-xs border-green-500 text-green-700">approved</Badge>
  if (confidence === null) return <span className="text-xs text-muted-foreground">—</span>
  const pct = Math.round(confidence * 100)
  if (confidence >= 0.9) return <Badge variant="outline" className="text-xs border-green-500 text-green-700">{pct}%</Badge>
  if (confidence >= 0.7) return <Badge variant="outline" className="text-xs border-yellow-500 text-yellow-700">{pct}%</Badge>
  return <Badge variant="outline" className="text-xs border-red-400 text-red-600">{pct}%</Badge>
}

function formatDate(d: string) {
  return new Date(d + 'T12:00:00').toLocaleDateString('en-CA', {
    month: 'short',
    day: 'numeric',
  })
}

export function ReviewTable({
  uploadIds,
  transactions: initial,
  subcategories,
}: {
  uploadIds: string[]
  transactions: Transaction[]
  subcategories: Subcategory[]
}) {
  const [transactions, setTransactions] = useState(initial)
  const [localCategories, setLocalCategories] = useState<Record<string, string>>(
    Object.fromEntries(initial.filter((t) => t.subcategory_id).map((t) => [t.id, t.subcategory_id!])),
  )
  const [bulkMessage, setBulkMessage] = useState<string | null>(null)
  const [visibleTriages, setVisibleTriages] = useState<Set<TriageType>>(new Set<TriageType>(['expense']))
  const [, startTransition] = useTransition()

  // Group subcategories by bucket for <optgroup>
  const byBucket = new Map<string, Subcategory[]>()
  for (const s of subcategories) {
    const bucket = getBucketName(s)
    if (!byBucket.has(bucket)) byBucket.set(bucket, [])
    byBucket.get(bucket)!.push(s)
  }
  const subcatNameById = new Map(subcategories.map((s) => [s.id, s.name]))
  const bucketOrder = [...byBucket.entries()].sort(
    ([, a], [, b]) => getBucketOrder(a[0]) - getBucketOrder(b[0]),
  )

  const handleCategoryChange = (txId: string, subcategoryId: string) => {
    setLocalCategories((prev) => ({ ...prev, [txId]: subcategoryId }))
    startTransition(async () => {
      await updateCategory(txId, subcategoryId)
    })
  }

  const handleApprove = (txId: string) => {
    const subcategoryId = localCategories[txId]
    if (!subcategoryId) return
    setTransactions((prev) =>
      prev.map((t) => (t.id === txId ? { ...t, is_reviewed: true, category_source: 'manual' } : t)),
    )
    startTransition(async () => {
      await approveTransaction(txId, subcategoryId)
    })
  }

  const handleToggleTransfer = (txId: string, current: boolean) => {
    setTransactions((prev) =>
      prev.map((t) =>
        t.id === txId
          ? { ...t, is_internal_transfer: !current, triage_type: !current ? 'transfer' : 'expense' }
          : t,
      ),
    )
    startTransition(async () => {
      await markInternalTransfer(txId, !current)
    })
  }

  const handleDelete = (txId: string) => {
    setTransactions((prev) => prev.filter((t) => t.id !== txId))
    startTransition(async () => {
      await deleteTransaction(txId)
    })
  }

  const handleIncomeTypeChange = (txId: string, incomeType: string) => {
    const nextValue = incomeType || null
    setTransactions((prev) =>
      prev.map((t) => (t.id === txId ? { ...t, income_type: nextValue } : t)),
    )
    startTransition(async () => {
      await updateIncomeType(txId, nextValue)
    })
  }

  const handleBulkApprove = () => {
    setBulkMessage(null)
    startTransition(async () => {
      const result = await bulkApprove(uploadIds)
      setBulkMessage(`Approved ${result.approved} transactions`)
    })
  }

  const handleConfirmPair = (idA: string, idB: string) => {
    setTransactions((prev) =>
      prev.map((t) =>
        t.id === idA || t.id === idB
          ? { ...t, is_internal_transfer: true, triage_type: 'transfer' }
          : t,
      ),
    )
    startTransition(async () => {
      await markTransferPair(idA, idB)
    })
  }

  const transferSuggestions =
    uploadIds.length > 1 ? findTransferPairSuggestions(transactions.filter((t) => !t.is_reviewed)) : []

  const pendingCount = transactions.filter(
    (t) =>
      !t.is_reviewed &&
      !t.is_internal_transfer &&
      t.subcategory_id &&
      (t.category_source === 'rule' || Number(t.category_confidence ?? 0) >= 0.9),
  ).length

  const totalSpent = transactions
    .filter((t) => t.amount > 0 && !t.is_internal_transfer)
    .reduce((sum, t) => sum + t.amount, 0)

  // Approved (reviewed) transactions stay in the DB but drop out of the review queue.
  const unreviewed = transactions.filter((t) => !t.is_reviewed)

  const triageCounts = new Map<TriageType, number>()
  for (const t of unreviewed) {
    const tt = triageOf(t)
    triageCounts.set(tt, (triageCounts.get(tt) ?? 0) + 1)
  }

  const visible = unreviewed
    .filter((t) => visibleTriages.has(triageOf(t)))
    .slice()
    .sort((a, b) => {
      const ca = a.category_confidence === null ? -1 : Number(a.category_confidence)
      const cb = b.category_confidence === null ? -1 : Number(b.category_confidence)
      return ca - cb
    })

  const toggleTriage = (tt: TriageType) => {
    setVisibleTriages((prev) => {
      const next = new Set(prev)
      if (next.has(tt)) next.delete(tt)
      else next.add(tt)
      return next
    })
  }

  if (transactions.length === 0) {
    return (
      <p className="text-sm text-muted-foreground py-8 text-center">
        No transactions found in this upload.
      </p>
    )
  }

  return (
    <div className="space-y-4">
      {/* Summary bar */}
      <div className="flex flex-wrap gap-6 text-sm rounded-md border bg-muted/20 px-4 py-3">
        <div><span className="text-muted-foreground">Total: </span><span className="font-medium">{transactions.length}</span></div>
        <div><span className="text-muted-foreground">Spent: </span><span className="font-medium">{formatCAD(totalSpent)}</span></div>
        <div><span className="text-muted-foreground">Reviewed: </span><span className="font-medium">{transactions.filter((t) => t.is_reviewed).length}</span></div>
        <div><span className="text-muted-foreground">Pending: </span><span className="font-medium">{transactions.filter((t) => !t.is_reviewed && (triageOf(t) === 'expense' || triageOf(t) === 'fee')).length}</span></div>
      </div>

      {/* Suggested transfers across this batch's statements */}
      {transferSuggestions.length > 0 && (
        <div className="rounded-md border border-blue-200 bg-blue-50/40 p-3 space-y-2">
          <p className="text-xs font-medium text-blue-700">
            Suggested transfers ({transferSuggestions.length}) — looks like money moved between your own accounts
          </p>
          {transferSuggestions.map(({ outgoing, incoming, dayDiff }) => (
            <div
              key={outgoing.id}
              className="flex items-center justify-between gap-3 text-xs bg-background rounded border px-2 py-1.5"
            >
              <span className="truncate flex-1">
                {formatDate(outgoing.transaction_date)} {outgoing.description} → {formatDate(incoming.transaction_date)} {incoming.description}
                {dayDiff > 0 ? ` (${Math.round(dayDiff)}d apart)` : ''}
              </span>
              <span className="tabular-nums font-medium shrink-0">{formatCAD(outgoing.amount)}</span>
              <Button
                size="sm"
                variant="outline"
                className="shrink-0"
                onClick={() => handleConfirmPair(outgoing.id, incoming.id)}
              >
                Confirm both as transfer
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Bulk approve */}
      <div className="flex items-center gap-3">
        <Button
          size="sm"
          variant="outline"
          onClick={handleBulkApprove}
          disabled={pendingCount === 0}
        >
          Approve all high-confidence ({pendingCount})
        </Button>
        {bulkMessage && <span className="text-sm text-green-600">{bulkMessage}</span>}
      </div>

      {/* Triage filters */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">Show:</span>
        {TRIAGE_ORDER.filter((tt) => (triageCounts.get(tt) ?? 0) > 0).map((tt) => {
          const active = visibleTriages.has(tt)
          return (
            <button
              key={tt}
              type="button"
              onClick={() => toggleTriage(tt)}
              className={`text-xs px-2 py-0.5 rounded-full border transition-colors ${
                active ? 'border-foreground bg-foreground text-background' : 'text-muted-foreground hover:bg-muted'
              }`}
            >
              {TRIAGE_LABELS[tt]} ({triageCounts.get(tt)})
            </button>
          )
        })}
      </div>

      {/* Table */}
      <div className="rounded-md border overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/40">
              <th className="px-3 py-2 text-left font-medium w-16">Date</th>
              <th className="px-3 py-2 text-left font-medium">Description</th>
              <th className="px-3 py-2 text-right font-medium w-24">Amount</th>
              <th className="px-3 py-2 text-left font-medium">Category</th>
              <th className="px-3 py-2 text-center font-medium w-16">Conf.</th>
              <th className="px-3 py-2 text-center font-medium w-20">Approve</th>
              <th className="px-3 py-2 text-center font-medium w-20">Transfer</th>
              <th className="px-3 py-2 text-center font-medium w-10">Del</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-sm text-muted-foreground">
                  All caught up!
                </td>
              </tr>
            ) : (
              visible.map((t, i) => {
              const isApproved = t.is_reviewed && t.category_source === 'manual'
              const tt = triageOf(t)
              // Expenses + fees/interest belong in a bucket, so they're categorizable.
              // Income, transfers, refunds, cash withdrawals are not.
              const isCategorizable = tt === 'expense' || tt === 'fee'
              return (
                <tr
                  key={t.id}
                  className={`${i < visible.length - 1 ? 'border-b' : ''} ${
                    t.is_internal_transfer ? 'opacity-40' : ''
                  } ${isApproved ? 'bg-green-50/30' : ''}`}
                >
                  <td className="px-3 py-2 tabular-nums text-muted-foreground whitespace-nowrap">
                    {formatDate(t.transaction_date)}
                  </td>
                  <td className="px-3 py-2 max-w-[240px]" title={t.description}>
                    <div className="flex items-center gap-1.5">
                      <span className="truncate">{t.description}</span>
                      {triageChip(triageOf(t))}
                    </div>
                  </td>
                  <td className={`px-3 py-2 text-right tabular-nums font-medium ${t.amount < 0 ? 'text-green-600' : ''}`}>
                    {t.amount < 0 ? '+' : ''}{formatCAD(Math.abs(t.amount))}
                  </td>
                  <td className="px-3 py-2">
                    {isCategorizable ? (
                      <select
                        value={localCategories[t.id] ?? ''}
                        onChange={(e) => handleCategoryChange(t.id, e.target.value)}
                        className="w-full rounded border bg-background px-1.5 py-0.5 text-xs"
                      >
                        <option value="">— uncategorized —</option>
                        {bucketOrder.map(([bucket, subcats]) => (
                          <optgroup key={bucket} label={bucket}>
                            {subcats.map((s) => (
                              <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    ) : tt === 'income' ? (
                      <select
                        value={t.income_type ?? ''}
                        onChange={(e) => handleIncomeTypeChange(t.id, e.target.value)}
                        className="w-full rounded border bg-background px-1.5 py-0.5 text-xs"
                      >
                        <option value="">— tag income —</option>
                        {INCOME_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        {t.subcategory_id ? (subcatNameById.get(t.subcategory_id) ?? '—') : 'No category needed'}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-center">
                    {confidenceBadge(t.category_source, t.category_confidence)}
                  </td>
                  <td className="px-3 py-2 text-center">
                    {!isCategorizable ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : isApproved ? (
                      <span className="text-xs text-green-600">✓</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleApprove(t.id)}
                        disabled={!localCategories[t.id]}
                        className="text-xs px-2 py-0.5 rounded border hover:bg-muted transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        Approve
                      </button>
                    )}
                  </td>
                  <td className="px-3 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => handleToggleTransfer(t.id, t.is_internal_transfer)}
                      className={`text-xs px-1.5 py-0.5 rounded border transition-colors ${
                        t.is_internal_transfer
                          ? 'border-blue-400 text-blue-600 bg-blue-50'
                          : 'hover:bg-muted text-muted-foreground'
                      }`}
                    >
                      {t.is_internal_transfer ? 'Transfer' : 'Mark'}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => handleDelete(t.id)}
                      className="text-muted-foreground hover:text-destructive transition-colors"
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              )
            })
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
