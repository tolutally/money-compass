import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { SignOutButton } from '@/components/sign-out-button'

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
          <nav className="flex items-center gap-4 text-sm overflow-x-auto scrollbar-none shrink-0">
            <span className="font-semibold whitespace-nowrap">Money Compass</span>
            <Link href="/dashboard" className="text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap">
              Dashboard
            </Link>
            <Link href="/spending-plan" className="text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap">
              Plan
            </Link>
            <Link href="/tracker" className="text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap">
              Tracker
            </Link>
            <Link href="/upload" className="text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap">
              Upload
            </Link>
            <Link href="/review" className="text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap">
              Review
            </Link>
            <Link href="/settings" className="text-muted-foreground hover:text-foreground transition-colors whitespace-nowrap">
              Settings
            </Link>
          </nav>
          <SignOutButton />
        </div>
      </header>
      <div className="flex-1 max-w-5xl mx-auto w-full px-4 py-8">
        {children}
      </div>
    </div>
  )
}
