type Subcat = { id: string; name: string }

export function buildSubcategoryPrompt(opts: {
  bucket: string
  subcategories: Subcat[]
  transactions: Array<{ index: number; description: string; amount: number }>
}) {
  const { bucket, subcategories, transactions } = opts

  const subcatLines = subcategories
    .map((s) => `${s.id} :: ${s.name}${EXAMPLES[s.name] ? ` — examples: ${EXAMPLES[s.name]}` : ''}`)
    .join('\n')

  const txnLines = transactions
    .map((t) => `[${t.index}] ${t.description} | ${t.amount.toFixed(2)}`)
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
  'Household supplies': 'Canadian Tire non-tool, Dollarama, Home Depot non-tool, IKEA basics, The Home Depot, Lowe\'s',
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
  'Coffee shops': 'Starbucks, Tim Hortons, Second Cup, Aroma, Balzac\'s, local coffee shops, STARBUCKS',
  'Snacks / Treats': 'convenience store, 7-Eleven, Mac\'s, Circle K, vending machine, Proxi, PROXI DUTCH VIL, vendostore, NSLC (alcohol), Casino Nova Scotia',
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
