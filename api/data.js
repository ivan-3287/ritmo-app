import { getSheets, isConfigured, notConfigured, SPREADSHEET_ID } from './_sheets.js'
import { getAuthUserId, unauthorized, visibleRow } from './_auth.js'

// Colunas: Tarefas A:K (id, title, notes, due_date, done, done_at, created_at, user_id, priority, category, subtasks)
// Hábitos A:H (id, name, weekdays, created_at, user_id, repeat_type, repeat_interval, repeat_start)
// Check-ins A:E (id, habit_id, date, created_at, user_id)
// Linhas antigas sem user_id continuam visíveis (migração) e são
// carimbadas com o usuário na primeira edição. Colunas novas vazias em
// linhas antigas valem os padrões do app (prioridade média, sem categoria,
// sem subtarefas, repetição por dias da semana).
import { parseSubtasks } from '../src/lib.js'

function parseTasks(rows) {
  return rows.map((r) => ({
    id: r[0] || '', title: r[1] || '', notes: r[2] || '',
    due_date: r[3] || null,
    done: r[4] === 'TRUE' || r[4] === true,
    done_at: r[5] || null, created_at: r[6] || '', user_id: r[7] || '',
    priority: r[8] || 'media', category: r[9] || '', subtasks: parseSubtasks(r[10] || '[]')
  })).filter((t) => t.id)
}

function parseHabits(rows) {
  return rows.map((r) => ({
    id: r[0] || '', name: r[1] || '',
    weekdays: r[2] || '[0,1,2,3,4,5,6]', created_at: r[3] || '', user_id: r[4] || '',
    repeat_type: r[5] || 'weekdays', repeat_interval: parseInt(r[6] || '1', 10) || 1, repeat_start: r[7] || ''
  })).filter((h) => h.id)
}

function parseChecks(rows) {
  return rows.map((r) => ({
    id: r[0] || '', habit_id: r[1] || '', date: r[2] || '', created_at: r[3] || '', user_id: r[4] || ''
  })).filter((c) => c.id)
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Método não permitido' })
  if (!isConfigured()) return notConfigured(res)
  const auth = await getAuthUserId(req)
  if (auth.enforced && !auth.userId) return unauthorized(res, auth.error)
  try {
    const sheets = getSheets()
    const [tasksRes, habitsRes, checksRes] = await Promise.all([
      sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: 'Tarefas!A2:K' }),
      sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: 'Hábitos!A2:H' }),
      sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: 'Check-ins!A2:E' })
    ])
    const tasks = parseTasks(tasksRes.data.values || []).filter((t) => visibleRow(t.user_id, auth.userId, auth.enforced))
    const habits = parseHabits(habitsRes.data.values || []).filter((h) => visibleRow(h.user_id, auth.userId, auth.enforced))
    const habitIds = new Set(habits.map((h) => h.id))
    const checks = parseChecks(checksRes.data.values || [])
      .filter((c) => visibleRow(c.user_id, auth.userId, auth.enforced) && habitIds.has(c.habit_id))
    return res.status(200).json({
      configured: true,
      tasks, habits, checks
    })
  } catch (e) {
    console.error(e)
    return res.status(500).json({ error: 'Não foi possível ler a planilha' })
  }
}
