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

// Fluxo de autenticação do Supabase.
// O app usa o fluxo implícito: o link de recuperação volta para o site com
// `#access_token=...&type=recovery` no hash, e o cliente emite o evento
// PASSWORD_RECOVERY. É o fluxo que a detecção de recuperação abaixo cobre.
// Exceção: se a página JÁ abriu com `?code=` na URL (um link PKCE — por
// exemplo, um e-mail de recuperação antigo, enviado antes desta correção),
// o cliente precisa ser criado com flowType 'pkce' para conseguir trocar o
// código por sessão; com 'implicit' ele rejeitaria a URL com o erro
// "Not a valid implicit grant flow url". Por isso o flowType é escolhido
// pela URL de chegada, não fixo. O login com Google e o cadastro continuam
// no fluxo implícito (voltam com hash, nunca com ?code=), então um ?code=
// na chegada nunca é login com Google.
function flowTypeForUrl(href) {
  try {
    return new URL(href).searchParams.has('code') ? 'pkce' : 'implicit'
  } catch {
    return 'implicit'
  }
}

export function getSupabase() {
  if (!supabaseConfigured) return null
  if (!client) {
    client = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: flowTypeForUrl(window.location.href)
      }
    })
  }
  return client
}

// ---- Recuperação de senha ----
// O link de recuperação do Supabase abre o app com uma sessão de
// recuperação, mas o App pai pode ler essa sessão e entrar direto no app
// antes de qualquer tela de nova senha existir. Por isso marcamos a
// recuperação num sinal persistente (sessionStorage) no momento em que a
// página carrega, ANTES de o cliente ser criado, para o App nunca confundir
// uma sessão de recuperação com um login normal. O sinal só é limpo quando
// a nova senha é salva (updatePassword) ou quando o usuário abandona a
// recuperação e sai.
const RECOVERY_KEY = 'ritmo-password-recovery'
// Pedido de reset feito neste navegador (localStorage, com horário, válido
// por 1 hora). Serve para distinguir um `?code=` de recuperação de um
// `?code=` de outro fluxo: o `?code=` também é usado pelo login com Google
// e pela confirmação de e-mail, então um `?code=` sozinho NÃO é sinal de
// recuperação — só é, se o usuário pediu um reset há pouco neste navegador.
const RESET_REQUEST_KEY = 'ritmo-reset-requested'
const RESET_REQUEST_TTL_MS = 60 * 60 * 1000

export function isPasswordRecoveryPending() {
  try { return sessionStorage.getItem(RECOVERY_KEY) === '1' } catch { return false }
}

export function markPasswordRecovery() {
  try { sessionStorage.setItem(RECOVERY_KEY, '1') } catch { /* sem armazenamento */ }
}

export function clearPasswordRecovery() {
  try { sessionStorage.removeItem(RECOVERY_KEY) } catch { /* sem armazenamento */ }
}

export function markResetRequested() {
  try { localStorage.setItem(RESET_REQUEST_KEY, String(Date.now())) } catch { /* sem armazenamento */ }
}

export function isResetRequested() {
  try {
    const raw = localStorage.getItem(RESET_REQUEST_KEY)
    if (!raw) return false
    return Date.now() - Number(raw) < RESET_REQUEST_TTL_MS
  } catch { return false }
}

export function clearResetRequested() {
  try { localStorage.removeItem(RESET_REQUEST_KEY) } catch { /* sem armazenamento */ }
}

// Detecção da recuperação a partir da URL de chegada. Função pura (recebe a
// URL como texto) para poder ser testada fora do navegador.
// - Fluxo implícito: `#access_token=...&type=recovery` no hash.
// - Marcador explícito: `?recovery=1` na query.
// - Fluxo PKCE: `?code=...` na query, MAS só conta como recuperação se houve
//   um pedido de reset recente neste navegador (isResetRequested) — sem isso,
//   um `?code=` do login com Google ou da confirmação de e-mail daria um
//   falso positivo e mostraria a tela de nova senha sem motivo.
export function detectRecoveryFromUrl(href) {
  try {
    const u = new URL(href)
    const hash = new URLSearchParams(u.hash.slice(1))
    if (hash.get('type') === 'recovery' && hash.get('access_token')) return true
    if (u.searchParams.get('recovery') === '1') return true
    if (u.searchParams.has('code') && isResetRequested()) return true
    return false
  } catch {
    return false
  }
}

// Detecção na carga da página: roda na importação deste módulo, antes de
// getSupabase() criar o cliente (que lê e pode limpar a URL).
try {
  if (typeof window !== 'undefined' && detectRecoveryFromUrl(window.location.href)) {
    markPasswordRecovery()
  }
} catch { /* URL inválida: ignora */ }
