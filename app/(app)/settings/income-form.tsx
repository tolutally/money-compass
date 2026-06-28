'use client'

import { useActionState, useState } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { updateIncome } from './actions'

export function IncomeForm({ currentNetIncome }: { currentNetIncome: number }) {
  const [error, formAction, pending] = useActionState(updateIncome, null)
  const [value, setValue] = useState(currentNetIncome)

  return (
    <form action={formAction} className="flex items-end gap-3 max-w-sm">
      <div className="flex-1 space-y-2">
        <Label htmlFor="net_monthly_income">Net monthly income (CAD)</Label>
        <Input
          id="net_monthly_income"
          name="net_monthly_income"
          type="number"
          step="0.01"
          min="0"
          value={value}
          onChange={(e) => setValue(e.target.valueAsNumber)}
          required
        />
      </div>
      <div className="pb-0.5 space-y-1">
        {error && <p className="text-xs text-destructive">{error}</p>}
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </form>
  )
}
