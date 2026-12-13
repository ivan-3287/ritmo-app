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
| `Tarefas` | `id`, `title`, `notes`, `due_date`, `done`, `done_at`, `created_at` |
| `Hábitos` | `id`, `name`, `weekdays`, `created_at` |
| `Check-ins` | `id`, `habit_id`, `date`, `created_at` |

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
