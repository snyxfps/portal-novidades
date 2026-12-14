# Novidades ApisulLog

Portal estático + funções serverless da Vercel (`/api`). Login com usuário/senha e JWT (HS256, cookie httpOnly, 8h).

| Rota | Quem acessa |
| --- | --- |
| `/` | Login (redireciona conforme o perfil) |
| `/portal` | Perfil público (admin também entra) |
| `/admin` | Somente admin |

## Publicar na Vercel

1. Suba esta pasta (GitHub + Import na Vercel, ou `vercel` pela CLI). Não há build.
2. Em **Settings → Environment Variables**, defina:
   - `JWT_SECRET` – string longa e aleatória
   - `ADMIN_USER` / `ADMIN_PASSWORD`
   - `PUBLIC_USER` / `PUBLIC_PASSWORD`
3. Banco gratuito (PostgreSQL): crie um projeto em **Neon** (neon.tech) ou **Supabase**, copie a *connection string*
   e salve na Vercel como `DATABASE_URL`. A tabela `updates` é criada e populada sozinha no primeiro acesso.
   O mesmo endereço serve para conectar no DBeaver. Sem `DATABASE_URL` o portal funciona só em leitura,
   com o conteúdo de `data/updates.json`.
4. Faça o redeploy depois de criar as variáveis.

Sem variáveis, valem os padrões `admin / admin123` e `usuario / apisul123` e um segredo JWT fixo.
**Troque antes de divulgar o endereço.**

## Conteúdo inicial
`data/updates.json` é o seed (edição Agosto/2026). Ele só é carregado quando a tabela é criada; depois disso o PostgreSQL é a fonte.


## Manual de Espelhamento
O admin envia o PDF e/ou o Word em **Painel admin → Manual de Espelhamento**; o arquivo novo substitui o anterior e já aparece
na aba `/manual` (PDF exibido na página, com download do PDF e do Word). Os arquivos ficam no PostgreSQL (tabela `manual_files`,
criada sozinha), então exige `DATABASE_URL`. Limite de 3 MB por arquivo.
