import { UploadForm } from './upload-form'

export default function UploadPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Upload Statement</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Upload a bank statement — Claude will extract all transactions automatically
        </p>
      </div>
      <UploadForm />
    </div>
  )
}
