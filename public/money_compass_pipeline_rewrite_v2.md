# Money Compass — Pipeline rewrite v2

This supersedes the previous pipeline rewrite doc. It's been tuned against four real Canadian statements: RBC chequing PDF, RBC Mastercard PDF, Scotia bank CSV, Scotia credit card CSV.

You are GitHub Copilot working in the Money Compass repo. Read this entire doc first, then implement in order. Run `pnpm typecheck` and `pnpm build` after each major step.

---

## What's new in v2

- **Format-aware parse prompt** — handles RBC's multi-line transactions, Scotia's truncated descriptions with sub-description continuation, foreign currency lines, and installment offset patterns
- **Richer triage regex** — covers Misc Payment, customer transfer dr., correction rows, Item returned NSF, NSF rebates, and Scotia's specific transfer markers
- **EXAMPLES map expanded with Tolu's real merchants** — Halifax-specific places (KALISIMBI, NSLC, PROXI, CASINO NOVA SCO), his real subscriptions (RBC Mastercard, Scotia, Apollo Insurance), and his recurring debt vendors (AFFIRM CANADA, FAIRSTONE, FLEXITI, EAST COAST CRED, AFTERPAY)
- **Sign convention is now self-correcting** — Claude is told to use the user's pocket as reference (positive = money out of pocket, negative = money into pocket), not the bank's debit/credit convention which flips between bank and CC statements

---

## Why the current pipeline fails (recap)

Current pipeline sends an entire statement to Claude in two large calls with `max_tokens: 8192`. The categorize call truncates, JSON.parse throws, the catch block silently saves transactions with `subcategory_id = null`. The user sees em-dashes everywhere.

Beyond truncation:
1. **No statement-type awareness** — credit card payments get counted as income, transfers as expenses
2. **62 subcategories in one flat Claude call** — too much choice, low confidence, null categories
3. **Silent failures** — user can't tell what went wrong

The fix is the six-stage pipeline below.

---

## The new pipeline (six stages)

```
A. Extract           (no AI)        → raw text from PDF/CSV/XLSX
B. Parse             (Claude)       → JSON array of {date, description, amount}, BATCHED, statement-type-aware
C. Triage (hybrid)   (rules + AI)   → expense | income | transfer | cash_withdrawal | refund | fee
D. Rule match        (no AI)        → check merchant_rules, apply if hit
E. Categorize        (Claude, 2-step) → bucket pick, then subcategory pick within bucket, BATCHED, few-shot
F. Save + review     (DB)           → insert with category_source and triage_type set
```

`statement_type` (`chequing | credit_card | investment | savings`) is the single most important context. It travels through every stage.

---

## Step 1 — Add `statement_type` to DB and upload form

### 1.1 Migration

Create `db/migrations/001_add_statement_type.sql`:

```sql
alter table uploads
  add column statement_type text default 'chequing'
  check (statement_type in ('chequing', 'credit_card', 'investment', 'savings'));

alter table transactions
  add column triage_type text
  check (triage_type in ('expense', 'income', 'transfer', 'cash_withdrawal', 'refund', 'fee', 'unknown'));

create index on transactions(user_id, triage_type) where triage_type != 'expense';
```

Run it in Supabase SQL editor.

### 1.2 Upload form

In `app/(app)/upload/page.tsx`, add a dropdown above the drop zone:

```tsx
<div className="space-y-2 mb-4">
  <Label htmlFor="statement-type">Statement type</Label>
  <Select name="statement_type" defaultValue={guessStatementType(filename)}>
    <SelectTrigger id="statement-type">
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectItem value="chequing">Chequing / Savings account</SelectItem>
      <SelectItem value="credit_card">Credit card</SelectItem>
      <SelectItem value="investment">Investment account</SelectItem>
      <SelectItem value="savings">Dedicated savings (PiggyVest, HISA, etc.)</SelectItem>
    </SelectContent>
  </Select>
  <p className="text-xs text-muted-foreground">
    Matters for how credits are interpreted. On a credit card, a credit is a payment, not income.
  </p>
</div>
```

Create `lib/utils/filename-hints.ts`:

```ts
export function guessStatementType(filename: string): 'chequing' | 'credit_card' | 'investment' | 'savings' {
  const f = filename.toLowerCase()
  if (/visa|mastercard|amex|credit[\s_-]*card|[_-]cc[_-]|cashback|mc[_-]/.test(f)) return 'credit_card'
  if (/cheq|checking|chq|bank|debit/.test(f)) return 'chequing'
  if (/wealthsimple|invest|brokerage|rrsp|tfsa|fhsa/.test(f)) return 'investment'
  if (/savings|hisa|piggy|cowrywise/.test(f)) return 'savings'
  return 'chequing'
}
```

Wire `statement_type` through the upload server action so it gets saved into the `uploads` row.

---

## Step 2 — Prompts (tuned for real statements)

Create `lib/anthropic/prompts/` with four files.

### 2.1 `lib/anthropic/prompts/parse.ts`

```ts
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
```

