import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { formatCAD } from '@/lib/utils/currency'
import { IncomeForm } from './income-form'

type Subcategory = {
  id: string
  name: string
  planned_monthly: number
  sort_order: number
  bucket_id: number
  buckets: { name: string; sort_order: number } | null
}

export default async function SettingsPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [{ data: settings }, { data: subcategories }] = await Promise.all([
    supabase
      .from('budget_settings')
      .select('net_monthly_income')
      .eq('user_id', user.id)
      .single(),
    supabase
      .from('subcategories')
      .select('id, name, planned_monthly, sort_order, bucket_id, buckets(name, sort_order)')
      .eq('user_id', user.id)
      .eq('is_active', true)
      .order('sort_order'),
  ])

  // Group by bucket, preserving bucket sort_order
  const bucketMap = new Map<number, { name: string; sortOrder: number; rows: Subcategory[] }>()
  for (const sub of (subcategories ?? []) as unknown as Subcategory[]) {
    if (!bucketMap.has(sub.bucket_id)) {
      bucketMap.set(sub.bucket_id, {
        name: sub.buckets?.name ?? 'Unknown',
        sortOrder: sub.buckets?.sort_order ?? 99,
        rows: [],
      })
    }
    bucketMap.get(sub.bucket_id)!.rows.push(sub)
  }
  const buckets = [...bucketMap.values()].sort((a, b) => a.sortOrder - b.sortOrder)

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Your income and spending categories
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-base font-medium">Monthly Income</h2>
        <IncomeForm key={settings?.net_monthly_income} currentNetIncome={settings?.net_monthly_income ?? 0} />
      </section>

      <section className="space-y-4">
        <h2 className="text-base font-medium">
          Subcategories{' '}
          <span className="text-muted-foreground font-normal text-sm">
            ({subcategories?.length ?? 0})
          </span>
        </h2>

        {buckets.map((bucket) => (
          <div key={bucket.name} className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {bucket.name}
            </p>
            <div className="rounded-md border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40">
                    <th className="px-4 py-2 text-left font-medium">Category</th>
                    <th className="px-4 py-2 text-right font-medium">Planned / mo</th>
                  </tr>
                </thead>
                <tbody>
                  {bucket.rows.map((row, i) => (
                    <tr key={row.id} className={i < bucket.rows.length - 1 ? 'border-b' : ''}>
                      <td className="px-4 py-2">{row.name}</td>
                      <td className="px-4 py-2 text-right tabular-nums text-muted-foreground">
                        {formatCAD(row.planned_monthly)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </section>
    </div>
  )
}
