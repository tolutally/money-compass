'use client'

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts'

export type MonthlyBucketRow = {
  label: string
  'Fixed Costs': number
  Investments: number
  'Savings Goals': number
  'Guilt-Free Spending': number
}

const COLORS: Record<string, string> = {
  'Fixed Costs': '#94a3b8',
  Investments: '#34d399',
  'Savings Goals': '#60a5fa',
  'Guilt-Free Spending': '#f472b6',
}

const BUCKETS = ['Fixed Costs', 'Investments', 'Savings Goals', 'Guilt-Free Spending'] as const

function fmt(v: number) {
  return `$${Math.round(v).toLocaleString('en-CA')}`
}

export function SpendingBarChart({ data }: { data: MonthlyBucketRow[] }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
        <YAxis tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} width={44} />
        <Tooltip formatter={(value) => fmt(Number(value))} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        {BUCKETS.map((b) => (
          <Bar key={b} dataKey={b} stackId="a" fill={COLORS[b]} radius={b === 'Guilt-Free Spending' ? [3, 3, 0, 0] : undefined} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  )
}
