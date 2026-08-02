'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

function normalizePattern(description: string): string {
  return description.trim().slice(0, 30).toLowerCase()
}

export async function approveTransaction(
  transactionId: string,
  subcategoryId: string,
): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  const { data: tx } = await supabase
    .from('transactions')
    .select('description')
    .eq('id', transactionId)
    .eq('user_id', user.id)
    .single()

  await supabase
    .from('transactions')
    .update({ is_reviewed: true, subcategory_id: subcategoryId, category_source: 'manual' })
    .eq('id', transactionId)
    .eq('user_id', user.id)

  if (tx?.description) {
    await supabase.from('merchant_rules').upsert(
      {
        user_id: user.id,
        pattern: normalizePattern(tx.description),
        subcategory_id: subcategoryId,
        last_used_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,pattern', ignoreDuplicates: false },
    )
  }

  revalidatePath('/review')
}

export async function updateCategory(
  transactionId: string,
  subcategoryId: string,
): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  await supabase
    .from('transactions')
    .update({ subcategory_id: subcategoryId })
    .eq('id', transactionId)
    .eq('user_id', user.id)
}

export async function updateIncomeType(
  transactionId: string,
  incomeType: string | null,
): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  await supabase
    .from('transactions')
    .update({ income_type: incomeType })
    .eq('id', transactionId)
    .eq('user_id', user.id)

  revalidatePath('/review')
}

export async function bulkApprove(uploadIds: string[]): Promise<{ approved: number }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  const { data: transactions } = await supabase
    .from('transactions')
    .select('id, description, subcategory_id, category_confidence, category_source')
    .in('upload_id', uploadIds)
    .eq('user_id', user.id)
    .eq('is_reviewed', false)
    .eq('is_internal_transfer', false)
    .not('subcategory_id', 'is', null)

  if (!transactions || transactions.length === 0) return { approved: 0 }

  const toApprove = transactions.filter(
    (t) =>
      t.category_source === 'rule' ||
      (t.category_confidence !== null && Number(t.category_confidence) >= 0.9),
  )

  if (toApprove.length === 0) return { approved: 0 }

  const ids = toApprove.map((t) => t.id)
  await supabase
    .from('transactions')
    .update({ is_reviewed: true, category_source: 'manual' })
    .in('id', ids)
    .eq('user_id', user.id)

  const rules = toApprove
    .filter((t) => t.description && t.subcategory_id)
    .map((t) => ({
      user_id: user.id,
      pattern: normalizePattern(t.description as string),
      subcategory_id: t.subcategory_id as string,
      last_used_at: new Date().toISOString(),
    }))

  if (rules.length > 0) {
    await supabase
      .from('merchant_rules')
      .upsert(rules, { onConflict: 'user_id,pattern', ignoreDuplicates: false })
  }

  revalidatePath('/review')
  return { approved: toApprove.length }
}

export async function markInternalTransfer(
  transactionId: string,
  value: boolean,
): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  await supabase
    .from('transactions')
    .update({
      is_internal_transfer: value,
      triage_type: value ? 'transfer' : 'expense',
    })
    .eq('id', transactionId)
    .eq('user_id', user.id)

  revalidatePath('/review')
}

export async function markTransferPair(idA: string, idB: string): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  await supabase
    .from('transactions')
    .update({ is_internal_transfer: true, triage_type: 'transfer' })
    .in('id', [idA, idB])
    .eq('user_id', user.id)

  revalidatePath('/review')
}

export async function deleteTransaction(transactionId: string): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  await supabase
    .from('transactions')
    .delete()
    .eq('id', transactionId)
    .eq('user_id', user.id)

  revalidatePath('/review')
}
