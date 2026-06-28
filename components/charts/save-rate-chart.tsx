'use client'

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
} from 'recharts'

export type SaveRateRow = {
  label: string
  actual: number | null
  target: number
}

export function SaveRateChart({ data, target }: { data: SaveRateRow[]; target: number }) {
  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
        <YAxis tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11 }} width={38} domain={[0, 'auto']} />
        <Tooltip formatter={(v) => `${Number(v).toFixed(1)}%`} />
        <ReferenceLine y={target} stroke="#94a3b8" strokeDasharray="4 2" label={{ value: `Target ${target}%`, fill: '#94a3b8', fontSize: 11 }} />
        <Line
          type="monotone"
          dataKey="actual"
          stroke="#34d399"
          strokeWidth={2}
          dot={{ r: 3 }}
          connectNulls={false}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}
