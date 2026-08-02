// Suggests likely "moved money to self" pairs so uploading several statements
// together can surface cross-account transfers instead of leaving them for
// manual, per-transaction marking.

export type TransferCandidate = {
  id: string
  transaction_date: string
  description: string
  amount: number
  upload_id: string | null
  is_internal_transfer: boolean
  is_reviewed: boolean
}

export type TransferPairSuggestion<T> = {
  outgoing: T
  incoming: T
  dayDiff: number
}

const MAX_DAY_DIFF = 4
const AMOUNT_TOLERANCE = 0.01
const MS_PER_DAY = 24 * 60 * 60 * 1000

function daysBetween(a: string, b: string): number {
  return Math.abs(new Date(a).getTime() - new Date(b).getTime()) / MS_PER_DAY
}

/**
 * Greedily pairs an outflow on one upload with the closest same-amount inflow
 * on a different upload within a few days. Each transaction is used at most once.
 */
export function findTransferPairSuggestions<T extends TransferCandidate>(
  transactions: T[],
): Array<TransferPairSuggestion<T>> {
  const candidates = transactions.filter((t) => !t.is_internal_transfer && !t.is_reviewed)
  const outgoing = candidates.filter((t) => t.amount > 0)
  const incoming = candidates.filter((t) => t.amount < 0)
  const usedIncoming = new Set<string>()
  const pairs: Array<TransferPairSuggestion<T>> = []

  for (const out of outgoing) {
    let best: T | null = null
    let bestDiff = Infinity
    for (const inc of incoming) {
      if (usedIncoming.has(inc.id)) continue
      if (out.upload_id === null || inc.upload_id === null || out.upload_id === inc.upload_id) continue
      if (Math.abs(Math.abs(inc.amount) - out.amount) > AMOUNT_TOLERANCE) continue
      const diff = daysBetween(out.transaction_date, inc.transaction_date)
      if (diff > MAX_DAY_DIFF) continue
      if (diff < bestDiff) {
        bestDiff = diff
        best = inc
      }
    }
    if (best) {
      usedIncoming.add(best.id)
      pairs.push({ outgoing: out, incoming: best, dayDiff: bestDiff })
    }
  }

  return pairs
}
