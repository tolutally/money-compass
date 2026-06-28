'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

type SignUpState = { error: string | null; success: boolean }

export async function signUp(
  _prevState: SignUpState,
  formData: FormData,
): Promise<SignUpState> {
  const supabase = await createClient()

  const headersList = await headers()
  const host = headersList.get('x-forwarded-host') ?? headersList.get('host') ?? 'localhost:3000'
  const proto = headersList.get('x-forwarded-proto') ?? 'http'
  const origin = `${proto}://${host}`

  const { data, error } = await supabase.auth.signUp({
    email: formData.get('email') as string,
    password: formData.get('password') as string,
    options: { emailRedirectTo: `${origin}/auth/callback` },
  })

  if (error) return { error: error.message, success: false }

  // Email confirmation disabled — session created immediately
  if (data.session) redirect('/dashboard')

  // Email confirmation required
  return { error: null, success: true }
}
