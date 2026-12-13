import { google } from 'googleapis'

// Shared Google Sheets access for the Vercel serverless functions.
// Env vars (set in Vercel → Project Settings → Environment Variables):
//   GOOGLE_SHEETS_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL,
//   GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY (with \n escaped as \\n)
export const SPREADSHEET_ID = process.env.GOOGLE_SHEETS_ID || ''

export function isConfigured() {
  return Boolean(
    process.env.GOOGLE_SHEETS_ID &&
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL &&
    process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY
  )
}

export function notConfigured(res) {
  return res.status(501).json({ configured: false, error: 'Google Sheets não configurado' })
}

export function getSheets() {
  const auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      private_key: (process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY || '').replace(/\\n/g, '\n')
    },
    scopes: ['https://www.googleapis.com/auth/spreadsheets']
  })
  return google.sheets({ version: 'v4', auth })
}

// Find the 1-based sheet row number of a row whose first column equals id.
// Header is row 1, so data rows start at row 2.
export async function findRow(sheets, tab, id) {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID, range: `${tab}!A:A`
  })
  const values = res.data.values || []
  for (let i = 1; i < values.length; i++) {
    if (values[i] && values[i][0] === id) return i + 1
  }
  return null
}

export async function deleteRow(sheets, tab, rowNumber) {
  // Resolve the sheetId (gid) for the tab name.
  const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID })
  const sheet = (meta.data.sheets || []).find((s) => s.properties.title === tab)
  if (!sheet) throw new Error(`Aba ${tab} não encontrada`)
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: SPREADSHEET_ID,
    requestBody: {
      requests: [{
        deleteDimension: {
          range: {
            sheetId: sheet.properties.sheetId,
            dimension: 'ROWS',
            startIndex: rowNumber - 1,
            endIndex: rowNumber
          }
        }
      }]
    }
  })
}

export function readJson(res) {
  return new Promise((resolve, reject) => {
    let data = ''
    res.on('data', (chunk) => { data += chunk })
    res.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}) }
      catch { reject(new Error('JSON inválido')) }
    })
    res.on('error', reject)
  })
}