### 2.2 `lib/anthropic/prompts/triage.ts`

```ts
export function buildTriagePrompt(opts: {
  statementType: string
  transactions: Array<{ index: number; description: string; amount: number }>
}) {
  const lines = opts.transactions
    .map(t => `[${t.index}] ${t.description} | ${t.amount.toFixed(2)}`)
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
```

### 2.3 `lib/anthropic/prompts/bucket.ts`

```ts
export function buildBucketPrompt(opts: {
  transactions: Array<{ index: number; description: string; amount: number }>
}) {
  const lines = opts.transactions
    .map(t => `[${t.index}] ${t.description} | ${t.amount.toFixed(2)}`)
    .join('\n')

  return `You are categorizing Canadian personal expenses into one of FOUR budget buckets.

THE FOUR BUCKETS:

1. Fixed Costs — recurring monthly non-negotiables: rent, utilities (power, water, internet, phone), insurance (car/home/life/health/vision), groceries, fuel, debt minimums, family support, gym membership, work software, business funding, donations/tithing
2. Investments — RRSP, TFSA, FHSA, brokerage contributions, stock and crypto purchases, retirement
3. Savings goals — transfers to emergency fund, vacation fund, sinking funds, Nigeria savings, extra debt payoff above minimums
4. Guilt-Free Spending — restaurants, takeout, coffee, alcohol, streaming services, fun subscriptions, entertainment, casino/gambling, shopping (clothes/gadgets), hobbies, travel, gifts, beauty/personal care, supplements

DECISION RULES (apply in order):

