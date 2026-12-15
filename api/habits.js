import { getSheets, isConfigured, notConfigured, SPREADSHEET_ID, findRow, deleteRow, readJson } from './_sheets.js'
import { getAuthUserId, unauthorized, ownsRow } from './_auth.js'

// Columns: id, name, weekdays (JSON string), created_at, user_id, repeat_type, repeat_interval, repeat_start (A:H)
function rowOf(h) {
  return [h.id, h.name, h.weekdays || '[0,1,2,3,4,5,6]', h.created_at || '', h.user_id || '', h.repeat_type || 'weekdays', String(h.repeat_interval || 1), h.repeat_start || '']
}

async function rowUserId(sheets, row) {
  const current = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: `Hábitos!A${row}:H${row}` })
  const r = (current.data.values || [[]])[0]
  return { r, owner: r[4] || '' }
}

export default async function handler(req, res) {
  if (!isConfigured()) return notConfigured(res)
  const auth = await getAuthUserId(req)
  if (auth.enforced && !auth.userId) return unauthorized(res, auth.error)
  const sheets = getSheets()
  try {
    if (req.method === 'POST') {
      const body = req.body && typeof req.body === 'object' ? req.body : await readJson(req)
      if (!body.name || !body.name.trim()) return res.status(400).json({ error: 'Nome é obrigatório' })
      const habit = { ...body, name: body.name.slice(0, 80), user_id: auth.userId || '', repeat_type: body.repeat_type === 'every' ? 'every' : 'weekdays', repeat_interval: Math.max(1, Math.min(30, parseInt(body.repeat_interval, 10) || 1)), repeat_start: body.repeat_start || (body.created_at || '').slice(0, 10) || '' }
      await sheets.spreadsheets.values.append({
        spreadsheetId: SPREADSHEET_ID, range: 'Hábitos!A:H',
        valueInputOption: 'USER_ENTERED', requestBody: { values: [rowOf(habit)] }
      })
      return res.status(201).json(habit)
    }
    if (req.method === 'PATCH') {
      const body = req.body && typeof req.body === 'object' ? req.body : await readJson(req)
      const row = await findRow(sheets, 'Hábitos', body.id)
      if (!row) return res.status(404).json({ error: 'Hábito não encontrado' })
      const { r, owner } = await rowUserId(sheets, row)
      if (!ownsRow(owner, auth.userId, auth.enforced)) return res.status(403).json({ error: 'Este hábito não é seu' })
      const merged = {
        id: r[0],
        name: body.name !== undefined ? String(body.name).slice(0, 80) : (r[1] || ''),
        weekdays: body.weekdays !== undefined ? body.weekdays : (r[2] || '[0,1,2,3,4,5,6]'),
        created_at: r[3] || '',
        user_id: owner || auth.userId || '',
        repeat_type: body.repeat_type !== undefined ? (body.repeat_type === 'every' ? 'every' : 'weekdays') : (r[5] || 'weekdays'),
        repeat_interval: body.repeat_interval !== undefined ? Math.max(1, Math.min(30, parseInt(body.repeat_interval, 10) || 1)) : (parseInt(r[6] || '1', 10) || 1),
        repeat_start: body.repeat_start !== undefined ? body.repeat_start : (r[7] || '')
      }
      await sheets.spreadsheets.values.update({
        spreadsheetId: SPREADSHEET_ID, range: `Hábitos!A${row}:H${row}`,
        valueInputOption: 'USER_ENTERED', requestBody: { values: [rowOf(merged)] }
      })
      return res.status(200).json(merged)
    }
    if (req.method === 'DELETE') {
      const id = req.query?.id
      if (!id) return res.status(400).json({ error: 'id é obrigatório' })
      const row = await findRow(sheets, 'Hábitos', id)
      if (!row) return res.status(404).json({ error: 'Hábito não encontrado' })
      const { owner } = await rowUserId(sheets, row)
      if (!ownsRow(owner, auth.userId, auth.enforced)) return res.status(403).json({ error: 'Este hábito não é seu' })
      await deleteRow(sheets, 'Hábitos', row)
      // Remove its check-in history too.
      const checks = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: 'Check-ins!A2:E' })
      const rows = checks.data.values || []
      const toDelete = []
      rows.forEach((r, i) => { if (r[1] === id) toDelete.push(i + 2) })
      // Delete from the bottom up so row numbers stay valid.
      const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID })
      const sheet = (meta.data.sheets || []).find((s) => s.properties.title === 'Check-ins')
      if (sheet && toDelete.length) {
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId: SPREADSHEET_ID,
          requestBody: {
            requests: toDelete.sort((a, b) => b - a).map((rowNumber) => ({
              deleteDimension: {
                range: { sheetId: sheet.properties.sheetId, dimension: 'ROWS', startIndex: rowNumber - 1, endIndex: rowNumber }
              }
            }))
          }
        })
      }
      return res.status(200).json({ ok: true })
    }
    return res.status(405).json({ error: 'Método não permitido' })
  } catch (e) {
    console.error(e)
    return res.status(500).json({ error: 'Não foi possível salvar na planilha' })
  }
}
