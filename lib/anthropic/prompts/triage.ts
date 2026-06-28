export function buildTriagePrompt(opts: {
  statementType: string
  transactions: Array<{ index: number; description: string; amount: number }>
}) {
  const lines = opts.transactions
    .map((t) => `[${t.index}] ${t.description} | ${t.amount.toFixed(2)}`)
    .join('\n')

  return `You are triaging Canadian bank transactions. For each, classify it as ONE of:

- "expense": real spending (groceries, dining, fuel, bills, etc.)
- "income": real income (salary, freelance, interest earned, dividends, government benefit, gift received)
- "transfer": money moving between user's own accounts (CC payment, transfer to savings, internal e-transfer). NOT spending.
- "cash_withdrawal": ATM/counter withdrawal — needs manual breakdown by user
- "refund": refund from a merchant (return, reversal, correction, cashback to card). Reduces a prior expense.
- "fee": bank fee, NSF fee, interest charge, FX fee, account fee
- "unknown": genuinely cannot tell

Statement type: ${opts.statementType}

Specific Canadian patterns:
- On a credit_card statement: "PAYMENT - THANK YOU", "PAIEMENT - MERCI", "payment from -", "PAYMENT RECEIVED" → "transfer"
- On a chequing statement: descriptions containing "Mb-Credit Card/Loc Pay" (Scotia), "VISA PMT", "MC PAYMENT", "MASTERCARD PMT", "CC PAYMENT", "Online Banking transfer", "Online Banking payment - FLEXITI", "Online Banking payment - FAIRSTONE" — if the destination is a credit card / lender, it's "transfer"; if vendor (like a utility) it's "expense"
- "e-Transfer sent" with recipient containing "self", "lemonade", "Koho", "EQ", "Wealthsimple", "PiggyVest", "Cowrywise" → "transfer" (self-transfer)
- "e-Transfer sent" with a clear person's name (one or two words like "janat", "big reason") → "expense" (gift/payment to person)
- "INTERAC E-TRANSFER" — Autodeposit usually income; Sent — see above rules
- "Payroll Deposit", "DIRECT DEPOSIT", "payroll deposit" → "income"
- "Annual NSF Fee Rebate" / "Fee Rebate" → "refund" (bank refunding a fee)
- "Item returned NSF" — a debit bounced; the amount comes BACK to the account → "refund" (reversal of a prior failed payment attempt)
- "correction" (Scotia) — usually a reversal of a debit that didn't go through or was cancelled → "refund"
- "Loan payment", "Loan {NAME}" → "expense" (this IS a real debt payment; only mark as "transfer" if you can tell it's an internal transfer)
- "Misc Payment AFFIRM", "Misc Payment AFTERPAY", "AFTERPAY AFTERPAY.COM" → "expense" (BNPL installment)
- "PURCHASE INTEREST", "INTEREST CHARGE", "FX FEE", "Foreign Transaction Fee", "NSF item fee", "Monthly fee", "Annual Fee", "service charge", "Cash Advance Fee", "BALANCEPROTECTOR PREMIUM", "scotia credit card protec" → "fee"
- "ATM W/D", "WITHDRAWAL", "CASH ADVANCE" → "cash_withdrawal"

Return ONLY a JSON array, no markdown:
{ "index": <number>, "triage": "<one of the labels above>" }

Transactions:
${lines}`
}
