// Supabase Auth — cliente.
// As chaves são públicas por desenho (URL + anon key): a segurança fica nas
// regras do Supabase e na verificação do token no servidor (api/_auth.js).
// Enquanto VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY não estiverem
// configuradas (nem localmente nem na Vercel), getSupabase() devolve null e
// o app mantém o comportamento atual (entrada local, sem senha no servidor),
// para não travar o Ritmo que já funciona.
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabaseConfigured = Boolean(url && anonKey)

let client = null

export function getSupabase() {
  if (!supabaseConfigured) return null
  if (!client) {
    client = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  }
  return client
}
