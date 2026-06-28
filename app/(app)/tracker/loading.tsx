export default function TrackerLoading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-7 w-24 rounded bg-muted" />
          <div className="h-4 w-48 rounded bg-muted" />
        </div>
        <div className="h-9 w-44 rounded bg-muted" />
      </div>
      {[...Array(4)].map((_, i) => (
        <div key={i} className="rounded-xl border h-40 bg-muted/40" />
      ))}
    </div>
  )
}
