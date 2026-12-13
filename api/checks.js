import { getSheets, isConfigured, notConfigured, SPREADSHEET_ID, readJson } from './_sheets.js'

// Columns: id, habit_id, date (YYYY-MM-DD), created_at
// POST toggles: if a row exists for (habit_id, date) it is removed and
// {checked:false} is returned; otherwise it is added ({checked:true}).
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido' })
  if (!isConfigured()) return notConfigured(res)
  const sheets = getSheets()
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : await readJson(req)
    const { habit_id, date } = body
    if (!habit_id || !date) return res.status(400).json({ error: 'habit_id e date são obrigatórios' })
    const existing = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: 'Check-ins!A2:D' })
    const rows = existing.data.values || []
    const idx = rows.findIndex((r) => r[1] === habit_id && r[2] === date)
    if (idx !== -1) {
      const rowNumber = idx + 2
      const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID })
      const sheet = (meta.data.sheets || []).find((s) => s.properties.title === 'Check-ins')
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: SPREADSHEET_ID,
        requestBody: { requests: [{ deleteDimension: { range: { sheetId: sheet.properties.sheetId, dimension: 'ROWS', startIndex: rowNumber - 1, endIndex: rowNumber } } }] }
      })
      return res.status(200).json({ checked: false })
    }
    const id = `chk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID, range: 'Check-ins!A:D',
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: [[id, habit_id, date, new Date().toISOString()]] }
    })
    return res.status(201).json({ checked: true, id })
  } catch (e) {
    console.error(e)
    return res.status(500).json({ error: 'Não foi possível salvar na planilha' })
  }
}
