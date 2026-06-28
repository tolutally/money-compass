import { extractPdfText } from './pdf'
import { parseCsv, csvToText } from './csv'
import { extractXlsxText } from './xlsx'

/** Dispatch a File to the correct extractor and return raw text for the LLM. */
export async function extractText(file: File): Promise<string> {
  const buffer = Buffer.from(await file.arrayBuffer())
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  const mime = file.type

  if (mime === 'application/pdf' || ext === 'pdf') {
    return extractPdfText(buffer)
  }
  if (mime === 'text/csv' || ext === 'csv') {
    return csvToText(parseCsv(buffer.toString('utf-8')))
  }
  if (ext === 'xlsx' || ext === 'xls' || mime.includes('spreadsheetml') || mime.includes('ms-excel')) {
    return extractXlsxText(buffer)
  }
  throw new Error(`Unsupported file type: ${file.name}`)
}
