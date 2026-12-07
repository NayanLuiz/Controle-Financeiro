// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TransactionDto } from '../../src/shared/contracts/index.js';

// O mock substitui só o apiClient e o listener; o restante do módulo
// (ApiRequestError, etc.) continua sendo o original.
const apiMocks = vi.hoisted(() => {
  const longDescriptionTx = {
    id: 'tx-1',
    type: 'EXPENSE',
    amountCents: 12345,
    date: '2026-12-06',
    description: 'Supermercado semanal',
    categoryId: 'cat-1',
    categoryName: 'Alimentação',
    categoryColor: '#16a34a',
    categoryIsArchived: false,
    status: 'PAID',
    isRecurring: false,
    recurringGroupId: null,
    createdAt: '2026-12-06T10:00:00.000Z',
  } satisfies TransactionDto;
  return {
    longDescriptionTx,
    logout: vi.fn(async () => undefined),
    getSession: vi.fn(async () => ({
      authenticated: true,
      user: { id: 'u1', name: 'Conta Teste', username: 'teste' },
    })),
    listCategories: vi.fn(async () => ({ items: [] })),
    getDashboard: vi.fn(async () => ({
      month: 12,
      year: 2026,
      summary: {
        totalIncomeCents: 0,
        totalExpenseCents: 0,
        netBalanceCents: 0,
        totalBudgetedCents: 0,
        totalBudgetSpentCents: 0,
      },
      cashFlow: { totalIncomeCents: 0, totalExpenseCents: 0 },
      categoryBreakdown: [],
      budgetProgress: [],
      dailyTrend: [],
      recentTransactions: [],
    })),
    listTransactions: vi.fn(async () => ({
      items: [longDescriptionTx],
      meta: { totalItems: 1, totalPages: 1, currentPage: 1, pageSize: 20 },
      filteredSummary: { incomeCents: 0, expenseCents: 96700 },
      pendingSummary: {
        pendingExpenseCents: 4990,
        pendingIncomeCents: 0,
        pendingExpenseCount: 1,
        pendingIncomeCount: 0,
      },
    })),
    getAuthConfig: vi.fn(async () => ({ registrationEnabled: false })),
    changePassword: vi.fn(async () => undefined),
    exportTransactionsCsvUrl: vi.fn(() => '/api/transactions/export?month=12&year=2026'),
  };
});

vi.mock('../../src/client/api/client.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/client/api/client.js')>();
  return {
    ...actual,
    setUnauthorizedListener: vi.fn(),
    apiClient: {
      getSession: apiMocks.getSession,
      listCategories: apiMocks.listCategories,
      getDashboard: apiMocks.getDashboard,
      listTransactions: apiMocks.listTransactions,
      getAuthConfig: apiMocks.getAuthConfig,
      logout: apiMocks.logout,
      changePassword: apiMocks.changePassword,
      exportTransactionsCsvUrl: apiMocks.exportTransactionsCsvUrl,
    },
  };
});

async function renderAuthenticatedApp() {
  const { App } = await import('../../src/client/App.js');
  render(<App />);
  const menuButton = await screen.findByLabelText('Abrir menu da conta');
  return { menuButton };
}

describe('UI: menu da conta no mobile (drawer)', () => {
  it('abre e fecha o drawer pelo botão do cabeçalho, pelo fundo e com Escape', async () => {
    const { menuButton } = await renderAuthenticatedApp();
    const sidebar = document.getElementById('app-sidebar');
    expect(menuButton.getAttribute('aria-expanded')).toBe('false');
    expect(sidebar?.className).not.toContain('app-sidebar--drawer-open');

    fireEvent.click(menuButton);
    expect(menuButton.getAttribute('aria-expanded')).toBe('true');
    expect(sidebar?.className).toContain('app-sidebar--drawer-open');
    expect(screen.getByLabelText('Fechar menu da conta')).toBeDefined();

    fireEvent.click(screen.getByLabelText('Fechar menu da conta'));
    expect(menuButton.getAttribute('aria-expanded')).toBe('false');
    expect(sidebar?.className).not.toContain('app-sidebar--drawer-open');

    fireEvent.click(menuButton);
    expect(menuButton.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(menuButton.getAttribute('aria-expanded')).toBe('false');
  });

  it('alcança "Alterar senha" pelo menu no mobile e abre o modal', async () => {
    const { menuButton } = await renderAuthenticatedApp();

    fireEvent.click(menuButton);
    fireEvent.click(screen.getByRole('button', { name: 'Alterar senha' }));

    expect(screen.getByRole('heading', { name: 'Alterar senha' })).toBeDefined();
    expect(screen.getByLabelText(/Senha atual/i)).toBeDefined();
    // O drawer fecha ao abrir o modal.
    expect(menuButton.getAttribute('aria-expanded')).toBe('false');
  });

  it('sai da conta pelo menu no mobile e volta para o login', async () => {
    const { menuButton } = await renderAuthenticatedApp();

    fireEvent.click(menuButton);
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));

    await waitFor(() => {
      expect(screen.getByText('Entrar no FinPulse')).toBeDefined();
    });
    expect(apiMocks.logout).toHaveBeenCalled();
  });
});

describe('UI: lista de transações no mobile (2 linhas)', () => {
  it('exibe a descrição completa em até 2 linhas e o Total Pago sem quebra', async () => {
    const { TransactionsView } = await import('../../src/client/features/TransactionsView.js');

    const { container } = render(
      <TransactionsView
        month={12}
        year={2026}
        categories={[]}
        onOpenNewTransaction={vi.fn()}
        onEditTransaction={vi.fn()}
        onDataChanged={vi.fn()}
      />,
    );

    const description = await screen.findByText('Supermercado semanal');
    expect(description.className).toContain('stitch-tx-desc');
    // A descrição não usa mais ellipsis de 1 linha: o texto completo fica
    // no DOM e o CSS permite até 2 linhas (.stitch-tx-desc).
    expect(description.textContent).toBe('Supermercado semanal');

    const flowValue = container.querySelector('.stitch-flow-value');
    expect(flowValue?.textContent).toContain('- R$ 967,00');
    expect(container.querySelector('.stitch-tx-item .stitch-tx-meta')).not.toBeNull();
    expect(container.querySelector('.stitch-filter-chips')).not.toBeNull();
  });
});
