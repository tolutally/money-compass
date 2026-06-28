export async function extractPdfText(buffer: Buffer): Promise<string> {
  const mod = await import('pdf-parse/lib/pdf-parse.js')
  const parse = (mod as { default?: unknown }).default ?? mod
  const pdfParse = parse as (data: Buffer) => Promise<{ text: string }>

  const result = await pdfParse(buffer)
  return result.text
}
