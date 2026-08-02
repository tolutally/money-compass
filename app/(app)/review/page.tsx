import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { ReviewTable } from './review-table'

type Subcategory = {
  id: string
  name: string
  bucket_id: number
  buckets: { name: string; sort_order: number } | { name: string; sort_order: number }[] | null
}

export default async function ReviewPage({
  searchParams,
}: {
  searchParams: Promise<{ upload?: string; uploads?: string }>
}) {
  const { upload: uploadId, uploads: uploadsParam } = await searchParams

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  let resolvedUploadIds = uploadsParam
    ? uploadsParam.split(',').filter(Boolean)
    : uploadId
      ? [uploadId]
      : []

  if (resolvedUploadIds.length === 0) {
    const { data: latest } = await supabase
      .from('uploads')
      .select('id')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .single()
    if (latest) resolvedUploadIds = [latest.id]
  }

  if (resolvedUploadIds.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight">Review Transactions</h1>
        <p className="text-muted-foreground text-sm">
          No uploads yet.{' '}
          <a href="/upload" className="underline">
            Upload a statement
          </a>{' '}
          to get started.
        </p>
      </div>
    )
  }

  const [{ data: uploads }, { data: transactions }, { data: subcategories }] = await Promise.all([
    supabase
      .from('uploads')
      .select('id, filename, status, transactions_count, created_at')
      .in('id', resolvedUploadIds)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false }),
    supabase
      .from('transactions')
      .select(
        'id, transaction_date, description, amount, subcategory_id, category_source, category_confidence, is_reviewed, is_internal_transfer, triage_type, upload_id, income_type',
      )
      .in('upload_id', resolvedUploadIds)
      .eq('user_id', user.id)
      .order('transaction_date', { ascending: false }),
    supabase
      .from('subcategories')
      .select('id, name, bucket_id, buckets(name, sort_order)')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .order('sort_order'),
  ])

  if (!uploads || uploads.length === 0) redirect('/upload')

  const summary =
    uploads.length === 1
      ? uploads[0].filename
      : `${uploads.length} statements: ${uploads.map((u) => u.filename).join(', ')}`

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Review Transactions</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {summary} · {transactions?.length ?? 0} transactions
          </p>
        </div>
        <a
          href="/upload"
          className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground shrink-0"
        >
          Upload another
        </a>
      </div>

      <ReviewTable
        uploadIds={resolvedUploadIds}
        transactions={transactions ?? []}
        subcategories={(subcategories ?? []) as unknown as Subcategory[]}
      />
    </div>
  )
}