- Groceries (Loblaws, Sobeys, FreshCo, T&T, Walmart grocery, Bulk Barn, Atlantic Superstore, KALISIMBI SHOP) → Fixed Costs
- Restaurants, bars, takeout (UberEats, DoorDash, SkipTheDishes, McDonalds, Tim Hortons hot food, The Pint, Durty Nellys, Hallycraft Cake, booster juice, east cup, SQ *Efty Dishes) → Guilt-Free
- Coffee shops (Starbucks, Tim Hortons coffee-only, Second Cup) → Guilt-Free
- Convenience stores / small shops (Proxi, 7-Eleven, Mac's, Circle K, vendostore) → Guilt-Free (Snacks/Treats)
- Liquor / alcohol (NSLC, LCBO, SAQ, beer stores) → Guilt-Free
- Casino / gambling (Casino Nova Scotia, OLG, BCLC) → Guilt-Free
- Gym membership (GoodLife, Anytime, YMCA) → Fixed Costs
- Streaming (Netflix, Disney+, Crave, YouTube Premium, Audible) → Guilt-Free
- Work tools (Claude/Anthropic, ChatGPT/OpenAI, LinkedIn Premium, GitHub, Railway, Vercel, AWS, Notion) → Fixed Costs
- Ride-share (Uber, Lyft, UberTrip) → Fixed Costs (assume recurring transport; user can recategorize)
- Food delivery (UberEats, DoorDash, SkipTheDishes) → Guilt-Free
- Pharmacy (Shoppers Drug Mart, Rexall) → Fixed Costs (treat as health)
- Supplements (ls supplement world, GNC, Popeye's) → Guilt-Free (Beauty/Personal care)
- Fuel for car (Esso, Shell, Petro-Canada, Ultramar, Irving, Pioneer, Costco gas) → Fixed Costs
- Vehicle insurance / Apollo Insurance / Imperial PFS → Fixed Costs
- Phone bill (Koodo, Bell Mobility, Rogers, Fido, Telus, Public Mobile) → Fixed Costs
- Internet (Bell, Rogers, Eastlink, Telus, Beanfield) → Fixed Costs
- Electricity / gas / heat / water (Nova Scotia Power, Halifax Water, Heritage Gas) → Fixed Costs
- Charity / donations (SickKids, GoFundMe, church, mosque, named charity) → Fixed Costs
- BNPL installments (AFFIRM, AFTERPAY, KLARNA, AFTERPAY.COM, FAIRSTONE, SEZZLE, PAYBRIGHT) → Fixed Costs (Other installment debt)
- Specific named lenders: FLEXITI → Fixed Costs (Flexiti line); EAST COAST CRED → Fixed Costs (East Coast loan); Salad Master / Tristan → Fixed Costs (Salad Master)
- Walmart, Canadian Tire, Home Depot non-grocery → Guilt-Free (Shopping or Home decor)
- Clothes (H&M, Zara, Uniqlo, Old Navy, Winners, Lululemon, Puma) → Guilt-Free (Shopping)
- Apple.com/bill, iCloud → Fixed Costs (Other necessary subscriptions)
- TransUnion / Equifax → Fixed Costs (Other necessary subscriptions)
- Travel (Air Canada, WestJet, Porter, VIA, hotels, Airbnb, yul hurleys in Dorval/airport) → Guilt-Free (Travel)
- PlayStation, Steam, Xbox, Nintendo → Guilt-Free (Gaming)
- Gifts via e-Transfer to a named person → Guilt-Free (Gifts)
- Bath & Body Works, Sephora, beauty/hair/nails → Guilt-Free (Beauty)

Return ONLY a JSON array, no markdown:
{ "index": <number>, "bucket": "Fixed Costs" | "Investments" | "Savings goals" | "Guilt-Free Spending", "confidence": <number 0..1> }

Transactions:
${lines}`
}
```

### 2.4 `lib/anthropic/prompts/subcategory.ts`

```ts
type Subcat = { id: string; name: string }

export function buildSubcategoryPrompt(opts: {
  bucket: string
  subcategories: Subcat[]
  transactions: Array<{ index: number; description: string; amount: number }>
}) {
  const { bucket, subcategories, transactions } = opts

  const subcatLines = subcategories
    .map(s => `${s.id} :: ${s.name}${EXAMPLES[s.name] ? ` — examples: ${EXAMPLES[s.name]}` : ''}`)
    .join('\n')

  const txnLines = transactions
    .map(t => `[${t.index}] ${t.description} | ${t.amount.toFixed(2)}`)
    .join('\n')

  return `You are picking the most specific subcategory for each transaction within the "${bucket}" bucket.

Available subcategories (id :: name — examples):
${subcatLines}

For each transaction, return the BEST-FIT subcategory_id. If genuinely none fit, pick the closest "Other" or "Miscellaneous" subcategory in this bucket and set confidence ≤ 0.5.

Return ONLY a JSON array, no markdown:
{ "index": <number>, "subcategory_id": "<uuid>", "confidence": <number 0..1> }

Confidence guidance:
- 0.95+ : exact merchant match (NETFLIX → Streaming services, GOODLIFE → Fitness/Gym)
- 0.80–0.94 : strong inference (LOBLAWS #1234 → Groceries, STARBUCKS → Coffee shops)
- 0.60–0.79 : reasonable guess given context
- below 0.60 : pick the closest but flag for review

Transactions:
${txnLines}`
}

// Few-shot examples keyed by subcategory name.
// Real Canadian merchants — extended with Tolu's actual statement merchants.
const EXAMPLES: Record<string, string> = {
  // Fixed Costs
  'Rent / Mortgage': 'monthly rent payment, mortgage payment, landlord e-transfer',
  'Property tax (if owner)': 'municipal property tax',
  'Utilities (electricity, water, gas, trash)': 'Nova Scotia Power, Halifax Water, Heritage Gas, Enbridge, Direct Energy, Emera',
  'Internet': 'Bell, Rogers, Eastlink, Telus, Beanfield, Shaw',
  'Phone bill': 'Bell Mobility, Rogers, Fido, Koodo, KOODO, Telus, Public Mobile, Freedom',
  'Groceries': 'Loblaws, Sobeys, FreshCo, Costco grocery, T&T, Metro, Walmart grocery, No Frills, Atlantic Superstore, Bulk Barn, KALISIMBI SHOP, Independent Grocer',
  'Household supplies': 'Canadian Tire non-tool, Dollarama, Home Depot non-tool, IKEA basics, The Home Depot, Lowe\\'s',
  'Work clothing / basics': 'work shirts, dress shoes, basics',
  'Transit / Public transport': 'Halifax Transit, GO Transit, TTC, OC Transpo, presto',
  'Car payment': 'auto loan, vehicle finance, lease payment, monthly car finance',
  'Car & Home insurance': 'Intact, Aviva, TD Insurance, Belair, Wawanesa, Co-operators, Apollo Insurance, IMPERIAL PFS PAYMENTS, Sonnet',
  'Gas / Fuel': 'Esso, Shell, Petro-Canada, Petro-Can, Ultramar, Irving, Costco gas, Pioneer, Pétro-Canada',
  'Car maintenance': 'oil change, tire shop, Canadian Tire auto, Mr. Lube, Jiffy Lube',
  'Health insurance': 'Manulife, Sun Life, Green Shield, Blue Cross, Pacific Blue Cross',
  'Medical / Dental': 'dentist, medical clinic, walk-in clinic, lab',
  'Vision Care': 'optometrist, LensCrafters, IRIS, eye exam, contacts, Hakim Optical',
  'Life Insurance': 'life insurance premium, term life, Manulife life',
  'Fitness / Gym': 'GoodLife, Anytime Fitness, Planet Fitness, YMCA, ClassPass, F45, GoodLife Fitness, Crossfit',
  'Childcare': 'daycare, after-school care, nanny payment',
  'Pet care': 'PetSmart, PetValu, vet clinic, animal hospital',
  'Black Tax (family support)': 'recurring transfer to parents/siblings, e-Transfer to family in Nigeria, Wise transfer to family',
  'Credit card minimum payments': 'CC minimum payment (NOT a transfer to your own card from chequing — those are transfers)',
  'Personal/term loan minimum payments': 'personal loan minimum, term loan minimum',
  'Salad Master (installment)': 'Salad Master, Tristan',
  'Apple phone payment (installment)': 'Apple Financial Services, iPhone payment, Apple.com/bill (large monthly amounts only, not iCloud small charges)',
  'Flexiti (installment)': 'Flexiti, FLEXITI FINANCI, Online Banking payment FLEXITI',
  'East Coast loan': 'East Coast Credit Union, EAST COAST CRED, Loan EAST COAST',
  'Other installment debt': 'AFFIRM CANADA, Affirm, Klarna, AfterPay, AFTERPAY.COM, Sezzle, PayBright, FAIRSTONE RF, Fairstone, Loan payment (generic), Misc Payment AFFIRM',
  'ChatGPT subscription': 'OpenAI, ChatGPT, ChatGPT Plus, OpenAI subscription, openai.com',
  'Claude subscription': 'Anthropic, Claude.ai, claude ai subscription, Anthropic.Com, ANTHROPIC* CLAUDE',
  'LinkedIn subscription': 'LinkedIn Premium, LINKEDIN*, LinkedIn.com',
  'Other necessary subscriptions': 'AWS, Vercel, Supabase, Notion, GitHub, GITHUB INC, Railway, RAILWAY, iCloud, Apple.com/bill (small monthly), Google One, Dropbox, 1Password, TransUnion, Equifax, Microsoft 365, Adobe, Figma',
  'Donations / Tithing': 'church, mosque, charity, GoFundMe, SickKids Foundation, SICKKIDS FDN, Red Cross, United Way',
  'Business funding (Clarivue, ENA)': 'Clarivue, Empowered Network Alliance, SkillConnect, business expense reimbursement to self, Leadseeder, BotPool',

  // Investments
  'RRSP / 401(k) contribution': 'Wealthsimple RRSP, Questrade RRSP, Sun Life RRSP, employer match RRSP',
  'TFSA / Roth IRA contribution': 'Wealthsimple TFSA, Questrade TFSA, EQ TFSA',
  'FHSA contribution': 'Wealthsimple FHSA, Questrade FHSA, First Home Savings, RBC FHSA',
  'Non-registered brokerage': 'Wealthsimple non-registered, Questrade margin, IBKR',
  'Other investments (crypto, etc.)': 'Coinbase, Newton, Shakepay, Bitbuy, NDAX, Kraken, Wealthsimple Crypto',

  // Savings
  'Emergency fund': 'transfer to emergency, e-savings deposit, EQ Bank deposit',
  'Vacation fund': 'transfer to vacation, travel savings, Lemonade vacation',
  'Wedding / Large event fund': 'wedding savings, event sinking fund',
  'Education fund': 'RESP, tuition savings, course fund',
  'Major purchase fund': 'major purchase savings, sinking fund',
  'Business savings': 'business reserve, Kuda Tech savings, Clarivue runway',
  'Nigeria savings': 'transfer to Nigeria, Wise to NGN, Remitly, Sendwave, WorldRemit, RIA, MoneyGram',
  'Extra debt payoff (above minimums)': 'extra CC payment above minimum, debt snowball top-up',

  // Guilt-Free
  'Dining out / Takeout': 'restaurants, takeout, UberEats, DoorDash, SkipTheDishes, Instacart restaurant, The Pint, TST-The Pint, Durty Nellys, Hallycraft Cake, SQ *Efty Dishes, booster juice, east cup, yul hurleys',
  'Coffee shops': 'Starbucks, Tim Hortons, Second Cup, Aroma, Balzac\\'s, local coffee shops, STARBUCKS',
  'Snacks / Treats': 'convenience store, 7-Eleven, Mac\\'s, Circle K, vending machine, Proxi, PROXI DUTCH VIL, vendostore, NSLC (alcohol), Casino Nova Scotia',
  'Streaming services': 'Netflix, Disney+, Crave, Prime Video, Apple TV+, Paramount+, YouTube, YouTube Premium, youtube, Audible, AUDIBLE CA',
  'Fun subscriptions (Spotify, etc.)': 'Spotify, Apple Music, Substack, Patreon',
  'Concerts, events, experiences': 'Ticketmaster, Eventbrite, concert tickets, sports tickets, Bell Centre, Scotiabank Arena',
  'Gaming': 'Steam, PlayStation, Xbox, Nintendo, in-game purchases, PSN',
  'Shopping (clothes, etc.)': 'H&M, Zara, Uniqlo, Old Navy, Winners, Nordstrom, Simons, Lululemon, Aritzia, Puma, PUMA, Walmart non-grocery, Wal-Mart',
  'Electronics / Gadgets': 'Best Buy, Apple Store non-installment, Amazon electronics, The Source',
  'Beauty / Personal care': 'Sephora, Shoppers Drug Mart, hair salon, barbershop, nails, Bath & Body Works, BATH & BODY WOR, ls supplement world, GNC, supplement stores',
  'Hobbies (chess, content creation, etc.)': 'chess.com, art supplies, photography gear, hobby shops',
  'Home decor / Upgrades': 'IKEA decor, HomeSense, Bouclair, Wayfair, Structube',
  'Travel': 'flights (Air Canada, WestJet, Porter, Flair), hotels, Airbnb, VIA Rail, car rental, Expedia, Booking.com, Kayak, yul hurleys (airport food)',
  'Gifts (friends, family)': 'e-Transfer with named recipient (gift), gift purchase, named person e-Transfer',
  'Miscellaneous fun': 'unclear leisure, weekend activities, "big reason" e-Transfer, unrecognized small charges',
}
```

---

## Step 3 — Triage rules (deterministic part of Stage C)

Create `lib/parsing/triage-rules.ts`:

```ts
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
```

---

## Step 4 — Rebuild the orchestrator

Replace `app/(app)/upload/actions.ts`:

```ts
'use server'

import { createClient } from '@/lib/supabase/server'
import { anthropic } from '@/lib/anthropic/client'
import { buildParsePrompt } from '@/lib/anthropic/prompts/parse'
import { buildTriagePrompt } from '@/lib/anthropic/prompts/triage'
import { buildBucketPrompt } from '@/lib/anthropic/prompts/bucket'
import { buildSubcategoryPrompt } from '@/lib/anthropic/prompts/subcategory'
import { triageDeterministic } from '@/lib/parsing/triage-rules'
import { extractText as extractFileText } from '@/lib/parsing'
import { matchRule } from '@/lib/parsing/rules'

const MODEL = 'claude-sonnet-4-6'
const PARSE_CHUNK_CHARS = 25_000
const CAT_BATCH = 25
const TRIAGE_BATCH = 50

type ParsedTxn = { date: string; description: string; amount: number }
type StatementType = 'chequing' | 'credit_card' | 'investment' | 'savings'

export async function uploadStatement(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  const file = formData.get('file') as File
  const statementType = (formData.get('statement_type') ?? 'chequing') as StatementType

  // Stage A
  const rawText = await extractFileText(file)

  const { data: upload, error: uploadErr } = await supabase
    .from('uploads')
    .insert({
      user_id: user.id,
      filename: file.name,
      file_type: file.name.split('.').pop()?.toLowerCase() ?? 'unknown',
      statement_type: statementType,
      status: 'parsing',
    })
    .select()
    .single()
  if (uploadErr || !upload) throw uploadErr

  // Stage B
  let parsed: ParsedTxn[] = []
  try {
    parsed = await parseStatement(rawText, statementType)
  } catch (e: any) {
    await supabase.from('uploads').update({ status: 'failed', parse_error: e.message }).eq('id', upload.id)
    throw e
  }

  if (parsed.length === 0) {
    await supabase.from('uploads').update({ status: 'failed', parse_error: 'No transactions found' }).eq('id', upload.id)
    return { uploadId: upload.id, count: 0 }
  }

  // Stage C: rules first
  const ruleTriage = triageDeterministic(statementType, parsed)
  const ambiguous = ruleTriage.filter(r => !r.certain).map(r => r.index)

  // Stage C: AI on ambiguous only
  let aiTriage: Record<number, string> = {}
  if (ambiguous.length > 0) {
    try {
      aiTriage = await runTriage(statementType, ambiguous.map(i => ({ index: i, ...parsed[i] })))
    } catch (e) {
      console.error('Triage AI failed; falling back to rule defaults:', e)
    }
  }
  const finalTriage = ruleTriage.map(r => aiTriage[r.index] ?? r.triage)

  // Stage D + E: categorize expenses only
  const expenseIndices = finalTriage
    .map((t, i) => (t === 'expense' ? i : -1))
    .filter(i => i >= 0)

  const [{ data: rules }, { data: subcats }] = await Promise.all([
    supabase.from('merchant_rules').select('id, pattern, subcategory_id').eq('user_id', user.id),
    supabase
      .from('subcategories')
      .select('id, name, bucket_id, bucket:buckets(name)')
      .eq('user_id', user.id)
      .eq('is_active', true),
  ])

  type Cat = { subcategoryId: string | null; source: string; confidence: number | null }
  const categorizations: Record<number, Cat> = {}
  const needsAI: number[] = []

  for (const idx of expenseIndices) {
    const match = matchRule(parsed[idx].description, rules ?? [])
    if (match) {
      categorizations[idx] = { subcategoryId: match.subcategory_id, source: 'rule', confidence: 1.0 }
    } else {
      needsAI.push(idx)
    }
  }

  if (needsAI.length > 0 && subcats && subcats.length > 0) {
    try {
      const results = await categorizeTwoStep(
        needsAI.map(i => ({ index: i, ...parsed[i] })),
        subcats as any,
      )
      for (const r of results) {
        categorizations[r.index] = {
          subcategoryId: r.subcategoryId,
          source: 'llm',
          confidence: r.confidence,
        }
      }
      // Anything in needsAI that didn't get a result → mark as failed
      for (const idx of needsAI) {
        if (!categorizations[idx]) {
          categorizations[idx] = { subcategoryId: null, source: 'failed', confidence: null }
        }
      }
    } catch (e: any) {
      console.error('Categorize failed:', e)
      for (const idx of needsAI) {
        categorizations[idx] = { subcategoryId: null, source: 'failed', confidence: null }
      }
    }
  }

  // Stage F
  const rows = parsed.map((t, i) => ({
    user_id: user.id,
    upload_id: upload.id,
    transaction_date: t.date,
    description: t.description,
    amount: t.amount,
    triage_type: finalTriage[i],
    is_internal_transfer: finalTriage[i] === 'transfer',
    subcategory_id: categorizations[i]?.subcategoryId ?? null,
    category_source: categorizations[i]?.source ?? null,
    category_confidence: categorizations[i]?.confidence ?? null,
    is_reviewed: false,
  }))

  const { error: insertErr } = await supabase.from('transactions').insert(rows)
  if (insertErr) throw insertErr

  await supabase
    .from('uploads')
    .update({ status: 'parsed', transactions_count: rows.length })
    .eq('id', upload.id)

  return { uploadId: upload.id, count: rows.length }
}

// ---------- helpers ----------

async function parseStatement(rawText: string, statementType: StatementType): Promise<ParsedTxn[]> {
  const chunks = chunkText(rawText, PARSE_CHUNK_CHARS)
  const all: ParsedTxn[] = []
  for (const chunk of chunks) {
    const resp = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 8192,
      messages: [{ role: 'user', content: buildParsePrompt({ statementType, rawText: chunk }) }],
    })
    const text = getClaudeText(resp.content)
    const parsed = safeJSONParse<ParsedTxn[]>(text)
    if (Array.isArray(parsed)) all.push(...parsed.filter(isValidParsedTxn))
  }
  return all
}

async function runTriage(
  statementType: StatementType,
  txns: Array<{ index: number; description: string; amount: number }>,
): Promise<Record<number, string>> {
  const out: Record<number, string> = {}
  const batches = chunkArray(txns, TRIAGE_BATCH)
  await Promise.all(
    batches.map(async batch => {
      const resp = await anthropic.messages.create({
        model: MODEL,
        max_tokens: 4096,
        messages: [{ role: 'user', content: buildTriagePrompt({ statementType, transactions: batch }) }],
      })
      const arr = safeJSONParse<Array<{ index: number; triage: string }>>(getClaudeText(resp.content))
      if (Array.isArray(arr)) for (const r of arr) out[r.index] = r.triage
    }),
  )
  return out
}

async function categorizeTwoStep(
  txns: Array<{ index: number; description: string; amount: number }>,
  subcats: Array<{ id: string; name: string; bucket_id: number; bucket: { name: string } }>,
): Promise<Array<{ index: number; subcategoryId: string; confidence: number }>> {
  // Step 1: bucket pick
  const bucketBatches = chunkArray(txns, CAT_BATCH)
  const bucketResults: Record<number, string> = {}

  await Promise.all(
    bucketBatches.map(async batch => {
      const resp = await anthropic.messages.create({
        model: MODEL,
        max_tokens: 2048,
        messages: [{ role: 'user', content: buildBucketPrompt({ transactions: batch }) }],
      })
      const arr = safeJSONParse<Array<{ index: number; bucket: string; confidence: number }>>(getClaudeText(resp.content))
      if (Array.isArray(arr)) for (const r of arr) bucketResults[r.index] = r.bucket
    }),
  )

  // Group by bucket
  const grouped: Record<string, typeof txns> = {}
  for (const t of txns) {
    const b = bucketResults[t.index] ?? 'Fixed Costs'
    if (!grouped[b]) grouped[b] = []
    grouped[b].push(t)
  }

  // Step 2: subcategory pick per bucket
  const results: Array<{ index: number; subcategoryId: string; confidence: number }> = []

  await Promise.all(
    Object.entries(grouped).map(async ([bucketName, group]) => {
      const subsInBucket = subcats.filter(s => s.bucket?.name === bucketName)
      if (subsInBucket.length === 0) return

      const subBatches = chunkArray(group, CAT_BATCH)
      await Promise.all(
        subBatches.map(async sub => {
          const resp = await anthropic.messages.create({
            model: MODEL,
            max_tokens: 2048,
            messages: [{ role: 'user', content: buildSubcategoryPrompt({
              bucket: bucketName,
              subcategories: subsInBucket.map(s => ({ id: s.id, name: s.name })),
              transactions: sub,
            }) }],
          })
          const arr = safeJSONParse<Array<{ index: number; subcategory_id: string; confidence: number }>>(getClaudeText(resp.content))
          if (Array.isArray(arr)) {
            for (const r of arr) {
              if (r.subcategory_id && subsInBucket.some(s => s.id === r.subcategory_id)) {
                results.push({ index: r.index, subcategoryId: r.subcategory_id, confidence: clamp(r.confidence ?? 0, 0, 1) })
              }
            }
          }
        }),
      )
    }),
  )

  return results
}

function chunkText(s: string, size: number): string[] {
  if (s.length <= size) return [s]
  const out: string[] = []
  for (let i = 0; i < s.length; i += size) out.push(s.slice(i, i + size))
  return out
}
function chunkArray<T>(arr: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
  return out
}
function getClaudeText(content: any): string {
  if (Array.isArray(content)) {
    return content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n')
  }
  return String(content ?? '')
}
function safeJSONParse<T>(s: string): T | null {
  const cleaned = s.replace(/```json/g, '').replace(/```/g, '').trim()
  try { return JSON.parse(cleaned) as T } catch { return null }
}
function isValidParsedTxn(t: any): t is ParsedTxn {
  return t && typeof t.date === 'string' && typeof t.description === 'string' && typeof t.amount === 'number'
}
function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n))
}
```

---

## Step 5 — Review UI updates

In `/review`:

1. Add `triage_type` filter: default shows `expense` only, with toggles for `transfer`, `income`, `cash_withdrawal`, `fee`, `refund`. Transfers shouldn't clutter the spend review.
2. Add a red badge for `category_source = 'failed'`: "Categorization failed, please pick manually."
3. Sort by confidence ASC by default (uncertain items first).
4. Add a "Mark as transfer" button → sets `triage_type = 'transfer'` and `is_internal_transfer = true`.
5. Empty state: "All caught up!"
6. Show the triage type as a small chip next to the description (especially helpful for "refund", "fee", "cash_withdrawal").

---

## Step 6 — Verify against the real samples

After implementing, upload each of these and check that the pipeline gets the expected result. (Where it gets it wrong, tweak the prompts or rules — these are the canonical tests.)

### RBC chequing (rbc_cheqing_bank.pdf, statement type: chequing)

Expected triage breakdown:
- "Payroll Deposit NSPG" → income (2 occurrences)
- "e-Transfer - Autodeposit Venn" → income (2 occurrences)
- "e-Transfer Request Fulfilled OLUWATOBI TOWOJU" → transfer (self)
- "Online Banking transfer" → transfer
- "e-Transfer sent lemonade self" → transfer (self)
- "e-Transfer sent Koho" → transfer (self)
- "e-Transfer sent janat" → expense (named recipient)
- "e-Transfer sent big reason" → expense (or unknown — vague name)
- "Misc Payment AFFIRM CANADA" → expense, → Other installment debt
- "Misc Payment KOODO" → expense, → Phone bill
- "Misc Payment PCF PAD W/D" → expense, ambiguous (could be PC Financial CC payment — flag for review)
- "Loan payment 611.96" → expense, → Car payment (or Other installment — flag)
- "Loan EAST COAST CRED" → expense, → East Coast loan
- "Online Banking payment - FLEXITI FINANCI" → expense, → Flexiti (installment)
- "Online Banking payment - FAIRSTONE RF" → expense, → Other installment debt
- "Contactless Interac purchase SQ *EFTY DISHES" → expense, → Dining out
- "Contactless Interac purchase KALISIMBI SHOP" (multiple) → expense, → Groceries
- "Contactless Interac purchase WALMART STORE" / "WAL-MART #3636" → expense, → Groceries
- "Contactless Interac purchase BATH & BODY WOR" → expense, → Beauty/Personal care
- "Contactless Interac purchase TST-The Pint Ha" → expense, → Dining out
- "Contactless Interac purchase THE BITTER END" → expense, → Dining out
- "Contactless Interac purchase DURTY NELLYS IR" → expense, → Dining out
- "Contactless Interac purchase PROXI DUTCH VIL" → expense, → Snacks/Treats
- "Contactless Interac purchase HALLYCRAFT CAKE" → expense, → Dining out (or Snacks)
- "Contactless Interac purchase NSLC #2110" → expense, → Snacks/Treats (alcohol)
- "Contactless Interac purchase CASINO NOVA SCO" → expense, → Miscellaneous fun
- "NSF item fee" → fee
- "Monthly fee" → fee
- "Annual NSF Fee Rebate" → refund
- "Item returned NSF" → refund

### RBC Mastercard (rbc_credit_card.pdf, statement type: credit_card)

Expected triage:
- "PAYMENT - THANK YOU / PAIEMENT - MERCI" → transfer
- "BALANCEPROTECTOR PREMIUM" → fee
- "PURCHASE INTEREST 20.99%" → fee
- "UBER CANADA/UBERTRIP" → expense, → Transit / Public transport (or recategorize as Guilt-Free if frequent)
- "APOLLO INSURANCE" → expense, → Car & Home insurance
- "AFTERPAY AFTERPAY.COM" → expense, → Other installment debt
- "GITHUB, INC." → expense, → Other necessary subscriptions
- "IMPERIAL PFS PAYMENTS" → expense, → Car & Home insurance
- "SICKKIDS FDN" → expense, → Donations / Tithing
- "LINKEDIN*P825166703" → expense, → LinkedIn subscription
- "RAILWAY" → expense, → Other necessary subscriptions (or Business funding)
- "T LEADSEEDER BY BOTPOOL" → expense, → Business funding (Clarivue, ENA)

### Scotia bank (scotia-bank-09.csv, statement type: chequing)

Expected triage:
- "payroll deposit Kuda Tech" → income
- "deposit Free Interac E-Transfer" → income
- "customer transfer dr. Mb-Credit Card/Loc Pay." → transfer (this is Scotia's CC payment marker — IMPORTANT, easy to mistake for expense)
- "pos purchase Opos Uber Canada/Ubertriptoron" → expense, → Transit (or Guilt-Free)
- "pos purchase Opos Uber Canada/Ubereatstoron" → expense, → Dining out (UberEats)
- "pos purchase Opos Apple.Com/Bill 866-7" → expense, → Other necessary subscriptions
- "pos purchase Opos Audible Ca Amzn." → expense, → Streaming services
- "pos purchase Fpos The Home Depot" → expense, → Household supplies
- "correction Opos Uber Canada/..." → refund

### Scotia credit card (scotia-credit-card.csv, statement type: credit_card)

Expected triage:
- "payment from - *****04*77" → transfer
- "scotia credit card protec / Tion" → fee
- "claude ai subscription / Anthropic.Comca" → expense, → Claude subscription
- "starbucks" (multiple) → expense, → Coffee shops
- "air canada" → expense, → Travel
- "booster juice" → expense, → Dining out
- "youtube" → expense, → Streaming services
- "goodlife fitness" → expense, → Fitness/Gym
- "ls supplement world" → expense, → Beauty/Personal care
- "ls supplement world insta / Llment Enrolled" → expense, → Beauty (the installment-enrolled original charge)
- "ls supplement world" credit (-114.55, matching positive charge) → refund (the offsetting credit when installment plan kicks in — KNOWN LIMITATION: this will look like a refund even though it's an internal accounting move; manual mark-as-transfer if it matters)
- "kalisimbi shop" → expense, → Groceries
- "playstation" → expense, → Gaming
- "transunion" → expense, → Other necessary subscriptions
- "shoppers drug mart" → expense, → Medical/Dental or Beauty (depending on context)
- "puma" → expense, → Shopping
- "yul hurleys" (Dorval QC) → expense, → Travel (airport food)
- "east cup" → expense, → Coffee shops
- "vendostore Prague" → expense, → Snacks/Treats
- "bulk barn" → expense, → Groceries

---

## Step 7 — Known limitations to document in TODO.md

Add these to `TODO.md` so future-you knows what's deferred:

```
## Known limitations (v1)

- Scotia installment offset pattern: when you enroll a purchase in installments, Scotia posts the charge AND an offsetting credit, then future installments hit as smaller monthly debits. Current pipeline parses both as separate transactions (purchase + refund). The future installment debits will be categorized as new expenses, which means the same purchase gets counted twice. Manual: mark the offsetting credit as "transfer" to suppress it. Fix in v2 with a paired-transaction detector.

- Uber "correction" rows on Scotia bank: cancelled trips show as pos purchase + correction. Both will land in the review screen. Manual: mark both as "transfer" or delete. Detect-and-pair in v2.

- "Venn" autodeposits (RBC chequing): recurring $2,000-2,400 deposits with description "e-Transfer - Autodeposit Venn". Source unclear (contracting client? side business? grant?). Currently triaged as "income" but unclear which income subcategory. Manual review required until pattern is named.

- Generic "Loan payment 611.96" with no merchant name: probably car loan but could be other term loan. Categorizer will guess; user should verify.

- "Misc Payment PCF PAD W/D": PC Financial pre-authorized debit, $16.04. Could be PC Mastercard payment (transfer) or PC subscription (expense). User must specify.

- Multi-line PDF transactions: parser combines them but if a transaction has 3+ lines (e.g. CC with foreign currency), the auth code line may bleed into description. Spot-check on review.
```

---

## Step 8 — Verification before declaring done

1. `pnpm typecheck` — zero errors
2. `pnpm build` — succeeds
3. Upload `rbc_cheqing_bank.pdf` (statement type: Chequing) → confirm 60+ transactions parse, payrolls show as income, transfers to lemonade/Koho show as transfer, KALISIMBI SHOP shows as Groceries
4. Upload `rbc_credit_card.pdf` (statement type: Credit card) → confirm PAYMENT - THANK YOU shows as transfer not income, BALANCEPROTECTOR shows as fee, AFTERPAY shows as Other installment debt
5. Upload `scotia-bank-09.csv` (statement type: Chequing) → confirm "customer transfer dr." with "Mb-Credit Card/Loc Pay." shows as transfer, Uber rides categorized as Transit
6. Upload `scotia-credit-card.csv` (statement type: Credit card) → confirm "payment from -" shows as transfer, starbucks → Coffee, goodlife → Fitness/Gym
7. Open `/review` and confirm:
   - No transaction has `category_source = null` AND `triage_type = 'expense'` (would mean Stage E silently failed)
   - All "failed" cards are visually flagged red
   - Default filter shows only `triage_type = 'expense'`
   - Sort defaults to confidence ASC

---

When this is green, run a real month through it. Expect ~5-10% miscategorization initially — that's normal. Approving correct ones builds merchant_rules, which makes the next upload cheaper (no LLM call for that merchant) and more accurate. By the third statement, the rules table should be doing most of the work.
