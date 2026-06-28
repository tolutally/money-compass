export function buildBucketPrompt(opts: {
  transactions: Array<{ index: number; description: string; amount: number }>
}) {
  const lines = opts.transactions
    .map((t) => `[${t.index}] ${t.description} | ${t.amount.toFixed(2)}`)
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
