import { useCallback, useEffect, useState } from 'react';
import type { CategoryDto, EntryType, TransactionDto, UserDto } from '../shared/contracts/index.js';
import { MAX_YEAR, MIN_YEAR } from '../shared/domain/civil-date.js';
import { apiClient, setUnauthorizedListener } from './api/client.js';
import { ChangePasswordModal } from './components/ChangePasswordModal.js';
import { MonthYearPicker } from './components/MonthYearPicker.js';
import { ToastProvider } from './components/Toast.js';
import { TransactionModal } from './components/TransactionModal.js';
import { BudgetsView } from './features/BudgetsView.js';
import { CategoriesView } from './features/CategoriesView.js';
import { DashboardView } from './features/DashboardView.js';
import { LoginView } from './features/LoginView.js';
import { TransactionsView } from './features/TransactionsView.js';

export type AppView = 'dashboard' | 'transactions' | 'budgets' | 'categories';

function readInitialPeriodFromUrl(): { month: number; year: number } {
  const now = new Date();
  const fallbackMonth = now.getMonth() + 1;
  const fallbackYear = Math.min(MAX_YEAR, Math.max(MIN_YEAR, now.getFullYear()));

  if (typeof window === 'undefined') {
    return { month: fallbackMonth, year: fallbackYear };
  }

  const params = new URLSearchParams(window.location.search);
  const m = Number.parseInt(params.get('month') ?? '', 10);
  const y = Number.parseInt(params.get('year') ?? '', 10);

  return {
    month: m >= 1 && m <= 12 ? m : fallbackMonth,
    year: y >= MIN_YEAR && y <= MAX_YEAR ? y : fallbackYear,
  };
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
  }
  return (name.trim().slice(0, 2) || 'FP').toUpperCase();
}

