import Papa from 'papaparse'

export type RawRow = Record<string, string>

export function parseCsv(text: string): RawRow[] {
  const result = Papa.parse<RawRow>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  })
  return result.data
}

/** Convert a parsed CSV into a plain text table for the LLM prompt */
export function csvToText(rows: RawRow[]): string {
  if (rows.length === 0) return ''
  const headers = Object.keys(rows[0])
  const lines = [headers.join('\t')]
  for (const row of rows) {
    lines.push(headers.map((h) => row[h] ?? '').join('\t'))
  }
  return lines.join('\n')
}
