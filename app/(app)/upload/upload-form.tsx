'use client'

import { useActionState, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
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

type PendingFile = { file: File; statementType: StatementType }

function fileKey(file: File): string {
  return `${file.name}-${file.size}-${file.lastModified}`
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
  const [files, setFiles] = useState<PendingFile[]>([])

  const addFiles = (incoming: FileList | File[]) => {
    setFiles((prev) => {
      const existingKeys = new Set(prev.map((p) => fileKey(p.file)))
      const additions = Array.from(incoming)
        .filter((f) => !existingKeys.has(fileKey(f)))
        .map((f) => ({ file: f, statementType: guessStatementType(f.name) }))
      return [...prev, ...additions]
    })
  }

  const removeFile = (key: string) => {
    setFiles((prev) => prev.filter((p) => fileKey(p.file) !== key))
  }

  const updateStatementType = (key: string, statementType: StatementType) => {
    setFiles((prev) => prev.map((p) => (fileKey(p.file) === key ? { ...p, statementType } : p)))
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    addFiles(e.dataTransfer.files)
  }

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formData = new FormData()
    for (const { file, statementType } of files) {
      formData.append('file', file)
      formData.append('statement_type', statementType)
    }
    formAction(formData)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-lg">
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
          multiple
          accept=".pdf,.csv,.xlsx,.xls"
          className="sr-only"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files)
            e.target.value = ''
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
          {files.length > 0 ? (
            <p className="text-sm font-medium">{files.length} file{files.length > 1 ? 's' : ''} selected</p>
          ) : (
            <>
              <p className="text-sm font-medium">Drop your statements here</p>
              <p className="text-xs text-muted-foreground mt-1">PDF, CSV, or Excel · max 10 MB each · drop several at once</p>
            </>
          )}
        </div>
      </div>

      {/* Selected files */}
      {files.length > 0 && (
        <div className="space-y-2">
          {files.map(({ file, statementType }) => {
            const key = fileKey(file)
            return (
              <div key={key} className="flex items-center gap-2 rounded-md border px-3 py-2">
                <span className="flex-1 truncate text-sm" title={file.name}>{file.name}</span>
                <Select
                  value={statementType}
                  onValueChange={(value) => updateStatementType(key, value as StatementType)}
                >
                  <SelectTrigger className="w-[190px] h-8 text-xs">
                    <SelectValue>{() => STATEMENT_TYPE_LABELS[statementType]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="chequing">Chequing / Savings account</SelectItem>
                    <SelectItem value="credit_card">Credit card</SelectItem>
                    <SelectItem value="investment">Investment account</SelectItem>
                    <SelectItem value="savings">Dedicated savings (PiggyVest, HISA, etc.)</SelectItem>
                  </SelectContent>
                </Select>
                <button
                  type="button"
                  onClick={() => removeFile(key)}
                  className="text-muted-foreground hover:text-destructive transition-colors"
                >
                  ✕
                </button>
              </div>
            )
          })}
        </div>
      )}

      {files.length > 1 && (
        <p className="text-xs text-muted-foreground">
          Uploading these together lets Money Compass suggest matching transfers between your own accounts.
        </p>
      )}

      {state?.error && (
        <p className="text-sm text-destructive">{state.error}</p>
      )}

      <Button type="submit" disabled={pending || files.length === 0} className="w-full">
        {pending
          ? 'Parsing with Claude…'
          : files.length > 1
            ? `Upload & Parse ${files.length} statements`
            : 'Upload & Parse'}
      </Button>
    </form>
  )
}

