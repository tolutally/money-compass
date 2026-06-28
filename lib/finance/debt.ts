// Detection helpers for the dashboard's "Debt & Card Payments" rollup.
// These are reporting-only: they never change how a transaction is triaged or stored.

// Card / line-of-credit keywords. Tighter than the triage transfer regex
// (which also matches generic "CUSTOMER TRANSFER DR") so we don't pull in
// savings/e-transfer movements.
const CARD_KEYWORD = /\b(VISA|MASTERCARD|MC|AMEX|AMERICAN EXPRESS|CREDIT CARD|CC|LOC|LINE OF CREDIT)\b/i
const PAYMENT_KEYWORD = /\b(PMT|PAYMENT|PAY|PAIEMENT|MERCI)\b/i

/**
 * True when a transfer description looks like a credit-card or line-of-credit payment.
 * Apply only to transfer rows; combined with `amount > 0` this isolates the
 * chequing-side outflow and excludes the credit-card-side mirror.
 */
export function isCardPayment(description: string): boolean {
  const d = description.toUpperCase()
  if (d.includes('MB-CREDIT CARD/LOC PAY')) return true
  if (/PAYMENT[\s-]*THANK YOU/.test(d)) return true
  return CARD_KEYWORD.test(d) && PAYMENT_KEYWORD.test(d)
}

/**
 * True when a subcategory name represents debt service (loans, installments,
 * credit-card minimums, extra debt payoff).
 */
export function isDebtSubcategory(name: string): boolean {
  return /\b(loan|installment|debt|credit card)\b/i.test(name)
}
