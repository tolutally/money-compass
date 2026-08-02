'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getAnthropicClient } from '@/lib/anthropic/client'
import { buildParsePrompt } from '@/lib/anthropic/prompts/parse'
import { buildTriagePrompt } from '@/lib/anthropic/prompts/triage'
import { buildBucketPrompt } from '@/lib/anthropic/prompts/bucket'
import { buildSubcategoryPrompt } from '@/lib/anthropic/prompts/subcategory'
import { triageDeterministic, isInterestCharge } from '@/lib/parsing/triage-rules'
import { extractText } from '@/lib/parsing'
import { matchRule } from '@/lib/parsing/rules'

const MODEL = 'claude-sonnet-4-6'
const PARSE_CHUNK_CHARS = 25_000
const CAT_BATCH = 25
const TRIAGE_BATCH = 50

type ParsedTxn = { date: string; description: string; amount: number }
type StatementType = 'chequing' | 'credit_card' | 'investment' | 'savings'

type SubcatRow = {
  id: string
  name: string
  bucket_id: number
  buckets: { name: string } | { name: string }[] | null
}

function bucketNameOf(s: SubcatRow): string {
  if (!s.buckets) return ''
  return Array.isArray(s.buckets) ? (s.buckets[0]?.name ?? '') : s.buckets.name
}

function getFileType(mimeType: string, fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? ''
  if (mimeType === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (mimeType === 'text/csv' || ext === 'csv') return 'csv'
  if (ext === 'xlsx' || mimeType.includes('spreadsheetml')) return 'xlsx'
  if (ext === 'xls' || mimeType.includes('ms-excel')) return 'xls'
  return ext || 'unknown'
}

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

export async function uploadStatement(formData: FormData): Promise<{ error: string } | void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'Not authenticated' }

  const files = formData.getAll('file').filter((f): f is File => f instanceof File && f.size > 0)
  const statementTypes = formData.getAll('statement_type') as string[]
  if (files.length === 0) return { error: 'No file selected' }

  const uploadIds: string[] = []
  const errors: string[] = []

  // Sequential: keeps Claude API calls from one statement colliding with another,
  // and later files can eventually reuse merchant_rules learned from earlier ones.
  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    const statementType = (statementTypes[i] ?? 'chequing') as StatementType
    const result = await processStatement(supabase, user.id, file, statementType)
    if ('error' in result) errors.push(`${file.name}: ${result.error}`)
    else uploadIds.push(result.uploadId)
  }

  if (uploadIds.length === 0) return { error: errors.join('; ') }

  redirect(`/review?uploads=${uploadIds.join(',')}`)
}

