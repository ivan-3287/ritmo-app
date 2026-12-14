// Serviço de autenticação real (Supabase Auth).
// Cobre: criar conta, entrar com e-mail/senha, entrar com Google,
// redefinir senha por e-mail (link) e sair. Senhas nunca passam pela
// Planilha nem pelo código do Ritmo: ficam criptografadas no Supabase.
// Quando o Supabase não está configurado, cada função devolve
// { notConfigured: true } e o App usa a entrada local de antes.
import { getSupabase, supabaseConfigured } from './supabase.js'

export { supabaseConfigured }

function ptError(err) {
  const m = (err?.message || '').toLowerCase()
  if (m.includes('invalid login credentials')) return 'E-mail ou senha incorretos.'
  if (m.includes('user already registered') || m.includes('already registered'))
    return 'Já existe uma conta com este e-mail. Tente entrar.'
  if (m.includes('password should be at least')) return 'A senha precisa ter ao menos 6 caracteres.'
  if (m.includes('invalid email') || m.includes('unable to validate email'))
    return 'Digite um e-mail válido.'
  if (m.includes('email not confirmed')) return 'Confirme seu e-mail antes de entrar. Enviamos um link de confirmação.'
  if (m.includes('expired') || m.includes('invalid') && m.includes('token'))
    return 'Este link expirou. Peça um novo link de recuperação.'
  if (m.includes('same password')) return 'A nova senha precisa ser diferente da atual.'
  return err?.message || 'Não foi possível completar. Tente novamente.'
}

function toUser(user) {
  if (!user) return null
  return {
    id: user.id,
    email: user.email || '',
    name: user.user_metadata?.name || user.user_metadata?.full_name || ''
  }
}

export async function getSessionUser() {
  const sb = getSupabase()
  if (!sb) return { user: null, notConfigured: true }
  const { data, error } = await sb.auth.getSession()
  if (error) return { user: null, error: ptError(error) }
  return { user: toUser(data.session?.user), session: data.session || null }
}

export async function getAccessToken() {
  const sb = getSupabase()
  if (!sb) return null
  const { data } = await sb.auth.getSession()
  return data.session?.access_token || null
}

export function onAuthChange(cb) {
  const sb = getSupabase()
  if (!sb) return () => {}
  const { data } = sb.auth.onAuthStateChange((event, session) => {
    cb(event, toUser(session?.user), session || null)
  })
  return () => data.subscription.unsubscribe()
}

export async function signUp({ name, email, password }) {
  const sb = getSupabase()
  if (!sb) return { notConfigured: true }
  const { data, error } = await sb.auth.signUp({
    email,
    password,
    options: {
      data: { name },
      emailRedirectTo: window.location.origin
    }
  })
  if (error) return { error: ptError(error) }
  // Com confirmação de e-mail ligada, não há sessão ainda: o usuário precisa
  // clicar no link enviado. Com ela desligada, a sessão já vem pronta.
  return { user: toUser(data.user), session: data.session || null, needsConfirmation: !data.session }
}

export async function signIn({ email, password }) {
  const sb = getSupabase()
  if (!sb) return { notConfigured: true }
  const { data, error } = await sb.auth.signInWithPassword({ email, password })
  if (error) return { error: ptError(error) }
  return { user: toUser(data.user), session: data.session || null }
}

export async function signInWithGoogle() {
  const sb = getSupabase()
  if (!sb) return { notConfigured: true }
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin }
  })
  if (error) return { error: ptError(error) }
  return { redirecting: true }
}

export async function sendPasswordReset(email) {
  const sb = getSupabase()
  if (!sb) return { notConfigured: true }
  const { error } = await sb.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin
  })
  if (error) return { error: ptError(error) }
  return { ok: true }
}

export async function updatePassword(password) {
  const sb = getSupabase()
  if (!sb) return { notConfigured: true }
  const { data, error } = await sb.auth.updateUser({ password })
  if (error) return { error: ptError(error) }
  return { user: toUser(data.user) }
}

export async function signOut() {
  const sb = getSupabase()
  if (sb) await sb.auth.signOut()
  return { ok: true }
}
