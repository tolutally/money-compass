import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { SpendingPlanClient } from './spending-plan-client'

export default async function SpendingPlanPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [{ data: settings }, { data: subcategories }] = await Promise.all([
    supabase
      .from('budget_settings')
      .select(
        'net_monthly_income, fixed_costs_pct, investments_pct, savings_pct, guilt_free_pct',
      )
      .eq('user_id', user.id)
      .single(),
    supabase
      .from('subcategories')
      .select('id, name, planned_monthly, sort_order, bucket_id')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .order('sort_order'),
  ])

  if (!settings) {
    return (
      <div className="p-8">
        No budget settings found.{' '}
        <a href="/settings" className="underline">
          Go to Settings
        </a>{' '}
        first.
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Spending Plan</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Set your allocation targets and planned amounts per category
        </p>
      </div>
      <SpendingPlanClient settings={settings} subcategories={subcategories ?? []} />
    </div>
  )
}