export function App() {
  const [authStatus, setAuthStatus] = useState<'checking' | 'authenticated' | 'unauthenticated'>(
    'checking',
  );
  const [currentUser, setCurrentUser] = useState<UserDto>({
    id: 'default-user',
    name: 'Conta Principal',
    username: 'admin',
  });
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [period, setPeriod] = useState<{ month: number; year: number }>(() =>
    readInitialPeriodFromUrl(),
  );
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [isTxModalOpen, setIsTxModalOpen] = useState<boolean>(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState<boolean>(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const [editingTx, setEditingTx] = useState<TransactionDto | null>(null);
  const [txFilterCategory, setTxFilterCategory] = useState<string>('');
  const [txFilterType, setTxFilterType] = useState<EntryType | ''>('');
  const [refreshTrigger, setRefreshTrigger] = useState<number>(0);
  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const savedTheme = window.localStorage.getItem('finpulse-theme');
    return savedTheme === 'dark';
  });

  const bumpRefresh = useCallback(() => {
    setRefreshTrigger((prev) => prev + 1);
  }, []);

  const closeMobileMenu = useCallback(() => {
    setIsMobileMenuOpen(false);
  }, []);

  // Fecha o drawer do menu da conta com Escape (só existe abaixo de 768px).
  useEffect(() => {
    if (!isMobileMenuOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMobileMenu();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileMenuOpen, closeMobileMenu]);

  const loadCategories = useCallback(async () => {
    try {
      const response = await apiClient.listCategories({ includeArchived: true });
      setCategories(response.items);
    } catch {
      // Handled by unauthorized listener or view level error
    }
  }, []);

  useEffect(() => {
    setUnauthorizedListener(() => {
      setAuthStatus('unauthenticated');
    });
    return () => setUnauthorizedListener(null);
  }, []);

  useEffect(() => {
    let active = true;
    apiClient
      .getSession()
      .then((res) => {
        if (active) {
          if (res.user) {
            setCurrentUser(res.user);
          }
          setAuthStatus('authenticated');
          void loadCategories();
        }
      })
      .catch(() => {
        if (active) {
          setAuthStatus('unauthenticated');
        }
      });
    return () => {
      active = false;
    };
  }, [loadCategories]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', isDarkTheme);
      window.localStorage.setItem('finpulse-theme', isDarkTheme ? 'dark' : 'light');
    }
  }, [isDarkTheme]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set('month', String(period.month));
    url.searchParams.set('year', String(period.year));
    window.history.replaceState({}, '', url.toString());
  }, [period]);

  useEffect(() => {
    if (authStatus !== 'authenticated') {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tagName = target?.tagName?.toLowerCase();
      if (
        isTxModalOpen ||
        tagName === 'input' ||
        tagName === 'textarea' ||
        tagName === 'select' ||
        tagName === 'button' ||
        target?.isContentEditable
      ) {
        return;
      }
      if ((event.key === 'n' || event.key === 'N') && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        setEditingTx(null);
        setIsTxModalOpen(true);
      }
      if (event.key === '1' && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        setActiveView('dashboard');
      } else if (event.key === '2' && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        setTxFilterCategory('');
        setTxFilterType('');
        setActiveView('transactions');
      } else if (event.key === '3' && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        setActiveView('budgets');
      } else if (event.key === '4' && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        setActiveView('categories');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [authStatus, isTxModalOpen]);

  const handleOpenNewTransaction = () => {
    setEditingTx(null);
    setIsTxModalOpen(true);
  };

  const handleLogout = async () => {
    closeMobileMenu();
    try {
      await apiClient.logout();
    } finally {
      // Logout now requires a valid session; if it already expired the
      // request fails with 401, but the local session is over either way.
      setCategories([]);
      setAuthStatus('unauthenticated');
    }
  };

  const handleOpenChangePassword = () => {
    closeMobileMenu();
    setIsChangePasswordOpen(true);
  };

  if (authStatus === 'checking') {
    return (
      <main className="auth-shell" aria-busy="true">
        <div className="card" style={{ padding: '2rem 2.5rem', textAlign: 'center' }}>
          <p style={{ margin: 0, fontWeight: 600 }}>Carregando sua conta financeira...</p>
        </div>
      </main>
    );
  }

  if (authStatus === 'unauthenticated') {
    return (
      <LoginView
        onAuthenticated={(user) => {
          if (user) {
            setCurrentUser(user);
          }
          setAuthStatus('authenticated');
          void loadCategories();
          bumpRefresh();
        }}
      />
    );
  }

  const viewTitle: Record<AppView, string> = {
    dashboard: 'Visão Geral',
    transactions: 'Transações',
    budgets: 'Orçamentos do Mês',
    categories: 'Categorias',
  };

  const viewSubtitle: Record<AppView, string> = {
    dashboard: `Olá, ${currentUser.name} — acompanhe seu fluxo de caixa e metas`,
    transactions: 'Histórico detalhado de receitas e despesas do período',
    budgets: 'Planejamento de limites mensais de gastos por categoria',
    categories: 'Organização de categorias de receitas e despesas da sua conta',
  };

  return (
    <ToastProvider>
      <div className="app-shell">
        <aside
          id="app-sidebar"
          className={isMobileMenuOpen ? 'app-sidebar app-sidebar--drawer-open' : 'app-sidebar'}
          aria-label="Menu principal"
        >
          <div className="brand-header sidebar-brand">
            <div className="brand-mark" aria-hidden="true">
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
              </svg>
            </div>
            <div>
              <div
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 800,
                  fontSize: '1.15rem',
                  letterSpacing: '-0.02em',
                }}
              >
                FinPulse
              </div>
              <div className="brand-caption">Sua vida financeira</div>
            </div>
          </div>

          <div className="sidebar-section-label">ESPAÇO DE TRABALHO</div>
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', justifyContent: 'flex-start', padding: '0.65rem 0.9rem' }}
            onClick={() => {
              closeMobileMenu();
              handleOpenNewTransaction();
            }}
          >
            <span style={{ fontSize: '1.1rem', lineHeight: 1 }}>+</span>
            <span>Nova Transação</span>
            <kbd className="kbd-shortcut" title="Atalho de teclado: tecla N">
              N
            </kbd>
          </button>

          <nav aria-label="Navegação lateral">
            <ul className="app-nav-list">
              <li>
                <button
                  type="button"
                  className="app-nav-btn"
                  aria-current={activeView === 'dashboard' ? 'page' : undefined}
                  onClick={() => {
                    closeMobileMenu();
                    setActiveView('dashboard');
                  }}
                >
                  <svg className="icon-svg" viewBox="0 0 24 24" aria-hidden="true">
                    <rect width="7" height="9" x="3" y="3" rx="1" />
                    <rect width="7" height="5" x="14" y="3" rx="1" />
                    <rect width="7" height="9" x="14" y="12" rx="1" />
                    <rect width="7" height="5" x="3" y="16" rx="1" />
                  </svg>
                  <span>Visão Geral</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="app-nav-btn"
                  aria-current={activeView === 'transactions' ? 'page' : undefined}
                  onClick={() => {
                    closeMobileMenu();
                    setTxFilterCategory('');
                    setTxFilterType('');
                    setActiveView('transactions');
                  }}
                >
                  <svg className="icon-svg" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
                  </svg>
                  <span>Transações</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="app-nav-btn"
                  aria-current={activeView === 'budgets' ? 'page' : undefined}
                  onClick={() => {
                    closeMobileMenu();
                    setActiveView('budgets');
                  }}
                >
                  <svg className="icon-svg" viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="12" cy="12" r="10" />
                    <circle cx="12" cy="12" r="6" />
                    <circle cx="12" cy="12" r="2" />
                  </svg>
                  <span>Orçamentos</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="app-nav-btn"
                  aria-current={activeView === 'categories' ? 'page' : undefined}
                  onClick={() => {
                    closeMobileMenu();
                    setActiveView('categories');
                  }}
                >
                  <svg className="icon-svg" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z" />
                    <path d="M7 7h.01" />
                  </svg>
                  <span>Categorias</span>
                </button>
              </li>
            </ul>
          </nav>

          <div className="user-profile-card">
            <div className="user-profile-row">
              <div className="user-avatar" aria-hidden="true">
                {getInitials(currentUser.name)}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: '0.875rem',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {currentUser.name}
                </div>
                <div
                  style={{
                    fontSize: '0.75rem',
                    color: 'var(--color-text-muted)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  @{currentUser.username}
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: '44px', padding: '0.3rem 0.5rem', fontSize: '0.75rem' }}
                onClick={() => {
                  closeMobileMenu();
                  setIsDarkTheme((prev) => !prev);
                }}
                aria-label={isDarkTheme ? 'Ativar tema claro' : 'Ativar tema escuro'}
              >
                {isDarkTheme ? 'Tema claro' : 'Tema escuro'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: '44px', padding: '0.3rem 0.5rem', fontSize: '0.75rem' }}
                onClick={() => void handleLogout()}
              >
                Sair
              </button>
            </div>

            <button
              type="button"
              className="btn btn-secondary"
              style={{
                width: '100%',
                minHeight: '44px',
                marginTop: '0.4rem',
                padding: '0.3rem 0.5rem',
                fontSize: '0.75rem',
              }}
              onClick={handleOpenChangePassword}
            >
              Alterar senha
            </button>

            <div className="sidebar-shortcuts-hint" aria-hidden="true">
              <span className="shortcut-tag">
                <kbd>N</kbd> Nova
              </span>
              <span className="shortcut-tag">
                <kbd>1-4</kbd> Telas
              </span>
            </div>
          </div>
        </aside>

        {isMobileMenuOpen && (
          <button
            type="button"
            className="mobile-menu-backdrop"
            aria-label="Fechar menu da conta"
            onClick={closeMobileMenu}
          />
        )}

        <div className="app-main">
          <header className="app-header">
            <div>
              <div className="header-eyebrow">
                FINPULSE / {activeView === 'dashboard' ? 'PAINEL' : 'ORGANIZAÇÃO'}
              </div>
              <h1 className="page-title">{viewTitle[activeView]}</h1>
              <p className="page-subtitle">{viewSubtitle[activeView]}</p>
            </div>

            <div className="header-actions">
              <button
                type="button"
                className="mobile-menu-button"
                aria-label="Abrir menu da conta"
                aria-expanded={isMobileMenuOpen}
                aria-controls="app-sidebar"
                title="Menu da conta"
                onClick={() => setIsMobileMenuOpen((prev) => !prev)}
              >
                <span className="user-avatar" aria-hidden="true">
                  {getInitials(currentUser.name)}
                </span>
              </button>

              {activeView !== 'categories' && (
                <MonthYearPicker month={period.month} year={period.year} onChange={setPeriod} />
              )}

              <button
                type="button"
                className="btn btn-secondary mobile-theme-button"
                onClick={() => setIsDarkTheme((prev) => !prev)}
                aria-label={isDarkTheme ? 'Ativar tema claro' : 'Ativar tema escuro'}
                title={isDarkTheme ? 'Ativar tema claro' : 'Ativar tema escuro'}
              >
                <span aria-hidden="true">{isDarkTheme ? '☀' : '☾'}</span>
              </button>

              <button
                type="button"
                className="btn btn-primary header-new-button"
                onClick={handleOpenNewTransaction}
              >
                <span aria-hidden="true">+</span> Nova transação
              </button>
            </div>
          </header>

          <main className="app-content">
            {activeView === 'dashboard' && (
              <DashboardView
                key={`dash-${refreshTrigger}-${currentUser.id}`}
                month={period.month}
                year={period.year}
                onOpenNewTransaction={handleOpenNewTransaction}
                onNavigateToBudgets={() => setActiveView('budgets')}
                onFilterByCategory={(categoryId, type) => {
                  setTxFilterCategory(categoryId);
                  setTxFilterType(type);
                  setActiveView('transactions');
                }}
                onNavigateToTransactions={() => setActiveView('transactions')}
                onEditTransaction={(tx) => {
                  setEditingTx(tx);
                  setIsTxModalOpen(true);
                }}
              />
            )}

            {activeView === 'transactions' && (
              <TransactionsView
                key={`tx-${refreshTrigger}-${currentUser.id}`}
                month={period.month}
                year={period.year}
                categories={categories}
                initialCategoryId={txFilterCategory}
                initialType={txFilterType}
                onOpenNewTransaction={handleOpenNewTransaction}
                onEditTransaction={(tx) => {
                  setEditingTx(tx);
                  setIsTxModalOpen(true);
                }}
                onDataChanged={bumpRefresh}
              />
            )}

            {activeView === 'budgets' && (
              <BudgetsView
                key={`budgets-${refreshTrigger}-${currentUser.id}`}
                month={period.month}
                year={period.year}
                onDataChanged={bumpRefresh}
              />
            )}

            {activeView === 'categories' && (
              <CategoriesView
                categories={categories}
                onCategoriesChanged={() => {
                  void loadCategories();
                  bumpRefresh();
                }}
              />
            )}
          </main>
        </div>

        <nav className="mobile-bottom-bar" aria-label="Navegação inferior">
          <button
            type="button"
            className="mobile-nav-btn"
            aria-current={activeView === 'dashboard' ? 'page' : undefined}
            onClick={() => setActiveView('dashboard')}
          >
            <svg className="icon-svg" viewBox="0 0 24 24" aria-hidden="true">
              <rect width="7" height="9" x="3" y="3" rx="1" />
              <rect width="7" height="5" x="14" y="3" rx="1" />
              <rect width="7" height="9" x="14" y="12" rx="1" />
              <rect width="7" height="5" x="3" y="16" rx="1" />
            </svg>
            <span>Início</span>
          </button>
          <button
            type="button"
            className="mobile-nav-btn"
            aria-current={activeView === 'transactions' ? 'page' : undefined}
            onClick={() => {
              setTxFilterCategory('');
              setTxFilterType('');
              setActiveView('transactions');
            }}
          >
            <svg className="icon-svg" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
            </svg>
            <span>Transações</span>
          </button>
          <button
            type="button"
            className="mobile-fab-btn"
            aria-label="Nova Transação"
            onClick={handleOpenNewTransaction}
          >
            <span style={{ fontSize: '1.25rem', lineHeight: 1 }}>+</span>
            <span>Lançar</span>
          </button>
          <button
            type="button"
            className="mobile-nav-btn"
            aria-current={activeView === 'budgets' ? 'page' : undefined}
            onClick={() => setActiveView('budgets')}
          >
            <svg className="icon-svg" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <circle cx="12" cy="12" r="6" />
              <circle cx="12" cy="12" r="2" />
            </svg>
            <span>Metas</span>
          </button>
          <button
            type="button"
            className="mobile-nav-btn"
            aria-current={activeView === 'categories' ? 'page' : undefined}
            onClick={() => setActiveView('categories')}
          >
            <svg className="icon-svg" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z" />
              <path d="M7 7h.01" />
            </svg>
            <span>Categorias</span>
          </button>
        </nav>

        <TransactionModal
          isOpen={isTxModalOpen}
          categories={categories}
          editingTransaction={editingTx}
          onClose={() => {
            setIsTxModalOpen(false);
            setEditingTx(null);
          }}
          onSaved={() => {
            bumpRefresh();
          }}
        />

        <ChangePasswordModal
          isOpen={isChangePasswordOpen}
          isEnvManaged={currentUser.username === 'admin'}
          onClose={() => setIsChangePasswordOpen(false)}
        />
      </div>
    </ToastProvider>
  );
}
