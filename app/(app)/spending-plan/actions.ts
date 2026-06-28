'use server'

import { createClient } from '@/lib/supabase/server'

export async function updatePlanned(subcategoryId: string, amount: number): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  await supabase
    .from('subcategories')
    .update({ planned_monthly: amount })
    .eq('id', subcategoryId)
    .eq('user_id', user.id)
}

export async function updateAllocation(
  field: 'fixed_costs_pct' | 'investments_pct' | 'savings_pct' | 'guilt_free_pct',
  pct: number,
): Promise<void> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  await supabase
    .from('budget_settings')
    .update({ [field]: pct, updated_at: new Date().toISOString() })
    .eq('user_id', user.id)
}
