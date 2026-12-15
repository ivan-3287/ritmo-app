// Date helpers — all day logic on local YYYY-MM-DD dates (America/Sao_Paulo).
export const TZ = 'America/Sao_Paulo'

export function todayStr(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(date)
}

export function addDaysStr(dateStr, days) {
  const d = new Date(dateStr + 'T12:00:00')
  d.setDate(d.getDate() + days)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// 0 = Sunday … 6 = Saturday, from a YYYY-MM-DD string.
export function weekdayOf(dateStr) {
  return new Date(dateStr + 'T12:00:00').getDay()
}

export function longDateStr(date = new Date()) {
  // Sem o ano: "terça-feira, 15 de dezembro" cabe numa linha no topo do
  // Início em 360px, entre o avatar e o sino. O ano é óbvio no contexto.
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long'
  }).format(date)
}

export function shortDateStr(dateStr) {
  if (!dateStr) return ''
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' })
    .format(new Date(y, m - 1, d))
}

export function dueLabel(dateStr, today) {
  if (!dateStr) return 'Sem data'
  if (dateStr === today) return 'Hoje'
  if (dateStr === addDaysStr(today, 1)) return 'Amanhã'
  if (dateStr === addDaysStr(today, -1)) return 'Ontem'
  return shortDateStr(dateStr)
}

export function isOverdue(task, today) {
  return !task.done && task.due_date && task.due_date < today
}

export function parseWeekdays(raw) {
  try {
    const arr = JSON.parse(raw || '[0,1,2,3,4,5,6]')
    return Array.isArray(arr) ? arr : [0, 1, 2, 3, 4, 5, 6]
  } catch {
    return [0, 1, 2, 3, 4, 5, 6]
  }
}

export function frequencyLabel(weekdays) {
  if (weekdays.length === 7) return 'Todos os dias'
  return `${weekdays.length}x por semana`
}

// ---- Repetição de hábito ----
// repeat_type: 'weekdays' (dias da semana, campo weekdays) ou 'every'
// (a cada N dias, a partir de repeat_start, que por omissão é a data de
// criação). Linhas antigas não têm esses campos: comportam-se como antes.
export function habitRepeat(habit) {
  const type = habit.repeat_type === 'every' ? 'every' : 'weekdays'
  const interval = Math.max(1, Math.min(30, parseInt(habit.repeat_interval, 10) || 1))
  const start = habit.repeat_start || (habit.created_at || '').slice(0, 10) || null
  return { type, interval, weekdays: parseWeekdays(habit.weekdays), start }
}

function daysBetween(a, b) {
  return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000)
}

export function isHabitScheduled(habit, dateStr) {
  const rep = habitRepeat(habit)
  if (rep.type === 'every') {
    if (!rep.start) return true
    const diff = daysBetween(rep.start, dateStr)
    return diff >= 0 && diff % rep.interval === 0
  }
  return rep.weekdays.includes(weekdayOf(dateStr))
}

export function habitFrequencyLabel(habit) {
  const rep = habitRepeat(habit)
  if (rep.type === 'every') return rep.interval === 1 ? 'Todos os dias' : `A cada ${rep.interval} dias`
  return frequencyLabel(rep.weekdays)
}

// ---- Prioridade e categoria de tarefa ----
export const PRIORITIES = [
  { id: 'alta', label: 'Alta' },
  { id: 'media', label: 'Média' },
  { id: 'baixa', label: 'Baixa' }
]
export const CATEGORIES = ['Pessoal', 'Trabalho', 'Estudos', 'Saúde', 'Casa', 'Outra']
export const PRIORITY_ORDER = { alta: 0, media: 1, baixa: 2 }
export function priorityLabel(p) {
  return (PRIORITIES.find((x) => x.id === (p || 'media')) || PRIORITIES[1]).label
}

// ---- Subtarefas (JSON na planilha, array no app) ----
export function parseSubtasks(raw) {
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw || '[]') : (raw || [])
    return Array.isArray(arr) ? arr.filter((s) => s && s.title).map((s) => ({ id: s.id || newId(), title: String(s.title), done: Boolean(s.done) })) : []
  } catch { return [] }
}

export function isChecked(checks, habitId, dateStr) {
  return checks.some((c) => c.habit_id === habitId && c.date === dateStr)
}

// Current streak: consecutive scheduled days ending today (or yesterday if
// today is scheduled but not yet checked). Computed on read, never stored.
export function currentStreak(habit, checks, today) {
  let streak = 0
  let cursor = today
  // If today is scheduled but unchecked, the streak may still be alive from
  // yesterday — start counting from yesterday without breaking it.
  if (isHabitScheduled(habit, cursor) && !isChecked(checks, habit.id, cursor)) {
    cursor = addDaysStr(cursor, -1)
  }
  for (let i = 0; i < 366; i++) {
    if (!isHabitScheduled(habit, cursor)) { cursor = addDaysStr(cursor, -1); continue }
    if (isChecked(checks, habit.id, cursor)) { streak += 1; cursor = addDaysStr(cursor, -1) }
    else break
  }
  return streak
}

export function bestStreak(habit, checks) {
  const dates = [...new Set(checks.filter((c) => c.habit_id === habit.id).map((c) => c.date))].sort()
  if (!dates.length) return 0
  let best = 0
  let run = 0
  let prev = null
  for (const date of dates) {
    if (prev === null) { run = 1 }
    else {
      // Count scheduled days strictly between prev and date; the run
      // continues only if every scheduled day in between was checked.
      let ok = true
      let cursor = addDaysStr(prev, 1)
      while (cursor < date) {
        if (isHabitScheduled(habit, cursor)) { ok = false; break }
        cursor = addDaysStr(cursor, 1)
      }
      run = ok ? run + 1 : 1
    }
    best = Math.max(best, run)
    prev = date
  }
  return best
}

export function checksInLastDays(checks, habitId, days, today) {
  const from = addDaysStr(today, -(days - 1))
  return checks.filter((c) => c.habit_id === habitId && c.date >= from && c.date <= today).length
}

export function newId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export function sortTasks(tasks) {
  return [...tasks].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1
    const pa = PRIORITY_ORDER[a.priority || 'media'] ?? 1
    const pb = PRIORITY_ORDER[b.priority || 'media'] ?? 1
    if (pa !== pb) return pa - pb
    if (!a.due_date && !b.due_date) return (b.created_at || '').localeCompare(a.created_at || '')
    if (!a.due_date) return 1
    if (!b.due_date) return -1
    if (a.due_date !== b.due_date) return a.due_date.localeCompare(b.due_date)
    return (b.created_at || '').localeCompare(a.created_at || '')
  })
}
