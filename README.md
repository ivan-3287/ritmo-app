# Ritmo

Tarefas e hábitos, com calma. App web mobile-first, instalável no celular,
com visual de app nativo.

## Stack

- **Frontend:** Vite + React
- **Repositório:** GitHub (`ivan-3287/ritmo-app`, branch `main`)
- **Hospedagem:** Vercel (o projeto já está ligado ao repositório — cada push
  em `main` publica uma nova versão automaticamente)
- **Banco de dados:** Google Planilhas

## Como a planilha é o banco de dados

A planilha **“Ritmo — Banco de dados”** tem três abas, uma por tabela,
com o cabeçalho na linha 1:

| Aba | Colunas |
| --- | --- |
| `Tarefas` | `id`, `title`, `notes`, `due_date`, `done`, `done_at`, `created_at`, `user_id` |
| `Hábitos` | `id`, `name`, `weekdays`, `created_at`, `user_id` |
| `Check-ins` | `id`, `habit_id`, `date`, `created_at`, `user_id` |

- `due_date` e `date` usam o formato `AAAA-MM-DD`.
- `done` é `TRUE`/`FALSE`.
- `weekdays` é um JSON com os dias da semana, `0` = domingo … `6` = sábado.
  O padrão é `[0,1,2,3,4,5,6]` (todos os dias).
- Sequências (streaks) e estatísticas são calculadas na leitura, a partir
  dos check-ins — nunca são guardadas como contadores.
- O app começa vazio. Não há dados de exemplo.

As funções serverless em `api/` (`data.js`, `tasks.js`, `habits.js`,
`checks.js`) leem e escrevem nessas abas com a API do Google Sheets,
usando uma conta de serviço.

## Conectar a planilha (uma vez)

1. No **Google Cloud Console**, crie um projeto e ative a
   **Google Sheets API**.
2. Em **IAM e administrador → Contas de serviço**, crie uma conta de
   serviço e uma chave JSON. Anote o e-mail da conta e a chave privada.
3. Abra a planilha “Ritmo — Banco de dados” e compartilhe com o e-mail da
   conta de serviço, como **Editor**.
4. Na **Vercel**, em Project Settings → Environment Variables, configure:
   - `GOOGLE_SHEETS_ID` — o ID da planilha (o valor está em `.env.example`)
   - `GOOGLE_SERVICE_ACCOUNT_EMAIL` — o e-mail da conta de serviço
   - `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` — a chave privada, com as
     quebras de linha como `\n`
5. Faça um novo deploy (ou redeploy) na Vercel.

**Enquanto as variáveis não estiverem configuradas, o app continua
funcionando, mas os dados ficam salvos apenas neste aparelho
(localStorage).** A tela Ajustes mostra honestamente qual é o modo atual:
“Planilha Google (sincronizado)” ou “neste aparelho”.

Nunca commite a chave privada nem o arquivo `.env`.

## Login de verdade (Supabase Auth)

O app usa o **Supabase Auth** para conta de verdade: criar conta com
e-mail e senha, entrar com e-mail e senha, entrar com Google e redefinir
senha por e-mail. As senhas ficam criptografadas no Supabase e **nunca**
vão para a planilha. Depois do login, cada usuário só vê as suas
tarefas e hábitos: as funções em `api/` verificam o token do Supabase
e filtram/escrevem com a coluna `user_id` (Tarefas col. H, Hábitos
col. E, Check-ins col. E). Linhas criadas antes do login não têm
`user_id` e continuam visíveis para o usuário autenticado, passando a
carregar o id dele na primeira edição.

Para ligar o login, uma vez (o projeto Supabase ainda precisa ser criado):

1. Em [supabase.com](https://supabase.com), crie um projeto (ex.:
   `ritmo`) e anote a **Project URL** e a **anon key** em
   Project Settings → API.
2. Em Authentication → Providers, ative **Email** e **Google**. Para o
   Google, crie as credenciais OAuth no Google Cloud Console (mesmo
   projeto `Ritmo` do Google Sheets serve) e cole Client ID e Client
   Secret no Supabase. Em Authentication → URL Configuration, deixe o
   **Site URL** como `https://ritmo-app-ivan-6a46.vercel.app` e adicione
   essa URL (e `http://localhost:5173` para testar local) em
   **Redirect URLs**.
3. Na **Vercel**, em Project Settings → Environment Variables, configure
   (Production e Preview) com os mesmos valores do passo 1:
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL` e
   `SUPABASE_ANON_KEY`. Depois, faça um redeploy.
4. Na planilha, adicione o cabeçalho `user_id` na linha 1: coluna H da
   aba `Tarefas`, coluna E das abas `Hábitos` e `Check-ins`. As linhas
   antigas podem ficar com essa célula vazia.

**Enquanto essas variáveis não existirem, o app mantém a entrada local
de antes** (nome/e-mail no aparelho, botão “Explorar sem conta”) e as
APIs não exigem login — é o que permite o Ritmo continuar funcionando
até o projeto Supabase existir. Assim que as variáveis entram, o login
de verdade passa a valer e o “Explorar sem conta” some.

## Rodar localmente

```bash
npm install
npm run dev
```

Para testar com a planilha localmente, copie `.env.example` para `.env`
e preencha as três variáveis.

## Build

```bash
npm run build
```

## Instalar no celular (PWA)

O Ritmo é um PWA completo: manifesto (`public/manifest.webmanifest`,
tela cheia, `display: standalone`), ícones PNG 192/512 e maskable, e um
service worker (`public/sw.js`) que cacheia só o app shell (HTML/CSS/JS/
ícones). Para instalar no Android, abra o app no Chrome e use
**⋮ → Adicionar à tela inicial** (ou **Instalar app**).

- As chamadas de API (`/api/*`, Planilha) e de autenticação (Supabase)
  **nunca** passam pelo cache: vão sempre para a rede. Offline, o app
  abre com o shell em cache e os dados ficam no fallback local, como antes.
- Os ícones PNG são gerados no build (`npm run build` dispara o
  `prebuild`, `node scripts/generate-icons.mjs`), que decodifica
  `scripts/icons/*.b64` para `public/icon-*.png`. O conector do GitHub só
  aceita arquivos de texto, por isso os PNGs viajam como base64 e os
  arquivos gerados estão no `.gitignore`.
