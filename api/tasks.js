import { getSheets, isConfigured, notConfigured, SPREADSHEET_ID, findRow, deleteRow, readJson } from './_sheets.js'
import { getAuthUserId, unauthorized, ownsRow } from './_auth.js'

// Columns: id, title, notes, due_date, done, done_at, created_at, user_id, priority, category, subtasks (A:K)
function rowOf(t) {
  return [t.id, t.title, t.notes || '', t.due_date || '', t.done ? 'TRUE' : 'FALSE', t.done_at || '', t.created_at || '', t.user_id || '', t.priority || 'media', t.category || '', JSON.stringify(t.subtasks || [])]
}

async function rowUserId(sheets, row) {
  const current = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: `Tarefas!A${row}:K${row}` })
  const r = (current.data.values || [[]])[0]
  return { r, owner: r[7] || '' }
}

export default async function handler(req, res) {
  if (!isConfigured()) return notConfigured(res)
  const auth = await getAuthUserId(req)
  if (auth.enforced && !auth.userId) return unauthorized(res, auth.error)
  const sheets = getSheets()
  try {
    if (req.method === 'POST') {
      const body = req.body && typeof req.body === 'object' ? req.body : await readJson(req)
      if (!body.title || !body.title.trim()) return res.status(400).json({ error: 'Título é obrigatório' })
      const task = { ...body, title: body.title.slice(0, 120), notes: (body.notes || '').slice(0, 500), user_id: auth.userId || '', priority: ['alta', 'media', 'baixa'].includes(body.priority) ? body.priority : 'media', category: String(body.category || '').slice(0, 30), subtasks: Array.isArray(body.subtasks) ? body.subtasks : [] }
      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID, range: 'Tarefas!A:K',
        valueInputOption: 'USER_ENTERED', requestBody: { values: [rowOf(task)] }
      })
      return res.status(201).json(task)
    }
    if (req.method === 'PATCH') {
      const body = req.body && typeof req.body === 'object' ? req.body : await readJson(req)
      const row = await findRow(sheets, 'Tarefas', body.id)
      if (!row) return res.status(404).json({ error: 'Tarefa não encontrada' })
      const { r, owner } = await rowUserId(sheets, row)
      if (!ownsRow(owner, auth.userId, auth.enforced)) return res.status(403).json({ error: 'Esta tarefa não é sua' })
      const merged = {
        id: r[0], title: body.title !== undefined ? String(body.title).slice(0, 120) : (r[1] || ''),
        notes: body.notes !== undefined ? String(body.notes).slice(0, 500) : (r[2] || ''),
        due_date: body.due_date !== undefined ? (body.due_date || '') : (r[3] || ''),
        done: body.done !== undefined ? Boolean(body.done) : r[4] === 'TRUE',
        done_at: body.done_at !== undefined ? (body.done_at || '') : (r[5] || ''),
        created_at: r[6] || '',
        user_id: owner || auth.userId || '',
        priority: body.priority !== undefined ? (['alta', 'media', 'baixa'].includes(body.priority) ? body.priority : 'media') : (r[8] || 'media'),
        category: body.category !== undefined ? String(body.category).slice(0, 30) : (r[9] || ''),
        subtasks: body.subtasks !== undefined ? (Array.isArray(body.subtasks) ? body.subtasks : []) : (() => { try { return JSON.parse(r[10] || '[]') } catch { return [] } })()
      }
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID, range: `Tarefas!A${row}:K${row}`,
        valueInputOption: 'USER_ENTERED', requestBody: { values: [rowOf(merged)] }
      })
      return res.status(200).json(merged)
    }
    if (req.method === 'DELETE') {
      const id = req.query?.id
      if (!id) return res.status(400).json({ error: 'id é obrigatório' })
      const row = await findRow(sheets, 'Tarefas', id)
      if (!row) return res.status(404).json({ error: 'Tarefa não encontrada' })
      const { owner } = await rowUserId(sheets, row)
      if (!ownsRow(owner, auth.userId, auth.enforced)) return res.status(403).json({ error: 'Esta tarefa não é sua' })
      await deleteRow(sheets, 'Tarefas', row)
      return res.status(200).json({ ok: true })
    }
    return res.status(405).json({ error: 'Método não permitido' })
  } catch (e) {
    console.error(e)
    return res.status(500).json({ error: 'Não foi possível salvar na planilha' })
  }
}
