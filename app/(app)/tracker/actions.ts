'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { monthStart, monthEnd } from '@/lib/utils/date'

export async function saveManualActual(
  subcategoryId: string,
  month: string,
  amount: number,
): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  const start = monthStart(month)
  const end = monthEnd(month)

  // Replace any existing manual entry for this subcategory+month
  await supabase
    .from('transactions')
    .delete()
    .eq('user_id', user.id)
    .eq('subcategory_id', subcategoryId)
    .eq('category_source', 'manual')
    .gte('transaction_date', start)
    .lte('transaction_date', end)

  if (amount > 0) {
    await supabase.from('transactions').insert({
      user_id: user.id,
      subcategory_id: subcategoryId,
      transaction_date: start,
      description: 'Manual entry',
      amount,
      category_source: 'manual',
      is_reviewed: true,
    })
  }

  revalidatePath('/tracker')
}
