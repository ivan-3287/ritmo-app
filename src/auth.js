// Serviço de autenticação real (Supabase Auth).
// Cobre: criar conta, entrar com e-mail/senha, entrar com Google,
// redefinir senha por e-mail (link) e sair. Senhas nunca passam pela
// Planilha nem pelo código do Ritmo: ficam criptografadas no Supabase.
// Quando o Supabase não está configurado, cada função devolve
// { notConfigured: true } e o App usa a entrada local de antes.
import { getSupabase, supabaseConfigured, markPasswordRecovery, clearPasswordRecovery, markResetRequested, clearResetRequested } from './supabase.js'

// Reexportado para o App: o sinal de recuperação pendente.
export { isPasswordRecoveryPending, clearPasswordRecovery } from './supabase.js'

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
    name: user.user_metadata?.name || user.user_metadata?.full_name || '',
    phone: user.user_metadata?.phone || '',
    avatar_url: user.user_metadata?.avatar_url || user.user_metadata?.picture || ''
  }
}

// Nome e telefone do perfil: ficam no perfil do Supabase (user_metadata)
// e também numa cópia local no aparelho, como a foto — se a gravação no
// Supabase falhar, os dados locais continuam valendo e nunca se perdem.
const PROFILE_KEY = 'ritmo-profile-v1'
export function localProfile(userId) {
  try {
    const raw = localStorage.getItem(`${PROFILE_KEY}-${userId || 'anon'}`)
    return raw ? JSON.parse(raw) : {}
  } catch { return {} }
}
export function profileFor(user) {
  if (!user) return user
  const local = localProfile(user.id)
  return { ...user, name: local.name || user.name || '', phone: local.phone || user.phone || '' }
}
export async function updateProfile({ name, phone }) {
  const { user } = await getSessionUser()
  const id = user?.id || 'anon'
  const clean = { name: (name || '').trim(), phone: (phone || '').trim() }
  try { localStorage.setItem(`${PROFILE_KEY}-${id}`, JSON.stringify(clean)) } catch { /* sem armazenamento */ }
  const sb = getSupabase()
  if (!sb) return { ok: true, localOnly: true }
  const { data, error } = await sb.auth.updateUser({ data: clean })
  if (error) return { ok: true, localOnly: true }
  return { user: toUser(data.user) }
}

// Foto de perfil: a imagem é redimensionada no aparelho (256px, JPEG) e
// guardada no aparelho; tenta também salvar no perfil do Supabase
// (user_metadata.avatar_url) para aparecer noutro aparelho, mas se isso
// falhar a foto local continua valendo — nunca bloqueia a troca de foto.
const AVATAR_KEY = 'ritmo-avatar-v1'
export function localAvatarUrl(userId) {
  try { return localStorage.getItem(`${AVATAR_KEY}-${userId || 'anon'}`) || '' } catch { return '' }
}
export function avatarUrlFor(user) {
  if (!user) return ''
  return localAvatarUrl(user.id) || user.avatar_url || ''
}
export async function updateAvatar(dataUrl) {
  try { localStorage.setItem(`${AVATAR_KEY}-${(await getSessionUser()).user?.id || 'anon'}`, dataUrl) } catch { /* sem armazenamento */ }
  const sb = getSupabase()
  if (!sb) return { ok: true, localOnly: true }
  const { error } = await sb.auth.updateUser({ data: { avatar_url: dataUrl } })
  if (error) return { ok: true, localOnly: true }
  return { ok: true }
}
export async function removeAvatar() {
  const { user } = await getSessionUser()
  try { localStorage.removeItem(`${AVATAR_KEY}-${user?.id || 'anon'}`) } catch { /* sem armazenamento */ }
  const sb = getSupabase()
  if (sb) await sb.auth.updateUser({ data: { avatar_url: '' } }).catch(() => {})
  return { ok: true }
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
    // O evento de recuperação pode ser o único sinal de que a sessão atual
    // veio do link de redefinir senha (ex.: fluxo PKCE, com ?code= na URL).
    // Marca o sinal persistente para o App não entrar direto no app.
    if (event === 'PASSWORD_RECOVERY') markPasswordRecovery()
    if (event === 'SIGNED_OUT') clearPasswordRecovery()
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
  clearResetRequested()
  const { data, error } = await sb.auth.signInWithPassword({ email, password })
  if (error) return { error: ptError(error) }
  return { user: toUser(data.user), session: data.session || null }
}

export async function signInWithGoogle() {
  const sb = getSupabase()
  if (!sb) return { notConfigured: true }
  clearResetRequested()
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
  // Marca o pedido neste navegador: se o link voltar com `?code=` (fluxo
  // PKCE), é assim que o app distingue a recuperação do login com Google.
  // O redirectTo continua sendo a origem (já cadastrada no Supabase); o
  // fluxo implícito faz o link voltar com `#type=recovery` no hash.
  markResetRequested()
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
  // Senha nova salva: a recuperação terminou, então o usuário pode entrar.
  clearPasswordRecovery()
  clearResetRequested()
  return { user: toUser(data.user) }
}

// Aplica um link de recuperação colado pelo usuário (caso do APK WebView:
// o link do e-mail abre no Chrome externo, e não dentro do app). Extrai os
// dados da URL e estabelece a sessão de recuperação no cliente do app, sem
// precisar abrir o link no navegador do app. Aceita os três formatos reais:
// 1) o link CRU do e-mail (https://<projeto>.supabase.co/auth/v1/verify?
//    token=...&type=recovery&redirect_to=...) — verificado com verifyOtp;
// 2) o link já redirecionado no fluxo PKCE (?code=...);
// 3) o link já redirecionado no fluxo implícito (#access_token=...&type=recovery).
// O formato 1 é o que o usuário realmente copia do e-mail: antes desta
// correção ele caía no erro "não encontrei os dados de recuperação", porque
// não tem nem ?code= nem hash.
export async function applyRecoveryLink(rawUrl) {
  const sb = getSupabase()
  if (!sb) return { notConfigured: true }
  let url
  try {
    url = new URL(String(rawUrl || '').trim())
  } catch {
    return { error: 'Cole o link completo recebido por e-mail.' }
  }
  const token = url.searchParams.get('token') || url.searchParams.get('token_hash')
  if (token && url.searchParams.get('type') === 'recovery') {
    const { data, error } = await sb.auth.verifyOtp({ token_hash: token, type: 'recovery' })
    if (error) return { error: ptError(error) }
    markPasswordRecovery()
    return { user: toUser(data.session?.user) }
  }
  const code = url.searchParams.get('code')
  if (code) {
    const { data, error } = await sb.auth.exchangeCodeForSession(code)
    if (error) return { error: ptError(error) }
    markPasswordRecovery()
    return { user: toUser(data.session?.user) }
  }
  const hash = new URLSearchParams(url.hash.slice(1))
  const accessToken = hash.get('access_token')
  const refreshToken = hash.get('refresh_token')
  if (hash.get('type') === 'recovery' && accessToken && refreshToken) {
    const { data, error } = await sb.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken
    })
    if (error) return { error: ptError(error) }
    markPasswordRecovery()
    return { user: toUser(data.session?.user) }
  }
  return { error: 'Não encontrei os dados de recuperação nesse link. Cole o link completo do e-mail.' }
}

export async function signOut() {
  const sb = getSupabase()
  if (sb) await sb.auth.signOut()
  clearPasswordRecovery()
  clearResetRequested()
  return { ok: true }
}
