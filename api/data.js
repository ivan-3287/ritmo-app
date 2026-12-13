import { getSheets, isConfigured, notConfigured, SPREADSHEET_ID } from './_sheets.js'

function parseTasks(rows) {
  return rows.map((r) => ({
    id: r[0] || '', title: r[1] || '', notes: r[2] || '',
    due_date: r[3] || null,
    done: r[4] === 'TRUE' || r[4] === true,
    done_at: r[5] || null, created_at: r[6] || ''
  })).filter((t) => t.id)
}

function parseHabits(rows) {
  return rows.map((r) => ({
    id: r[0] || '', name: r[1] || '',
    weekdays: r[2] || '[0,1,2,3,4,5,6]', created_at: r[3] || ''
  })).filter((h) => h.id)
}

function parseChecks(rows) {
  return rows.map((r) => ({
    id: r[0] || '', habit_id: r[1] || '', date: r[2] || '', created_at: r[3] || ''
  })).filter((c) => c.id)
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Método não permitido' })
  if (!isConfigured()) return notConfigured(res)
  try {
    const sheets = getSheets()
    const [tasksRes, habitsRes, checksRes] = await Promise.all([
      sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: 'Tarefas!A2:G' }),
      sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: 'Hábitos!A2:D' }),
      sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: 'Check-ins!A2:D' })
    ])
    return res.status(200).json({
      configured: true,
      tasks: parseTasks(tasksRes.data.values || []),
      habits: parseHabits(habitsRes.data.values || []),
      checks: parseChecks(checksRes.data.values || [])
    })
  } catch (e) {
    console.error(e)
    return res.status(500).json({ error: 'Não foi possível ler a planilha' })
  }
}
