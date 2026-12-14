// Verificação do token Supabase nas funções serverless (api/*).
// O cliente envia o access_token do Supabase no header Authorization.
// Aqui o token é validado chamando supabase.auth.getUser(token): só um
// token válido devolve o id do usuário, que vira o dono (user_id) das
// linhas na Planilha. Nenhuma senha passa por aqui.
//
// Quando SUPABASE_URL / SUPABASE_ANON_KEY não estão configuradas na Vercel,
// a verificação fica desligada (enforced: false) e as APIs mantêm o
// comportamento de antes — é o que permite o app continuar funcionando
// até o projeto Supabase existir.
import { createClient } from '@supabase/supabase-js'

export function supabaseConfigured() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY)
}

let client = null

function getClient() {
  if (!client) {
    client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY)
  }
  return client
}

// Retorna { userId, enforced } ou { userId: null, enforced: true, error }.
export async function getAuthUserId(req) {
  if (!supabaseConfigured()) return { userId: null, enforced: false }
  const header = req.headers?.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) return { userId: null, enforced: true, error: 'Login necessário' }
  try {
    const { data, error } = await getClient().auth.getUser(token)
    if (error || !data?.user) {
      return { userId: null, enforced: true, error: 'Sessão inválida. Entre novamente.' }
    }
    return { userId: data.user.id, enforced: true }
  } catch (e) {
    console.error(e)
    return { userId: null, enforced: true, error: 'Não foi possível verificar a sessão.' }
  }
}

export function unauthorized(res, message) {
  return res.status(401).json({ error: message || 'Login necessário' })
}

// Linhas antigas, criadas antes do login existir, não têm user_id.
// Elas continuam visíveis para o usuário autenticado (janela de migração)
// e passam a carregar o user_id dele na primeira edição.
export function ownsRow(rowUserId, userId, enforced) {
  if (!enforced) return true
  if (!rowUserId) return true
  return rowUserId === userId
}

export function visibleRow(rowUserId, userId, enforced) {
  if (!enforced) return true
  if (!rowUserId) return true
  return rowUserId === userId
}
