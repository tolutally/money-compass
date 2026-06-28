'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

export async function updateIncome(
  _prevState: string | null,
  formData: FormData,
): Promise<string | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return 'Not authenticated'

  const value = parseFloat(formData.get('net_monthly_income') as string)
  if (isNaN(value) || value < 0) return 'Enter a valid income amount'

  const { error } = await supabase
    .from('budget_settings')
    .update({ net_monthly_income: value, updated_at: new Date().toISOString() })
    .eq('user_id', user.id)

  if (error) return error.message

  revalidatePath('/settings')
  return null
}
