import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/server/app.js';
import { loadEnv } from '../../src/server/config/env.js';
import type { DbAdapter } from '../../src/server/db/database.js';
import type { CategoryDto } from '../../src/shared/contracts/index.js';

const TEST_PASSWORD = 'correct-horse-battery';
const TEST_SECRET = 'test-session-secret-with-at-least-32-characters!!';

function extractCookie(res: { headers: Record<string, unknown> }): string {
  const setCookie = res.headers['set-cookie'];
  const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  return (typeof raw === 'string' ? raw : '').split(';')[0] ?? '';
}

function buildTestApp(extraEnv: Record<string, unknown> = {}): FastifyInstance {
  return buildApp({
    env: {
      NODE_ENV: 'test',
      PORT: 0,
      APP_PASSWORD: TEST_PASSWORD,
      SESSION_SECRET: TEST_SECRET,
      DATABASE_PATH: ':memory:',
      ...extraEnv,
    },
  });
}

describe('Production hardening: env, auth & registration', () => {
  describe('loadEnv: produção falha rápido sem segredos reais', () => {
    it('rejeita produção sem APP_PASSWORD e sem SESSION_SECRET', () => {
      expect(() =>
        loadEnv({ NODE_ENV: 'production', APP_PASSWORD: '', SESSION_SECRET: '' }),
      ).toThrow(/APP_PASSWORD/);
    });

    it('rejeita produção com valores placeholder, inclusive na Vercel', () => {
      expect(() =>
        loadEnv({
          NODE_ENV: 'production',
          VERCEL: '1',
          APP_PASSWORD: 'change-me-strong-password',
          SESSION_SECRET: 'change-me-32-chars-minimum-secret-key',
        }),
      ).toThrow(/APP_PASSWORD/);
    });

    it('rejeita SESSION_SECRET curto em produção', () => {
      expect(() =>
        loadEnv({
          NODE_ENV: 'production',
          APP_PASSWORD: 'senha-forte-123',
          SESSION_SECRET: 'curto-demais',
        }),
      ).toThrow(/SESSION_SECRET/);
    });

    it('aceita produção com segredos reais', () => {
      const env = loadEnv({
        NODE_ENV: 'production',
        APP_PASSWORD: 'senha-forte-123',
        SESSION_SECRET: 'um-segredo-com-pelo-menos-32-caracteres!!',
      });
      expect(env.APP_PASSWORD).toBe('senha-forte-123');
    });

    it('mantém registro público ativado por padrão fora de produção e desativado em produção', () => {
      const devEnv = loadEnv({ NODE_ENV: 'development' });
      expect(devEnv.APP_PASSWORD).toBe('admin123');
      expect(devEnv.ALLOW_PUBLIC_REGISTRATION).toBe(true);

      const prodEnv = loadEnv({
        NODE_ENV: 'production',
        APP_PASSWORD: 'senha-forte-123',
        SESSION_SECRET: 'um-segredo-com-pelo-menos-32-caracteres!!',
      });
      expect(prodEnv.ALLOW_PUBLIC_REGISTRATION).toBe(false);

      const explicitOff = loadEnv({ NODE_ENV: 'development', ALLOW_PUBLIC_REGISTRATION: 'false' });
      expect(explicitOff.ALLOW_PUBLIC_REGISTRATION).toBe(false);
    });
  });

  describe('registro público desativado por padrão em produção', () => {
    let app: FastifyInstance;

    beforeEach(async () => {
      app = buildTestApp({ ALLOW_PUBLIC_REGISTRATION: false });
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('GET /api/auth/config informa que o registro está desativado', async () => {
      const res = await app.inject({ method: 'GET', url: '/api/auth/config' });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ registrationEnabled: false });
    });

    it('POST /api/auth/register retorna 403 REGISTRATION_DISABLED', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { name: 'Teste', username: 'teste', password: 'senha123' },
      });
      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({
        error: { code: 'REGISTRATION_DISABLED' },
      });
    });
  });

  describe('logout exige autenticação', () => {
    let app: FastifyInstance;

    beforeEach(async () => {
      app = buildTestApp();
      await app.ready();
    });

    afterEach(async () => {
      await app.close();
    });

    it('POST /api/auth/logout sem sessão retorna 401', async () => {
      const res = await app.inject({ method: 'POST', url: '/api/auth/logout' });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('troca de senha (POST /api/auth/change-password)', () => {
    let app: FastifyInstance;
    let adminCookie = '';
    let userCookie = '';

    beforeEach(async () => {
      app = buildTestApp();
      await app.ready();

      const adminLogin = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { password: TEST_PASSWORD },
      });
      adminCookie = extractCookie(adminLogin);

      const registerRes = await app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { name: 'Usuário Teste', username: 'usuario-teste', password: 'senha-antiga-1' },
      });
      expect(registerRes.statusCode).toBe(201);
      userCookie = extractCookie(registerRes);
    });

    afterEach(async () => {
      await app.close();
    });

    it('troca a senha, emite cookie novo e revoga a sessão antiga', async () => {
      const changeRes = await app.inject({
        method: 'POST',
        url: '/api/auth/change-password',
        headers: { cookie: userCookie },
        payload: { currentPassword: 'senha-antiga-1', newPassword: 'senha-nova-123' },
      });
      expect(changeRes.statusCode).toBe(200);
      const newCookie = extractCookie(changeRes);
      expect(newCookie).not.toBe(userCookie);

      const oldSession = await app.inject({
        method: 'GET',
        url: '/api/auth/session',
        headers: { cookie: userCookie },
      });
      expect(oldSession.statusCode).toBe(401);

      const loginRes = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'usuario-teste', password: 'senha-nova-123' },
      });
      expect(loginRes.statusCode).toBe(200);
    });

    it('rejeita senha atual errada com 401', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/change-password',
        headers: { cookie: userCookie },
        payload: { currentPassword: 'senha-errada', newPassword: 'senha-nova-123' },
      });
      expect(res.statusCode).toBe(401);
    });

    it('rejeita senha nova igual à atual com 400 PASSWORD_UNCHANGED', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/change-password',
        headers: { cookie: userCookie },
        payload: { currentPassword: 'senha-antiga-1', newPassword: 'senha-antiga-1' },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ error: { code: 'PASSWORD_UNCHANGED' } });
    });

    it('rejeita troca de senha da conta principal com 400 PASSWORD_MANAGED_BY_ENV', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/change-password',
        headers: { cookie: adminCookie },
        payload: { currentPassword: TEST_PASSWORD, newPassword: 'outra-senha-123' },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ error: { code: 'PASSWORD_MANAGED_BY_ENV' } });
    });

    it('exige autenticação', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/change-password',
        payload: { currentPassword: 'x', newPassword: 'y' },
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('validação de recorrência (janela de 36 meses)', () => {
    let app: FastifyInstance;
    let authCookie = '';

    beforeEach(async () => {
      app = buildTestApp();
      await app.ready();
      const loginRes = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { password: TEST_PASSWORD },
      });
      authCookie = extractCookie(loginRes);
    });

    afterEach(async () => {
      await app.close();
    });

    async function createRecurring(endDate: string) {
      const categoriesRes = await app.inject({
        method: 'GET',
        url: '/api/categories',
        headers: { cookie: authCookie },
      });
      const categories = (categoriesRes.json() as { items: CategoryDto[] }).items;
      const category = categories.find((c) => c.type === 'EXPENSE');
      return app.inject({
        method: 'POST',
        url: '/api/transactions',
        headers: { cookie: authCookie },
        payload: {
          type: 'EXPENSE',
          amountCents: 10000,
          date: '2026-10-15',
          description: 'Assinatura mensal',
          categoryId: category?.id,
          status: 'PENDING',
          isRecurring: true,
          recurrenceEndDate: endDate,
        },
      });
    }

    it('rejeita fim igual à data inicial com 400', async () => {
      const res = await createRecurring('2026-10-15');
      expect(res.statusCode).toBe(400);
    });

    it('rejeita fim além de 36 meses com 400', async () => {
      const res = await createRecurring('2029-10-16');
      expect(res.statusCode).toBe(400);
    });

    it('aceita fim exatamente em 36 meses com 201', async () => {
      const res = await createRecurring('2029-10-15');
      expect(res.statusCode).toBe(201);
    });
  });

  describe('health e headers de segurança', () => {
    it('GET /api/health retorna 503 quando o banco não responde', async () => {
      const failingDb: DbAdapter = {
        isPostgres: false,
        query: async () => [],
        queryOne: async () => {
          throw new Error('database is down');
        },
        run: async () => ({ changes: 0 }),
        exec: async () => {},
        transaction: async (fn) => fn(failingDb),
        close: async () => {},
      };
      const app = buildApp({ env: { NODE_ENV: 'test', DATABASE_PATH: ':memory:' }, db: failingDb });
      await app.ready();
      try {
        const res = await app.inject({ method: 'GET', url: '/api/health' });
        expect(res.statusCode).toBe(503);
        expect(res.json()).toMatchObject({ status: 'error' });
      } finally {
        await app.close();
      }
    });

    it('respostas incluem CSP restrita e nosniff', async () => {
      const app = buildTestApp();
      await app.ready();
      try {
        const res = await app.inject({ method: 'GET', url: '/api/health' });
        expect(res.statusCode).toBe(200);
        expect(String(res.headers['content-security-policy'] ?? '')).toContain(
          "default-src 'self'",
        );
        expect(res.headers['x-content-type-options']).toBe('nosniff');
      } finally {
        await app.close();
      }
    });
  });

  describe('copiar orçamentos do mês anterior é idempotente', () => {
    let app: FastifyInstance;
    let authCookie = '';

    beforeEach(async () => {
      app = buildTestApp();
      await app.ready();
      const loginRes = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { password: TEST_PASSWORD },
      });
      authCookie = extractCookie(loginRes);
    });

    afterEach(async () => {
      await app.close();
    });

    it('a segunda cópia não duplica metas (copiedCount 0)', async () => {
      const categoriesRes = await app.inject({
        method: 'GET',
        url: '/api/categories',
        headers: { cookie: authCookie },
      });
      const categories = (categoriesRes.json() as { items: CategoryDto[] }).items;
      const expenseCat = categories.find((c) => c.type === 'EXPENSE');

      await app.inject({
        method: 'PUT',
        url: '/api/budgets',
        headers: { cookie: authCookie },
        payload: { categoryId: expenseCat?.id, month: 9, year: 2026, limitCents: 85000 },
      });

      const first = await app.inject({
        method: 'POST',
        url: '/api/budgets/copy-previous',
        headers: { cookie: authCookie },
        payload: { month: 10, year: 2026 },
      });
      expect(first.statusCode).toBe(200);
      expect((first.json() as { copiedCount: number }).copiedCount).toBeGreaterThanOrEqual(1);

      const second = await app.inject({
        method: 'POST',
        url: '/api/budgets/copy-previous',
        headers: { cookie: authCookie },
        payload: { month: 10, year: 2026 },
      });
      expect(second.statusCode).toBe(200);
      expect((second.json() as { copiedCount: number }).copiedCount).toBe(0);

      const budgetsRes = await app.inject({
        method: 'GET',
        url: '/api/budgets?month=10&year=2026',
        headers: { cookie: authCookie },
      });
      const items = (budgetsRes.json() as { items: { categoryId: string }[] }).items;
      expect(items.filter((b) => b.categoryId === expenseCat?.id)).toHaveLength(1);
    });
  });

  describe('arquivos estáticos do SPA (wildcard)', () => {
    it('serve arquivos adicionados após o boot — rebuild não exige restart', async () => {
      const clientDist = join(process.cwd(), 'dist', 'client');
      if (!existsSync(join(clientDist, 'index.html'))) {
        // Sem build, não há o que servir; o portão roda sem build antes.
        console.warn('skipping static test: dist/client not built');
        return;
      }
      const probeName = `probe-${Date.now()}.txt`;
      const probePath = join(clientDist, 'assets', probeName);
      const app = buildTestApp({ NODE_ENV: 'development' });
      await app.ready();
      try {
        // O arquivo só existe DEPOIS do boot: com wildcard:false ele não
        // teria rota e cairia no fallback do SPA (index.html).
        writeFileSync(probePath, 'probe-ok');
        const res = await app.inject({
          method: 'GET',
          url: `/assets/${probeName}`,
        });
        expect(res.statusCode).toBe(200);
        expect(res.body).toBe('probe-ok');
      } finally {
        rmSync(probePath, { force: true });
        await app.close();
      }
    });

    it('fallback do SPA serve index.html para rotas desconhecidas e 404 JSON para /api/', async () => {
      const clientDist = join(process.cwd(), 'dist', 'client');
      if (!existsSync(join(clientDist, 'index.html'))) {
        console.warn('skipping static test: dist/client not built');
        return;
      }
      const app = buildTestApp({ NODE_ENV: 'development' });
      await app.ready();
      try {
        const spaRes = await app.inject({ method: 'GET', url: '/uma-rota-qualquer' });
        expect(spaRes.statusCode).toBe(200);
        expect(spaRes.headers['content-type']).toContain('text/html');

        // Rotas /api/ desconhecidas passam pelo auth antes do 404: sem
        // sessão, 401; com sessão, 404 NOT_FOUND do fallback.
        const anonApiRes = await app.inject({ method: 'GET', url: '/api/rota-inexistente' });
        expect(anonApiRes.statusCode).toBe(401);

        const loginRes = await app.inject({
          method: 'POST',
          url: '/api/auth/login',
          payload: { password: TEST_PASSWORD },
        });
        const authCookie = extractCookie(loginRes);
        const apiRes = await app.inject({
          method: 'GET',
          url: '/api/rota-inexistente',
          headers: { cookie: authCookie },
        });
        expect(apiRes.statusCode).toBe(404);
        expect(apiRes.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
      } finally {
        await app.close();
      }
    });
  });
});