async function processStatement(
  supabase: SupabaseServerClient,
  userId: string,
  file: File,
  statementType: StatementType,
): Promise<{ uploadId: string } | { error: string }> {
  if (file.size > 10 * 1024 * 1024) return { error: 'File exceeds 10 MB limit' }

  const buffer = Buffer.from(await file.arrayBuffer())
  const fileType = getFileType(file.type, file.name)

  // 1. Store the original file in Supabase Storage
  const storagePath = `${userId}/${Date.now()}-${file.name}`
  const { error: storageErr } = await supabase.storage
    .from('statements')
    .upload(storagePath, buffer, { contentType: file.type, upsert: false })
  if (storageErr) return { error: `Storage error: ${storageErr.message}` }

  // 2. Create the uploads row
  const { data: upload, error: uploadErr } = await supabase
    .from('uploads')
    .insert({
      user_id: userId,
      filename: file.name,
      storage_path: storagePath,
      file_type: fileType,
      statement_type: statementType,
      status: 'parsing',
    })
    .select('id')
    .single()
  if (uploadErr || !upload) return { error: `DB error: ${uploadErr?.message}` }

  // Stage A: extract text
  let rawText: string
  try {
    rawText = await extractText(file)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to read file'
    await supabase.from('uploads').update({ status: 'failed', parse_error: message }).eq('id', upload.id)
    return { error: message }
  }

  // Stage B: parse (batched, statement-type-aware)
  let parsed: ParsedTxn[]
  try {
    parsed = await parseStatement(rawText, statementType)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    await supabase.from('uploads').update({ status: 'failed', parse_error: message }).eq('id', upload.id)
    return { error: `Parsing failed: ${message}` }
  }

  if (parsed.length === 0) {
    await supabase
      .from('uploads')
      .update({ status: 'failed', parse_error: 'No transactions found' })
      .eq('id', upload.id)
    return { error: 'No transactions were found in this statement.' }
  }

  // Stage C: deterministic triage first, AI only on ambiguous
  const ruleTriage = triageDeterministic(statementType, parsed)
  const ambiguous = ruleTriage.filter((r) => !r.certain).map((r) => r.index)

  let aiTriage: Record<number, string> = {}
  if (ambiguous.length > 0) {
    try {
      aiTriage = await runTriage(
        statementType,
        ambiguous.map((i) => ({ index: i, ...parsed[i] })),
      )
    } catch (err) {
      console.error('Triage AI failed; falling back to rule defaults:', err)
    }
  }
  const finalTriage = ruleTriage.map((r) => aiTriage[r.index] ?? r.triage)

  // Stage D + E: categorize expenses only
  const expenseIndices = finalTriage
    .map((t, i) => (t === 'expense' ? i : -1))
    .filter((i) => i >= 0)

  const [{ data: rules }, { data: subcats }] = await Promise.all([
    supabase.from('merchant_rules').select('id, pattern, subcategory_id').eq('user_id', userId),
    supabase
      .from('subcategories')
      .select('id, name, bucket_id, buckets(name)')
      .eq('user_id', userId)
      .eq('is_active', true),
  ])

  const subcatRows = (subcats ?? []) as unknown as SubcatRow[]

  type Cat = { subcategoryId: string | null; source: string; confidence: number | null }
  const categorizations: Record<number, Cat> = {}
  const needsAI: number[] = []

  // Route fee-triaged rows into Fixed Costs subcategories (Interest vs Fees).
  // These stay triage_type='fee' (so the debt-service lens ignores them) but get a
  // subcategory, so they count as real fixed costs instead of being dropped.
  const interestSub = subcatRows.find((s) => s.name === 'Interest')
  const feesSub = subcatRows.find((s) => s.name === 'Fees')
  for (let i = 0; i < finalTriage.length; i++) {
    if (finalTriage[i] !== 'fee') continue
    const sub = isInterestCharge(parsed[i].description) ? interestSub : feesSub
    if (sub) categorizations[i] = { subcategoryId: sub.id, source: 'rule', confidence: 1.0 }
  }

  for (const idx of expenseIndices) {
    const match = matchRule(parsed[idx].description, rules ?? [])
    if (match) {
      categorizations[idx] = { subcategoryId: match.subcategory_id, source: 'rule', confidence: 1.0 }
    } else {
      needsAI.push(idx)
    }
  }

  if (needsAI.length > 0 && subcatRows.length > 0) {
    try {
      const results = await categorizeTwoStep(
        needsAI.map((i) => ({ index: i, ...parsed[i] })),
        subcatRows,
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
    } catch (err) {
      console.error('Categorize failed:', err)
      for (const idx of needsAI) {
        categorizations[idx] = { subcategoryId: null, source: 'failed', confidence: null }
      }
    }
  }

  // Stage F: insert transactions
  const rows = parsed.map((t, i) => ({
    user_id: userId,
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
  if (insertErr) {
    await supabase
      .from('uploads')
      .update({ status: 'failed', parse_error: insertErr.message })
      .eq('id', upload.id)
    return { error: `Failed to save transactions: ${insertErr.message}` }
  }

  await supabase
    .from('uploads')
    .update({ status: 'parsed', transactions_count: rows.length })
    .eq('id', upload.id)

  return { uploadId: upload.id as string }
}

// ---------- helpers ----------

async function parseStatement(rawText: string, statementType: StatementType): Promise<ParsedTxn[]> {
  const client = getAnthropicClient()
  const chunks = chunkText(rawText, PARSE_CHUNK_CHARS)
  const all: ParsedTxn[] = []
  for (const chunk of chunks) {
    const resp = await client.messages.create({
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
  const client = getAnthropicClient()
  const out: Record<number, string> = {}
  const batches = chunkArray(txns, TRIAGE_BATCH)
  await Promise.all(
    batches.map(async (batch) => {
      const resp = await client.messages.create({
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
  subcats: SubcatRow[],
): Promise<Array<{ index: number; subcategoryId: string; confidence: number }>> {
  const client = getAnthropicClient()

  // Step 1: bucket pick
  const bucketBatches = chunkArray(txns, CAT_BATCH)
  const bucketResults: Record<number, string> = {}

  await Promise.all(
    bucketBatches.map(async (batch) => {
      const resp = await client.messages.create({
        model: MODEL,
        max_tokens: 2048,
        messages: [{ role: 'user', content: buildBucketPrompt({ transactions: batch }) }],
      })
      const arr = safeJSONParse<Array<{ index: number; bucket: string; confidence: number }>>(
        getClaudeText(resp.content),
      )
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
      const subsInBucket = subcats.filter((s) => bucketNameOf(s) === bucketName)
      if (subsInBucket.length === 0) return

      const subBatches = chunkArray(group, CAT_BATCH)
      await Promise.all(
        subBatches.map(async (sub) => {
          const resp = await client.messages.create({
            model: MODEL,
            max_tokens: 2048,
            messages: [
              {
                role: 'user',
                content: buildSubcategoryPrompt({
                  bucket: bucketName,
                  subcategories: subsInBucket.map((s) => ({ id: s.id, name: s.name })),
                  transactions: sub,
                }),
              },
            ],
          })
          const arr = safeJSONParse<Array<{ index: number; subcategory_id: string; confidence: number }>>(
            getClaudeText(resp.content),
          )
          if (Array.isArray(arr)) {
            for (const r of arr) {
              if (r.subcategory_id && subsInBucket.some((s) => s.id === r.subcategory_id)) {
                results.push({
                  index: r.index,
                  subcategoryId: r.subcategory_id,
                  confidence: clamp(r.confidence ?? 0, 0, 1),
                })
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
function getClaudeText(content: Array<{ type: string; text?: string }>): string {
  return content
    .filter((b) => b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text as string)
    .join('\n')
}
function safeJSONParse<T>(s: string): T | null {
  const cleaned = s.replace(/```json/g, '').replace(/```/g, '').trim()
  try {
    return JSON.parse(cleaned) as T
  } catch {
    return null
  }
}
function isValidParsedTxn(t: unknown): t is ParsedTxn {
  return (
    typeof t === 'object' &&
    t !== null &&
    typeof (t as ParsedTxn).date === 'string' &&
    typeof (t as ParsedTxn).description === 'string' &&
    typeof (t as ParsedTxn).amount === 'number'
  )
}
function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n))
}
