import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  type BudgetProgressDto,
  type BudgetsResponseDto,
  type CopyPreviousBudgetsResponseDto,
  type EntryType,
  type UnbudgetedCategoryDto,
  copyPreviousBudgetsSchema,
  periodQuerySchema,
  upsertBudgetSchema,
} from '../../../shared/contracts/index.js';
import {
  calculateBudgetMetrics,
  compareBudgetSeverity,
} from '../../../shared/domain/budget-status.js';
import type { DbAdapter } from '../../db/database.js';
import { getRequestUserId } from '../auth/auth.js';

interface BudgetAggregatedRow {
  id: string;
  category_id: string;
  category_name: string;
  category_color: string;
  is_archived: number;
  month: number;
  year: number;
  limit_cents: number;
  spent_cents: number;
}

interface UnbudgetedCategoryRow {
  category_id: string;
  category_name: string;
  category_color: string;
  spent_cents: number;
}

function mapBudgetRowToDto(row: BudgetAggregatedRow): BudgetProgressDto {
  const limitCents = Number(row.limit_cents);
  const spentCents = Number(row.spent_cents);
  const metrics = calculateBudgetMetrics(limitCents, spentCents);

  return {
    id: row.id,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryColor: row.category_color,
    isArchived: row.is_archived === 1,
    month: Number(row.month),
    year: Number(row.year),
    limitCents: metrics.limitCents,
    spentCents: metrics.spentCents,
    remainingCents: metrics.remainingCents,
    usagePercentage: metrics.usagePercentage,
    status: metrics.status,
  };
}

export async function getBudgetProgressItems(
  db: DbAdapter,
  userId: string,
  year: number,
  month: number,
): Promise<BudgetProgressDto[]> {
  const rows = await db.query<BudgetAggregatedRow>(
    `SELECT
      b.id,
      b.category_id,
      c.name AS category_name,
      c.color AS category_color,
      c.is_archived,
      b.month,
      b.year,
      b.limit_cents,
      COALESCE(SUM(t.amount_cents), 0) AS spent_cents
    FROM budgets b
    INNER JOIN categories c ON c.id = b.category_id
    LEFT JOIN transactions t
      ON t.category_id = b.category_id
      AND t.user_id = b.user_id
      AND t.year = b.year
      AND t.month = b.month
      AND t.type = 'EXPENSE'
    WHERE b.user_id = ? AND b.year = ? AND b.month = ?
    GROUP BY b.id, b.category_id, c.name, c.color, c.is_archived, b.month, b.year, b.limit_cents`,
    [userId, year, month],
  );

  return rows.map(mapBudgetRowToDto).sort(compareBudgetSeverity);
}

