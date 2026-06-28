import * as XLSX from 'xlsx'

/** Extract all sheets as a single plain-text table for the LLM prompt */
export function extractXlsxText(buffer: Buffer): string {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true })
  const parts: string[] = []

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName]
    const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false })
    if (csv.trim()) {
      parts.push(`# Sheet: ${sheetName}\n${csv}`)
    }
  }

  return parts.join('\n\n')
}
