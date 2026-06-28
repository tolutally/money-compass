export default function UploadLoading() {
  return (
    <div className="space-y-6 animate-pulse max-w-lg">
      <div className="space-y-2">
        <div className="h-7 w-48 rounded bg-muted" />
        <div className="h-4 w-72 rounded bg-muted" />
      </div>
      <div className="rounded-xl border-2 border-dashed h-48 bg-muted/40" />
      <div className="h-10 rounded-lg bg-muted" />
    </div>
  )
}
