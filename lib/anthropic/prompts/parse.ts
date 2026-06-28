export function buildParsePrompt(opts: {
  statementType: 'chequing' | 'credit_card' | 'investment' | 'savings'
  rawText: string
}) {
  const { statementType, rawText } = opts

  const typeContext = {
    chequing: `This is a CHEQUING or SAVINGS account statement (likely RBC, Scotia, TD, BMO, CIBC, Tangerine, EQ, or Simplii).
- Money LEAVING your account (debits, withdrawals, payments out, e-Transfers sent, online banking transfers out): POSITIVE amount in our output
- Money ENTERING your account (deposits, payroll, e-Transfers received, refunds): NEGATIVE amount in our output

Common Canadian chequing patterns to recognize:
- "Misc Payment {VENDOR}" — pre-authorized debit (PAD), e.g. "Misc Payment AFFIRM CANADA", "Misc Payment KOODO"
- "Contactless Interac purchase - {auth code}\\n  {MERCHANT NAME}" — debit card purchase, merchant is on the NEXT line (often truncated to ~14 chars). Combine these into one transaction.
- "Interac purchase - {auth code} {MERCHANT}" — debit card purchase, merchant on same line
- "Online Banking transfer - {auth code}" — internal transfer between your own accounts
- "Online Banking payment - {auth code} {VENDOR}" — bill payment to a vendor (e.g. FLEXITI FINANCI, FAIRSTONE RF)
- "e-Transfer sent {recipient code} {ref}" — outgoing Interac e-Transfer
- "e-Transfer - Autodeposit {sender} {ref}" — incoming Interac e-Transfer
- "e-Transfer Request Fulfilled {own_name} {ref}" — someone paid an e-Transfer request you sent
- "Loan payment" / "Loan {VENDOR}" — loan installment payment (e.g. "Loan EAST COAST CRED")
- "Payroll Deposit {EMPLOYER}" — payroll
- "POS PURCHASE" or "POS Purchase" — sometimes appears as the description with the actual merchant in a sub-description or following line
- "Item returned NSF" — a payment bounced; this is a REVERSAL of a previous attempted debit (parse as negative amount in our convention since money is being credited back)
- "NSF item fee" or "Monthly fee" or "NSF Fee Rebate" — bank fees and fee reversals`,

    credit_card: `This is a CREDIT CARD statement (likely RBC Mastercard, Scotia Visa/Amex, CIBC, TD, BMO, Amex, Tangerine, Rogers Mastercard, MBNA, PC Mastercard, etc.).
- Charges/purchases (debits, money YOU spent): POSITIVE amount in our output
- Payments to the card, refunds, cashback, returns (credits, NOT income): NEGATIVE amount in our output

A "PAYMENT - THANK YOU" or "PAIEMENT - MERCI" or "PAYMENT FROM" or "payment from -" line is NOT income — it is you paying off the card. Parse with negative amount.

Common Canadian credit card patterns to recognize:
- Multi-line entries: TRANSACTION_DATE | POSTING_DATE | DESCRIPTION on line 1, then auth/reference number on line 2, then "Foreign Currency - USD {amount} Exchange rate - {rate}" on line 3 for international transactions. The Foreign Currency line is METADATA, NOT a separate transaction. Skip it.
- "{MERCHANT NAME} {CITY} {PROVINCE}" format, e.g. "UBER CANADA/UBERTRIP TORONTO ON", "STARBUCKS HALIFAX NS"
- "(Apple Pay)" or "(Google Pay)" notations — keep as part of description so user can see payment method
- "PURCHASE INTEREST {rate}%" — interest charge (treat as positive expense)
- "BALANCEPROTECTOR PREMIUM" or "credit card protection" — CC insurance premium (positive expense)
- "T " prefix on a line — transaction transferred from a previous card account; treat as normal transaction
- Auth reference numbers like "55134426058800169821455" — skip, not a transaction`,

    investment: `This is an INVESTMENT account statement (RRSP, TFSA, FHSA, Wealthsimple, Questrade, brokerage).
- Contributions IN (money you added): NEGATIVE amount in our output (from your pocket perspective, money is leaving but entering investments — but for this account's flow it's a deposit; let's keep our convention: money YOU spent on contributions = POSITIVE, dividends/interest/sells back to cash = NEGATIVE)
- Trades (buy/sell): only include if cash-affecting
- Dividends and interest: NEGATIVE (money received)
- Fees: POSITIVE

Skip portfolio holdings tables, market value rows, and unrealized gain/loss lines. Only extract cash-flow transactions.`,

    savings: `This is a SAVINGS account or savings app statement (HISA, PiggyVest, Cowrywise, EQ Bank).
- Transfers in (deposits, contributions): NEGATIVE amount in our output
- Transfers out (withdrawals): POSITIVE
- Interest credits: NEGATIVE (income)
- Fees: POSITIVE`,
  }[statementType]

  return `You are a Canadian bank statement parser. Extract all transactions from the text below.

STATEMENT TYPE CONTEXT:
${typeContext}

OUTPUT FORMAT:
Return ONLY a valid JSON array. No explanation, no markdown, no code fences. Each element must have exactly these fields:
- "date": string in YYYY-MM-DD format
- "description": string (combined merchant/payee name, trimmed, no double-spaces, no auth codes)
- "amount": number (positive = money OUT of user's pocket, negative = money IN to user's pocket)

GENERAL RULES:
- Combine multi-line transactions. If line 1 is "Contactless Interac purchase - 0196" and line 2 is "SQ *EFTY DISHES", that's ONE transaction with description "SQ *EFTY DISHES" (strip the auth-code preamble for cleanliness).
- For Scotia CSV format where description is "pos purchase" and sub-description has the merchant prefixed by "Opos " or "Fpos ", USE the sub-description and strip the "Opos "/"Fpos " prefix. Example: description "pos purchase", sub-description "Opos Uber Canada/Ubertriptoron" → final description "Uber Canada/Ubertrip" (clean trailing location code).
- For Scotia CSV where the description is truncated mid-word (e.g. "ls supplement world insta") and continues into sub-description ("Llment Enrolled"), join them: "ls supplement world (installment enrolled)".
- If you see a "Foreign Currency - USD X Exchange rate - Y" line, attach it to the PRIOR transaction as metadata in description if useful, but do NOT emit a separate transaction.
- Skip balance lines, opening/closing balance, "minimum payment due", "previous account balance", summary totals, header rows, cash back summaries, interest rate charts, "Important information" boilerplate, and "Time to Pay" disclosures.
- If a date is ambiguous (e.g. "27 Feb" with no year), infer the year from the statement period header.
- Do not include commas, currency symbols, or dollar signs in numbers.
- Do not invent transactions. If you're unsure whether a line is a transaction, skip it.
- For Scotia CSV with "Type of Transaction" column: ignore the sign in the source amount and re-sign per our convention based on Debit/Credit + statement type. (Scotia bank CSV signs debits negative, but our convention wants them positive.)

KNOWN CANADIAN PATTERNS:
- "INTERAC E-TRANSFER" — keep as description, sign per direction
- "PRE-AUTH PAYMENT" / "PAP" / "Misc Payment" / "PAD" — pre-authorized debit, treat as expense unless name says transfer
- "TRANSFERT" / "VIREMENT" — French for transfer
- "RETOUR" — French for refund (negative on CC, positive on bank as money returning)
- "ATM W/D" / "WITHDRAWAL" — cash withdrawal
- "NSF" — non-sufficient funds (fee or reversal context-dependent)

STATEMENT TEXT:
${rawText}`
}