export function registerBudgetsModule(app: FastifyInstance, db: DbAdapter): void {
  app.get('/api/budgets', async (request) => {
    const userId = getRequestUserId(request);
    const query = periodQuerySchema.parse(request.query);
    const items = await getBudgetProgressItems(db, userId, query.year, query.month);

    const unbudgetedRows = await db.query<UnbudgetedCategoryRow>(
      `SELECT
        c.id AS category_id,
        c.name AS category_name,
        c.color AS category_color,
        COALESCE(SUM(t.amount_cents), 0) AS spent_cents
      FROM categories c
      LEFT JOIN transactions t
        ON t.category_id = c.id
        AND t.user_id = c.user_id
        AND t.year = ?
        AND t.month = ?
        AND t.type = 'EXPENSE'
      WHERE c.user_id = ?
        AND c.type = 'EXPENSE'
        AND c.is_archived = 0
        AND NOT EXISTS (
          SELECT 1 FROM budgets b
          WHERE b.category_id = c.id AND b.user_id = c.user_id AND b.year = ? AND b.month = ?
        )
      GROUP BY c.id, c.name, c.color
      ORDER BY spent_cents DESC, c.name COLLATE NOCASE ASC`,
      [query.year, query.month, userId, query.year, query.month],
    );

    const unbudgetedExpenseCategories: UnbudgetedCategoryDto[] = unbudgetedRows.map((row) => ({
      categoryId: row.category_id,
      categoryName: row.category_name,
      categoryColor: row.category_color,
      spentCents: Number(row.spent_cents),
    }));

    const response: BudgetsResponseDto = {
      month: query.month,
      year: query.year,
      items,
      unbudgetedExpenseCategories,
    };

    return response;
  });

  app.put('/api/budgets', async (request, reply) => {
    const userId = getRequestUserId(request);
    const input = upsertBudgetSchema.parse(request.body ?? {});

    const category = await db.queryOne<{
      id: string;
      name: string;
      type: EntryType;
      color: string;
      is_archived: number;
    }>('SELECT id, name, type, color, is_archived FROM categories WHERE id = ? AND user_id = ?', [
      input.categoryId,
      userId,
    ]);

    if (!category) {
      return reply.code(400).send({
        error: {
          code: 'CATEGORY_NOT_FOUND',
          message: 'A categoria informada não existe.',
        },
      });
    }

    if (category.type !== 'EXPENSE' || category.is_archived === 1) {
      return reply.code(422).send({
        error: {
          code: 'INVALID_BUDGET_CATEGORY',
          message:
            'Informe um limite mensal maior que R$ 0,00 para uma categoria de despesa ativa.',
        },
      });
    }

    const existing = await db.queryOne<{ id: string }>(
      'SELECT id FROM budgets WHERE user_id = ? AND category_id = ? AND year = ? AND month = ?',
      [userId, input.categoryId, input.year, input.month],
    );

    const now = new Date().toISOString();
    const budgetId = existing ? existing.id : randomUUID();

    if (existing) {
      await db.run(
        'UPDATE budgets SET limit_cents = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        [input.limitCents, now, budgetId, userId],
      );
    } else {
      await db.run(
        `INSERT INTO budgets (id, user_id, category_id, year, month, limit_cents, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [budgetId, userId, input.categoryId, input.year, input.month, input.limitCents, now, now],
      );
    }

    const spentRow = await db.queryOne<{ spent_cents: number | bigint }>(
      `SELECT COALESCE(SUM(amount_cents), 0) AS spent_cents
       FROM transactions
       WHERE user_id = ? AND category_id = ? AND year = ? AND month = ? AND type = 'EXPENSE'`,
      [userId, input.categoryId, input.year, input.month],
    );

    const spentCents = Number(spentRow?.spent_cents ?? 0);
    const metrics = calculateBudgetMetrics(input.limitCents, spentCents);

    const dto: BudgetProgressDto = {
      id: budgetId,
      categoryId: category.id,
      categoryName: category.name,
      categoryColor: category.color,
      isArchived: false,
      month: input.month,
      year: input.year,
      limitCents: metrics.limitCents,
      spentCents: metrics.spentCents,
      remainingCents: metrics.remainingCents,
      usagePercentage: metrics.usagePercentage,
      status: metrics.status,
    };

    return reply.code(200).send(dto);
  });

  app.delete<{ Params: { id: string } }>('/api/budgets/:id', async (request, reply) => {
    const userId = getRequestUserId(request);
    const { id } = request.params;
    const result = await db.run('DELETE FROM budgets WHERE id = ? AND user_id = ?', [id, userId]);
    if (result.changes === 0) {
      return reply.code(404).send({
        error: {
          code: 'BUDGET_NOT_FOUND',
          message: 'Meta de orçamento não encontrada.',
        },
      });
    }
    return reply.code(204).send();
  });

  app.post('/api/budgets/copy-previous', async (request, reply) => {
    const userId = getRequestUserId(request);
    const input = copyPreviousBudgetsSchema.parse(request.body ?? {});
    const prevMonth = input.month === 1 ? 12 : input.month - 1;
    const prevYear = input.month === 1 ? input.year - 1 : input.year;

    const previousBudgets = await db.query<{
      category_id: string;
      limit_cents: number;
    }>(
      `SELECT b.category_id, b.limit_cents
       FROM budgets b
       INNER JOIN categories c ON c.id = b.category_id
       WHERE b.user_id = ? AND b.year = ? AND b.month = ? AND c.is_archived = 0 AND c.type = 'EXPENSE'`,
      [userId, prevYear, prevMonth],
    );

    // Copy only budgets missing in the target month. The existence check
    // runs before the transaction; the INSERT itself re-checks with
    // WHERE NOT EXISTS, so two concurrent copies can never create a
    // duplicate (UNIQUE category_id + year + month) or fail the request.
    const existingTargets = await db.query<{ category_id: string }>(
      'SELECT category_id FROM budgets WHERE user_id = ? AND year = ? AND month = ?',
      [userId, input.year, input.month],
    );
    const existingCategoryIds = new Set(existingTargets.map((row) => row.category_id));
    const toCopy = previousBudgets.filter((prev) => !existingCategoryIds.has(prev.category_id));

    const now = new Date().toISOString();
    await db.transaction(async (tx) => {
      for (const prev of toCopy) {
        await tx.run(
          `INSERT INTO budgets (id, user_id, category_id, year, month, limit_cents, created_at, updated_at)
           SELECT ?, ?, ?, ?, ?, ?, ?, ?
           WHERE NOT EXISTS (
             SELECT 1 FROM budgets
             WHERE user_id = ? AND category_id = ? AND year = ? AND month = ?
           )`,
          [
            randomUUID(),
            userId,
            prev.category_id,
            input.year,
            input.month,
            Number(prev.limit_cents),
            now,
            now,
            userId,
            prev.category_id,
            input.year,
            input.month,
          ],
        );
      }
    });

    const items = await getBudgetProgressItems(db, userId, input.year, input.month);
    const response: CopyPreviousBudgetsResponseDto = {
      copiedCount: toCopy.length,
      items,
    };
    return reply.code(200).send(response);
  });
}
