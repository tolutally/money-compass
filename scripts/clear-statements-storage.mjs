// One-off cleanup: empties the "statements" Storage bucket via the Storage API,
// since Supabase blocks direct deletes on storage.objects from SQL.
// Run with: node --env-file=.env.local scripts/clear-statements-storage.mjs
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!url || !serviceKey) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in the environment.')
  process.exit(1)
}

const supabase = createClient(url, serviceKey)
const BUCKET = 'statements'

async function clearFolder(prefix = '') {
  const { data, error } = await supabase.storage.from(BUCKET).list(prefix, { limit: 1000 })
  if (error) throw error

  for (const entry of data ?? []) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.id === null) {
      await clearFolder(path) // pseudo-entry with no id = folder
    } else {
      const { error: removeError } = await supabase.storage.from(BUCKET).remove([path])
      if (removeError) throw removeError
      console.log(`Deleted ${path}`)
    }
  }
}

await clearFolder()
console.log('Done.')
