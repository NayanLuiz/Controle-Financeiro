# 0004. Endurecimento para Uso Real em Produção

## Status
Aceito (2026-12-06)

## Contexto
O MVP atendia à especificação funcional (US-1 a US-9), mas uma auditoria para uso real encontrou bloqueios: em produção sem variáveis de ambiente o servidor subia com a senha padrão `admin123` e um segredo de sessão publicado no código; o registro público de contas era aberto e sem autenticação; o logout não exigia sessão; `/api/health` não verificava o banco; não havia headers de segurança/CSP; o `NeonDbAdapter.transaction` era um no-op (sem atomicidade); a validação de recorrência permitia janela inválida; a tela de login tinha botões sociais falsos e afirmações enganosas (criptografia, LGPD, Banco Central); fontes vinham de CDN externo e não havia service worker apesar da promessa de PWA; e o CSS tinha trechos desktop-first.

## Decisão
- **Segredos obrigatórios em produção:** `loadEnv` exige `APP_PASSWORD` (≥4, ≠ placeholder) e `SESSION_SECRET` (≥32, ≠ placeholder) em todas as plataformas, inclusive Vercel; sem eles o servidor falha rápido na inicialização.
- **Registro controlado:** `ALLOW_PUBLIC_REGISTRATION` — habilitado por padrão fora de produção, **desativado por padrão em produção**; `GET /api/auth/config` expõe o estado à UI.
- **Troca de senha:** `POST /api/auth/change-password` para contas de banco de dados (scrypt, revoga outras sessões); a conta `admin` é gerenciada por `APP_PASSWORD` (`PASSWORD_MANAGED_BY_ENV`).
- **Sessão:** logout passou a exigir autenticação; erros 500+ são logados; `/api/health` faz `SELECT 1` e retorna 503 se o banco falhar.
- **Segurança HTTP:** `@fastify/helmet` com CSP `default-src 'self'` (sem CDN); `trustProxy: 1` em vez de `true` (evita falsificação de `X-Forwarded-For` e bypass do rate limit).
- **Atomicidade:** `NeonDbAdapter.transaction` passou a ser um lote real de escritas via `client.transaction([...])` (write-only; leituras dentro da transação lançam erro); seed de categorias e cópia de orçamentos anteriores passaram a ser atômicas e idempotentes (`INSERT … SELECT … WHERE NOT EXISTS`).
- **Validação de recorrência:** janela máxima de 36 meses a partir da data inicial (`getMaxRecurrenceEndDate` / `isValidRecurrenceEndDate`, com clamp de dia 29/02), aplicada no contrato Zod e com `max` no input da UI.
- **Honestidade da UI:** removidos botões sociais falsos, checkbox `rememberMe` morto, afirmações falsas e contato de suporte inventado; texto de "esqueceu a senha" orienta a troca real.
- **PWA auto-hospedada:** fontes via `@fontsource-variable`, ícones Material Symbols em subset local (lista canônica em `scripts/material-symbols-icons.txt`, regenerada por `scripts/subset-material-symbols.py`), service worker com cache de assets e fallback offline, ícones PNG 192/512 (+ maskable) e `apple-touch-icon`.
- **Mobile-first:** CSS base em telas pequenas com breakpoints `min-width`; alvos de toque ≥ 44px; inputs com `font-size: 16px` na base (sem zoom no iOS); modais como bottom sheet no mobile; `viewport-fit=cover` + safe-area.
- **Arquivos estáticos:** `@fastify/static` com `wildcard: true` — com `false` o plugin mapeava os arquivos uma vez no registro e um rebuild com novos hashes de asset deixava a SPA em branco.
- **Backup:** `scripts/backup-db.mjs` (`npm run backup`) copia o SQLite com `VACUUM INTO`; recusa `:memory:` e banco inexistente.

## Consequências
### Positivas
- Produção não inicia sem segredos reais; registro fechado por padrão; sessões e senhas gerenciadas de forma consistente.
- Transações Neon atômicas; recorrência validada nos dois lados do contrato.
- PWA instalável e funcional offline para assets; nenhuma dependência externa em runtime.
- Mobile-first verificado visualmente em 360/390/430px e em modo escuro, sem rolagem horizontal.

### Negativas / Limitações conhecidas
- Revogação de sessão (logout / troca de senha) é em memória e **não sobrevive a reinícios** do servidor.
- Rate limit de login é por processo; em serverless (Vercel) cada instância tem seu próprio contador.
- Deploy na Vercel + Neon e o rewrite `/api/(.*)` → `/api` **não foram verificados de ponta a ponta** (sem credenciais); Fly.io/Render/Docker também não foram verificados ao vivo.
- A senha mínima de 4 caracteres foi mantida conforme a especificação original (RNF-2); um mínimo mais forte é decisão pendente do dono.
