import type { ParsedTransaction } from './types'

export type TriageType = 'expense' | 'income' | 'transfer' | 'cash_withdrawal' | 'refund' | 'fee' | 'unknown'

export interface TriageDecision {
  index: number
  triage: TriageType
  source: 'rule' | 'ai' | 'default'
  certain: boolean
}

const RULES = {
  // Universal patterns
  cashWithdrawal: /\b(ATM|WITHDRAWAL|W\/D|CASH ADV|CASH ADVANCE)\b/i,
  fee: /\b(NSF|OVERDRAFT|MONTHLY FEE|SERVICE CHARGE|INTEREST CHARGE|PURCHASE INTEREST|FOREIGN TXN|FX FEE|ANNUAL FEE|BALANCEPROTECTOR|CREDIT CARD PROTEC|SCOTIA CREDIT CARD PROTEC|CASH ADVANCE FEE)\b/i,
  feeRebate: /\b(FEE REBATE|NSF FEE REBATE|FEE REVERSAL|FEE REFUND)\b/i,
  refund: /\b(REFUND|RETURN|REVERSAL|CHARGEBACK|CASHBACK|CASH BACK|CORRECTION|ITEM RETURNED|ITEM RETURNED NSF)\b/i,

  // Credit-card-specific
  ccPayment: /\b(PAYMENT[\s-]*THANK YOU|PMT[\s-]*MERCI|PAIEMENT[\s-]*MERCI|PAYMENT FROM|PAYMENT RECEIVED|PAYMENT[\s-]+FROM\s*-)/i,

  // Chequing transfers to CC / LOC
  chqToCCorLOC: /\b(VISA PMT|VISA PAYMENT|MASTERCARD PMT|MC PAYMENT|CC PAYMENT|CREDIT CARD PMT|AMEX PMT|MB-CREDIT CARD\/LOC PAY|MB-CREDIT CARD|LOC PAY|CUSTOMER TRANSFER DR)\b/i,

  // Chequing internal transfers
  chqInternalTransfer: /\b(ONLINE BANKING TRANSFER|TRANSFER TO|TFR TO|TRANSFERT|VIREMENT|INTERNAL TRANSFER|E-TRANSFER REQUEST FULFILLED)\b/i,

  // E-transfer outgoing with self-keywords
  selfTransfer: /\bE-TRANSFER SENT\b.*\b(SELF|LEMONADE|KOHO|EQ |WEALTHSIMPLE|PIGGYVEST|COWRYWISE|MY SAVINGS|MY ACCT)\b/i,

  // E-transfer incoming
  eTransferIn: /\b(E-TRANSFER\s*-?\s*AUTODEPOSIT|DEPOSIT\s+.*INTERAC E-TRANSFER|FREE INTERAC E-TRANSFER)\b/i,

  // Income markers
  income: /\b(PAYROLL DEPOSIT|PAYROLL|DIRECT DEPOSIT|DEP PAYROLL|SALARY|DIVIDEND|INTEREST EARNED|GST\/HST CR|TAX REFUND|CHILD BEN|EI BENEFIT|CPP|ODSP|OAS|NSPG|KUDA TECH)\b/i,

  // Specific debt/loan payments (these are real expenses, not transfers)
  loanPayment: /\b(LOAN PAYMENT|LOAN EAST COAST|FLEXITI FINANCI|FAIRSTONE|AFFIRM CANADA|AFTERPAY|MISC PAYMENT AFFIRM|MISC PAYMENT AFTERPAY|KLARNA|SEZZLE|PAYBRIGHT)\b/i,

  // Pre-authorized debits that are real expenses
  misc_pad: /\bMISC PAYMENT\b/i,
}

/**
 * Distinguishes interest charges from other fee-triaged rows so the pipeline can
 * route them to the "Interest" subcategory (vs "Fees"). Apply only to rows already
 * triaged as `fee` — on those, any "interest" mention reliably means a finance charge.
 */
export function isInterestCharge(description: string): boolean {
  return /interest|int[ée]r[êe]ts?/i.test(description)
}

export function triageDeterministic(
  statementType: 'chequing' | 'credit_card' | 'investment' | 'savings',
  txns: ParsedTransaction[],
): TriageDecision[] {
  return txns.map((t, i) => {
    const d = t.description.toUpperCase()
    const isInflow = t.amount < 0    // our convention: negative = into user's pocket

    // === Universal patterns (apply to any statement) ===
    if (RULES.feeRebate.test(d))      return { index: i, triage: 'refund', source: 'rule', certain: true }
    if (RULES.cashWithdrawal.test(d)) return { index: i, triage: 'cash_withdrawal', source: 'rule', certain: true }
    if (RULES.fee.test(d))            return { index: i, triage: 'fee', source: 'rule', certain: true }
    if (RULES.refund.test(d))         return { index: i, triage: 'refund', source: 'rule', certain: true }

    // === Credit card statement ===
    if (statementType === 'credit_card') {
      if (RULES.ccPayment.test(d)) return { index: i, triage: 'transfer', source: 'rule', certain: true }
      // Any other inflow on a CC is unusual — could be refund (which we already caught above) or merchant credit
      if (isInflow) return { index: i, triage: 'refund', source: 'rule', certain: false }
      // Everything else is an expense
      return { index: i, triage: 'expense', source: 'rule', certain: true }
    }

    // === Chequing statement ===
    if (statementType === 'chequing') {
      if (RULES.chqToCCorLOC.test(d))     return { index: i, triage: 'transfer', source: 'rule', certain: true }
      if (RULES.selfTransfer.test(d))     return { index: i, triage: 'transfer', source: 'rule', certain: true }
      if (RULES.chqInternalTransfer.test(d)) return { index: i, triage: 'transfer', source: 'rule', certain: false }
      if (RULES.eTransferIn.test(d))      return { index: i, triage: 'income', source: 'rule', certain: false }
      if (RULES.income.test(d))           return { index: i, triage: 'income', source: 'rule', certain: true }
      if (RULES.loanPayment.test(d))      return { index: i, triage: 'expense', source: 'rule', certain: true }
      if (RULES.misc_pad.test(d))         return { index: i, triage: 'expense', source: 'rule', certain: true }

      // Generic inflow with no marker — probably income, but check
      if (isInflow) return { index: i, triage: 'income', source: 'rule', certain: false }
      return { index: i, triage: 'expense', source: 'rule', certain: true }
    }

    // === Investment / Savings ===
    if (statementType === 'investment' || statementType === 'savings') {
      if (isInflow) return { index: i, triage: 'income', source: 'rule', certain: false }
      return { index: i, triage: 'transfer', source: 'rule', certain: false }
    }

    return { index: i, triage: 'unknown', source: 'default', certain: false }
  })
}
