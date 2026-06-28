/** Find the first merchant rule whose pattern is a substring of the description. */
export function matchRule<T extends { pattern: string }>(
  description: string,
  rules: T[],
): T | undefined {
  const lower = description.toLowerCase()
  return rules.find((r) => r.pattern && lower.includes(r.pattern.toLowerCase()))
}
