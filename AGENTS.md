# Personal Finance MVP

Segue o Padrão de Engenharia do plugin `software-team`. Este arquivo só registra o que é específico deste projeto. Mantenha curto: cada linha consome contexto do agente.

## Stack (versões fixadas)
- Runtime: Node.js `>=24.0.0` (TypeScript ESM; verificado em `24.22.1`)
- Backend: `fastify` + `@fastify/cookie` + `@fastify/static` + `@fastify/helmet` + SQLite (`node:sqlite` / `better-sqlite3` em modo WAL)
- Contratos e Validação: `zod`
- Frontend: `react` + `react-dom` + `vite` + CSS Tokens semânticos (WCAG 2.2 AA, zero libs de gráficos pesadas)
- Qualidade: `@biomejs/biome`, `typescript` (`tsc --noEmit`), `knip`, `jscpd`, `vitest`

## Estrutura
- `docs/specs/personal-finance-mvp.md`: especificação única da verdade (`RF`, `RNF`, `CA`, design e tarefas `T-1..T-11`).
- `docs/adr/`: decisões arquiteturais (`0001` monolito + SQLite WAL; `0002` centavos inteiros + datas civis; `0003` adaptador Neon Postgres; `0004` endurecimento para produção).
- `src/shared/contracts/`: schemas Zod e tipos compartilhados entre backend e frontend (nunca duplique tipos).
- `src/shared/domain/`: regras puras de moeda em centavos (`money.ts`), datas civis `YYYY-MM-DD` (`civil-date.ts`), classificação de metas (`budget-status.ts`) e recorrência (`recurrence.ts`, janela máxima de 36 meses).
- `src/server/`: app Fastify (`app.ts`), banco SQLite/migrations/seed (`db/`) e módulos por feature (`modules/`).
- `src/client/`: SPA React (`features/`, `components/`, `styles/tokens.css`).

## Comandos
- `check`: `npm run check` (executa Biome format/lint, `tsc --noEmit`, `knip`, `jscpd` e `vitest run` — obrigatório antes de qualquer commit)
- `dev`: `npm run dev` (inicia servidor Fastify + Vite em modo desenvolvimento)
- `build`: `npm run build` (compila frontend e backend para produção em `dist/`)
- `start`: `npm start` (executa o servidor monolítico em produção servindo API + SPA)
- `backup`: `npm run backup` (copia o SQLite com `VACUUM INTO` para `data/backups/`; recusa `:memory:` e DB inexistente)

## Convenções locais
- Valores monetários são sempre inteiros em centavos (`*Cents`) do banco até a borda da UI (`RNF-1`, ADR-0002).
- Datas de transações são datas civis `YYYY-MM-DD` manipuladas sem `new Date(isoString)` com shift de timezone (ADR-0002).
- Unicidade de nome de categoria por tipo usa a coluna `name_normalized` (`trim().toLocaleLowerCase('pt-BR')`) para suportar acentuação (`CA-8`).
- Todo valor numérico financeiro, percentual ou data exibido na UI deve aplicar a classe `.tabular-nums` (`font-variant-numeric: tabular-nums`).
- Produção exige `APP_PASSWORD` (≥4, ≠ placeholder) e `SESSION_SECRET` (≥32, ≠ placeholder) em **todas** as plataformas, inclusive Vercel (`src/server/config/env.ts` falha rápido sem eles).
- Registro público (`POST /api/auth/register`) é desativado por padrão em produção (`ALLOW_PUBLIC_REGISTRATION`); troca de senha de conta de banco de dados em `POST /api/auth/change-password` (a conta `admin` é gerenciada por `APP_PASSWORD`).
- `@fastify/static` com `wildcard: true` — com `false` o plugin mapeia os arquivos uma vez no registro e um rebuild com novos hashes de asset deixa a SPA em branco.
- Adaptador Neon: `transaction()` é write-only por lote (`client.transaction([...])`); leituras dentro da transação lançam erro. Não há atomicidade de leitura+escrita no Neon.
- Segurança: Helmet com CSP `default-src 'self'` (sem CDN externo); fontes auto-hospedadas (`@fontsource-variable`); `trustProxy: 1` (nunca `true`).
- Mobile-first: CSS base em telas pequenas, breakpoints `min-width` para cima; alvos de toque ≥ 44px; inputs `font-size: 16px` na base; modais são bottom sheets no mobile (`<dialog>` precisa de `position: relative; inset: auto; margin: 0` para participar do flex do backdrop).
- Ícones Material Symbols: lista canônica em `scripts/material-symbols-icons.txt`; ao usar um ícone novo, adicione-o e regenere com `python3 scripts/subset-material-symbols.py` (`tests/domain/material-symbols.test.ts` cobre a lista).
