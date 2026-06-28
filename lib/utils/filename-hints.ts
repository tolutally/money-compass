export type StatementType = 'chequing' | 'credit_card' | 'investment' | 'savings'

export function guessStatementType(filename: string): StatementType {
  const f = filename.toLowerCase()
  if (/visa|mastercard|amex|credit[\s_-]*card|[_-]cc[_-]|cashback|mc[_-]/.test(f)) return 'credit_card'
  if (/cheq|checking|chq|bank|debit/.test(f)) return 'chequing'
  if (/wealthsimple|invest|brokerage|rrsp|tfsa|fhsa/.test(f)) return 'investment'
  if (/savings|hisa|piggy|cowrywise/.test(f)) return 'savings'
  return 'chequing'
}
