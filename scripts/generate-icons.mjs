// Gera os ícones PNG do Ritmo em public/ a partir dos arquivos base64 em
// scripts/icons/*.b64. Roda automaticamente antes de cada build
// (`npm run build` dispara o `prebuild`).
//
// Por quê base64? O conector do GitHub que publica o repo só aceita arquivos
// de texto (UTF-8) — PNG binário não pode ser enviado por ele. Os PNGs são
// gerados a partir do icon.svg preto (scripts de origem em /tmp/gen-icons.py,
// não versionado) e guardados aqui como texto; este script os decodifica de
// volta para PNG durante o build, na Vercel e localmente. Os PNGs gerados
// são artefatos de build e estão no .gitignore.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const publicDir = join(root, 'public')
const iconsDir = join(here, 'icons')

const icons = [
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'icon-180.png'
]

mkdirSync(publicDir, { recursive: true })

for (const name of icons) {
  const b64 = readFileSync(join(iconsDir, `${name}.b64`), 'utf8').trim()
  writeFileSync(join(publicDir, name), Buffer.from(b64, 'base64'))
  console.log(`icon: ${name} gerado`)
}
