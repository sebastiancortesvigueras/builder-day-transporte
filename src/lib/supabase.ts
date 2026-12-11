import { createClient } from '@supabase/supabase-js'

// La llave "publishable" es pública por diseño: la protegen las políticas RLS.
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_KEY as string,
)

/** Sesión anónima para poder reportar sin cuenta. */
export async function ensureSession() {
  const { data } = await supabase.auth.getSession()
  if (data.session) return data.session
  const { data: signed, error } = await supabase.auth.signInAnonymously()
  if (error) throw error
  return signed.session
}
