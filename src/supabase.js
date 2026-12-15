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

// ---- Recuperação de senha ----
// O link de recuperação do Supabase chega com `#access_token=...&type=recovery`
// na URL. O cliente Supabase lê esse hash e dispara o evento
// PASSWORD_RECOVERY — mas esse evento pode disparar antes de qualquer
// componente assinar onAuthStateChange, e a sessão já fica gravada.
// Por isso marcamos a recuperação num sinal persistente (sessionStorage)
// no momento em que a página carrega, ANTES de o cliente ser criado, para
// o App nunca confundir uma sessão de recuperação com um login normal.
// O sinal só é limpo quando a nova senha é salva (updatePassword) ou quando
// o usuário abandona a recuperação e sai.
const RECOVERY_KEY = 'ritmo-password-recovery'

export function isPasswordRecoveryPending() {
  try { return sessionStorage.getItem(RECOVERY_KEY) === '1' } catch { return false }
}

export function markPasswordRecovery() {
  try { sessionStorage.setItem(RECOVERY_KEY, '1') } catch { /* sem armazenamento */ }
}

export function clearPasswordRecovery() {
  try { sessionStorage.removeItem(RECOVERY_KEY) } catch { /* sem armazenamento */ }
}

// Detecção na carga da página: roda na importação deste módulo, antes de
// getSupabase() criar o cliente (que lê e pode limpar o hash da URL).
try {
  if (typeof window !== 'undefined') {
    const hash = new URLSearchParams(window.location.hash.slice(1))
    if (hash.get('type') === 'recovery' && hash.get('access_token')) {
      markPasswordRecovery()
    }
  }
} catch { /* URL inválida: ignora */ }
