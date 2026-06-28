export function buildCategorizePrompt(
  subcategories: { id: string; name: string; bucket: string }[],
  transactions: { index: number; description: string; amount: number }[],
): string {
  const subcatList = subcategories.map((s) => `${s.id}: ${s.bucket} > ${s.name}`).join('\n')
  const txList = transactions
    .map((t) => `[${t.index}] ${t.description} | ${t.amount}`)
    .join('\n')

  return `You are a personal finance transaction categorizer for a Canadian user.

Subcategories available (id: bucket > name):
${subcatList}

Transactions to categorize ([index] description | amount):
${txList}

Return ONLY a valid JSON array — no explanation, no markdown, no code fences. One object per transaction:
[{"index": 0, "subcategory_id": "the-uuid-here", "confidence": 0.95}]

confidence rules:
- >0.9 only when you are very certain (e.g. Netflix → Streaming, rent payment → Rent/Mortgage)
- 0.7-0.9 for reasonable guesses
- <0.7 when genuinely unsure or the description is ambiguous
- Use "Miscellaneous" or the closest bucket's misc subcategory for truly uncategorizable transactions`
}
