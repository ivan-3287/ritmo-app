// Frontend data layer.
// Tries the Vercel serverless API (Google Sheets). When the API reports
// not configured (501 {configured:false}), falls back transparently to
// localStorage so the app works immediately on the device.
// Quando há login real (Supabase), o access_token vai no header
// Authorization e o armazenamento local passa a ser por usuário.
import { newId } from './lib.js'

const LOCAL_KEY_BASE = 'ritmo-local-v1'

let configured = false
let authToken = null
let authUserId = null

export function isSheetsConfigured() { return configured }

// Chamado pelo App quando o usuário entra/sai. Sem login, userId é null
// e o comportamento local de antes é mantido.
export function setAuthContext({ userId, token } = {}) {
  authUserId = userId || null
  authToken = token || null
}

function localKey() {
  return authUserId ? `${LOCAL_KEY_BASE}-${authUserId}` : LOCAL_KEY_BASE
}

function loadLocal() {
  try {
    const raw = localStorage.getItem(localKey())
    if (!raw) return { tasks: [], habits: [], checks: [] }
    const parsed = JSON.parse(raw)
    return {
      tasks: parsed.tasks || [],
      habits: parsed.habits || [],
      checks: parsed.checks || []
    }
  } catch {
    return { tasks: [], habits: [], checks: [] }
  }
}

function saveLocal(data) {
  try { localStorage.setItem(localKey(), JSON.stringify(data)) } catch { /* storage full/blocked */ }
}

async function apiJson(path, options) {
  const res = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...(options?.headers || {})
    }
  })
  const body = await res.json().catch(() => ({}))
  if (res.status === 401) {
    const err = new Error(body.error || 'Login necessário')
    err.unauthorized = true
    throw err
  }
  if (res.status === 501 && body.configured === false) {
    configured = false
    const err = new Error('not-configured')
    err.notConfigured = true
    throw err
  }
  if (!res.ok) throw new Error(body.error || `Erro ${res.status}`)
  return body
}

export async function loadAll() {
  try {
    const data = await apiJson('/api/data')
    configured = data.configured !== false
    return { tasks: data.tasks || [], habits: data.habits || [], checks: data.checks || [], configured }
  } catch (e) {
    if (e.unauthorized) {
      configured = false
      return { tasks: [], habits: [], checks: [], configured: true, unauthorized: true, offline: false }
    }
    if (e.notConfigured) {
      configured = false
      return { ...loadLocal(), configured: false, offline: false }
    }
    // Erro de rede: mostra os dados locais, mas avisa que está offline —
    // antes o app mostrava os dados do aparelho em silêncio, como se
    // estivessem sincronizados.
    configured = false
    return { ...loadLocal(), configured: false, offline: true }
  }
}

async function mutateLocal(fn) {
  const data = loadLocal()
  const next = fn(data)
  saveLocal(next)
  return next
}

// ---- Tasks ----
export async function createTask({ title, notes, due_date, priority, category, subtasks }) {
  const now = new Date().toISOString()
  const task = { id: newId(), title, notes: notes || '', due_date: due_date || null, done: false, done_at: null, created_at: now, priority: priority || 'media', category: category || '', subtasks: subtasks || [] }
  if (configured) { await apiJson('/api/tasks', { method: 'POST', body: JSON.stringify(task) }); return task }
  await mutateLocal((d) => ({ ...d, tasks: [...d.tasks, task] }))
  return task
}

export async function updateTask(id, patch) {
  if (configured) { await apiJson('/api/tasks', { method: 'PATCH', body: JSON.stringify({ id, ...patch }) }); return }
  await mutateLocal((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) }))
}

export async function deleteTask(id) {
  if (configured) { await apiJson(`/api/tasks?id=${encodeURIComponent(id)}`, { method: 'DELETE' }); return }
  await mutateLocal((d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== id) }))
}

export async function toggleTask(task, doneDate) {
  const now = doneDate
    ? new Date(`${doneDate}T12:00:00`).toISOString()
    : new Date().toISOString()
  const patch = task.done
    ? { done: false, done_at: null }
    : { done: true, done_at: now }
  await updateTask(task.id, patch)
  return { ...task, ...patch }
}

// ---- Habits ----
export async function createHabit({ name, weekdays, repeat_type, repeat_interval, repeat_start }) {
  const now = new Date().toISOString()
  const habit = { id: newId(), name, weekdays: JSON.stringify(weekdays), created_at: now, repeat_type: repeat_type || 'weekdays', repeat_interval: repeat_interval || 1, repeat_start: repeat_start || now.slice(0, 10) }
  if (configured) { await apiJson('/api/habits', { method: 'POST', body: JSON.stringify(habit) }); return habit }
  await mutateLocal((d) => ({ ...d, habits: [...d.habits, habit] }))
  return habit
}

export async function updateHabit(id, patch) {
  if (configured) { await apiJson('/api/habits', { method: 'PATCH', body: JSON.stringify({ id, ...patch }) }); return }
  await mutateLocal((d) => ({ ...d, habits: d.habits.map((h) => (h.id === id ? { ...h, ...patch } : h)) }))
}

export async function deleteHabit(id) {
  if (configured) { await apiJson(`/api/habits?id=${encodeURIComponent(id)}`, { method: 'DELETE' }); return }
  await mutateLocal((d) => ({
    ...d,
    habits: d.habits.filter((h) => h.id !== id),
    checks: d.checks.filter((c) => c.habit_id !== id)
  }))
}

// ---- Check-ins ----
export async function toggleCheck(habitId, date) {
  if (configured) {
    const res = await apiJson('/api/checks', { method: 'POST', body: JSON.stringify({ habit_id: habitId, date }) })
    return res.checked
  }
  let checked = false
  await mutateLocal((d) => {
    const exists = d.checks.some((c) => c.habit_id === habitId && c.date === date)
    checked = !exists
    return {
      ...d,
      checks: exists
        ? d.checks.filter((c) => !(c.habit_id === habitId && c.date === date))
        : [...d.checks, { id: newId(), habit_id: habitId, date, created_at: new Date().toISOString() }]
    }
  })
  return checked
}
