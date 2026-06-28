'use client'

import { useActionState, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { guessStatementType, type StatementType } from '@/lib/utils/filename-hints'
import { uploadStatement } from './actions'

type State = { error: string } | null

const STATEMENT_TYPE_LABELS: Record<StatementType, string> = {
  chequing: 'Chequing / Savings account',
  credit_card: 'Credit card',
  investment: 'Investment account',
  savings: 'Dedicated savings (PiggyVest, HISA, etc.)',
}

export function UploadForm() {
  // uploadStatement redirects on success so we only ever see error states
  const [state, formAction, pending] = useActionState(
    async (_prev: State, formData: FormData): Promise<State> => {
      const result = await uploadStatement(formData)
      return result ?? null
    },
    null,
  )
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [statementType, setStatementType] = useState<StatementType>('chequing')

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files[0]
    if (file && inputRef.current) {
      const dt = new DataTransfer()
      dt.items.add(file)
      inputRef.current.files = dt.files
      setSelectedFile(file)
      setStatementType(guessStatementType(file.name))
    }
  }

  return (
    <form action={formAction} className="space-y-4 max-w-lg">
      {/* Drop zone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        className={`relative flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-10 cursor-pointer transition-colors
          ${dragOver ? 'border-ring bg-muted' : 'border-muted-foreground/30 hover:border-muted-foreground/50 hover:bg-muted/40'}`}
      >
        <input
          ref={inputRef}
          type="file"
          name="file"
          accept=".pdf,.csv,.xlsx,.xls"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0] ?? null
            setSelectedFile(file)
            if (file) setStatementType(guessStatementType(file.name))
          }}
        />
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="h-8 w-8 text-muted-foreground"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
        </svg>
        <div className="text-center">
          {selectedFile ? (
            <p className="text-sm font-medium">{selectedFile.name}</p>
          ) : (
            <>
              <p className="text-sm font-medium">Drop your statement here</p>
              <p className="text-xs text-muted-foreground mt-1">PDF, CSV, or Excel · max 10 MB</p>
            </>
          )}
        </div>
      </div>

      {/* Statement type */}
      <div className="space-y-2">
        <Label htmlFor="statement-type">Statement type</Label>
        <Select
          name="statement_type"
          value={statementType}
          onValueChange={(value) => setStatementType(value as StatementType)}
        >
          <SelectTrigger id="statement-type" className="w-full">
            <SelectValue>{(value: string) => STATEMENT_TYPE_LABELS[value as StatementType]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="chequing">Chequing / Savings account</SelectItem>
            <SelectItem value="credit_card">Credit card</SelectItem>
            <SelectItem value="investment">Investment account</SelectItem>
            <SelectItem value="savings">Dedicated savings (PiggyVest, HISA, etc.)</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Matters for how credits are interpreted. On a credit card, a credit is a payment, not income.
        </p>
      </div>

      {state?.error && (
        <p className="text-sm text-destructive">{state.error}</p>
      )}

      <Button type="submit" disabled={pending || !selectedFile} className="w-full">
        {pending ? 'Parsing with Claude…' : 'Upload & Parse'}
      </Button>
    </form>
  )
}
