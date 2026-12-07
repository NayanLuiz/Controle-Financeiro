import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { UserDto } from '../../shared/contracts/index.js';
import { ApiRequestError, apiClient } from '../api/client.js';

export interface LoginViewProps {
  readonly onAuthenticated: (user?: UserDto) => void;
}

export function LoginView({ onAuthenticated }: LoginViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [registrationEnabled, setRegistrationEnabled] = useState<boolean | null>(null);
  const [name, setName] = useState<string>('');
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [lockoutSeconds, setLockoutSeconds] = useState<number>(0);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    apiClient
      .getAuthConfig()
      .then((config) => {
        if (active) {
          setRegistrationEnabled(config.registrationEnabled);
        }
      })
      .catch(() => {
        // If the config cannot be read, keep registration hidden: the server
        // is the authority and rejects the request with 403 when disabled.
        if (active) {
          setRegistrationEnabled(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    passwordInputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (lockoutSeconds <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setLockoutSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutSeconds]);

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setErrorMessage(null);
  };

  const getPasswordStrength = (pass: string) => {
    if (!pass) return { score: 0, label: 'Aguardando' };
    let score = 0;
    if (pass.length >= 4) score++;
    if (pass.length >= 8) score++;
    if (/[0-9]/.test(pass) && /[a-zA-Z]/.test(pass)) score++;
    if (/[^A-Za-z0-9]/.test(pass)) score++;

    const labels = ['Muito fraca', 'Razoável', 'Boa', 'Forte', 'Excelente'];
    return { score, label: labels[score] ?? 'Boa' };
  };

  const passwordStrength = getPasswordStrength(password);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (lockoutSeconds > 0 || isSubmitting) {
      return;
    }

    setErrorMessage(null);

    if (mode === 'register') {
      if (name.trim().length < 2) {
        setErrorMessage('Informe seu nome (mínimo de 2 caracteres).');
        return;
      }
      if (username.trim().length < 3) {
        setErrorMessage('Escolha um nome de usuário com pelo menos 3 caracteres.');
        return;
      }
      if (password.length < 4) {
        setErrorMessage('Crie uma senha com pelo menos 4 caracteres.');
        return;
      }
    } else if (!password.trim()) {
      setErrorMessage('Informe a senha de acesso.');
      passwordInputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'register') {
        const res = await apiClient.register({
          name: name.trim(),
          username: username.trim(),
          password,
        });
        onAuthenticated(res.user);
      } else {
        const trimmedUsername = username.trim();
        const res = await apiClient.login({
          ...(trimmedUsername.length > 0 ? { username: trimmedUsername } : {}),
          password,
        });
        onAuthenticated(res.user);
      }
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.status === 429 && err.retryAfterSeconds) {
          setLockoutSeconds(err.retryAfterSeconds);
        }
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Não foi possível conectar ao servidor.');
      }
      passwordInputRef.current?.focus();
    } finally {
      setIsSubmitting(false);
    }
  };

  const isDisabled = isSubmitting || lockoutSeconds > 0;

  return (
    <main className="auth-shell">
      <div className="stitch-auth-container">
        {/* Stitch Brand Header */}
        <div className="stitch-auth-header">
          <div className="stitch-brand-logo-card">
            <span
              className="material-symbols-outlined"
              style={{ fontSize: '32px', fontVariationSettings: "'FILL' 1" }}
            >
              insights
            </span>
          </div>
          <div className="stitch-auth-badge">
            <span
              style={{
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                background: 'var(--color-secondary)',
                display: 'inline-block',
              }}
            />
            FinPulse Web &amp; Mobile
          </div>
          <h1 className="page-title" style={{ fontSize: '1.75rem', marginBottom: '0.25rem' }}>
            FinPulse
          </h1>
          <p className="page-subtitle" style={{ textAlign: 'center', marginTop: 0 }}>
            Seu controle financeiro com clareza, serenidade e precisão diária.
          </p>
        </div>

        {/* Segmented Control Tab Switcher */}
        <div className="stitch-segmented-tab" role="tablist" aria-label="Modo de acesso">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`stitch-tab-btn ${mode === 'login' ? 'active' : ''}`}
            onClick={() => switchMode('login')}
          >
            <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>
              lock_open
            </span>
            <span>Entrar</span>
          </button>
          {registrationEnabled && (
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`stitch-tab-btn ${mode === 'register' ? 'active' : ''}`}
              onClick={() => switchMode('register')}
            >
              <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>
                person_add
              </span>
              <span>Criar conta</span>
            </button>
          )}
        </div>

        {/* Interactive Form Card */}
        <div className="stitch-card" style={{ padding: '1.5rem' }}>
          <form
            onSubmit={(e) => void handleSubmit(e)}
            noValidate
            style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}
          >
            {mode === 'register' && (
              <div className="field-group">
                <label
                  htmlFor="auth-name-input"
                  className="field-label"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '0.85rem',
                  }}
                >
                  <span>Seu Nome Completo</span>
                  <span style={{ color: 'var(--color-text-muted)', fontSize: '0.75rem' }}>
                    Como quer ser chamado
                  </span>
                </label>
                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                  <span
                    className="material-symbols-outlined"
                    style={{
                      position: 'absolute',
                      left: '12px',
                      color: 'var(--color-outline)',
                      fontSize: '20px',
                      pointerEvents: 'none',
                    }}
                  >
                    badge
                  </span>
                  <input
                    id="auth-name-input"
                    type="text"
                    className="input-control"
                    style={{ width: '100%', paddingLeft: '2.5rem', height: '48px' }}
                    placeholder="Ex.: Ana Luiza Vieira"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={isDisabled}
                    autoComplete="name"
                  />
                </div>
              </div>
            )}

            <div className="field-group">
              <label
                htmlFor="auth-username-input"
                className="field-label"
                style={{ fontSize: '0.85rem' }}
              >
                {mode === 'register' ? 'E-mail ou Usuário de acesso' : 'Usuário ou E-mail'}
              </label>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <span
                  className="material-symbols-outlined"
                  style={{
                    position: 'absolute',
                    left: '12px',
                    color: 'var(--color-outline)',
                    fontSize: '20px',
                    pointerEvents: 'none',
                  }}
                >
                  alternate_email
                </span>
                <input
                  id="auth-username-input"
                  type="text"
                  className="input-control"
                  style={{ width: '100%', paddingLeft: '2.5rem', height: '48px' }}
                  placeholder={
                    mode === 'register' ? 'seu@email.com ou usuario' : 'em branco = conta principal'
                  }
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={isDisabled}
                  autoComplete="username"
                />
              </div>
            </div>

            <div className="field-group">
              <div className="auth-field-header">
                <label
                  htmlFor="login-password-input"
                  className="field-label"
                  style={{ fontSize: '0.85rem' }}
                >
                  Senha de acesso
                </label>
                {mode === 'login' && (
                  <span
                    className="auth-field-hint"
                    title="A senha da conta principal é definida pela variável APP_PASSWORD do servidor. Contas cadastradas podem trocar a senha depois de entrar, no menu do usuário."
                  >
                    Esqueceu a senha? Altere a variável APP_PASSWORD e reinicie o servidor.
                  </span>
                )}
              </div>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <span
                  className="material-symbols-outlined"
                  style={{
                    position: 'absolute',
                    left: '12px',
                    color: 'var(--color-outline)',
                    fontSize: '20px',
                    pointerEvents: 'none',
                  }}
                >
                  key
                </span>
                <input
                  ref={passwordInputRef}
                  id="login-password-input"
                  type={showPassword ? 'text' : 'password'}
                  className="input-control"
                  style={{
                    width: '100%',
                    paddingLeft: '2.5rem',
                    paddingRight: '2.75rem',
                    height: '48px',
                  }}
                  placeholder={
                    mode === 'register' ? 'Crie sua senha segura' : 'Digite sua senha secreta'
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isDisabled}
                  aria-invalid={errorMessage ? 'true' : 'false'}
                  aria-describedby={errorMessage ? 'login-error-msg' : undefined}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                />
                <button
                  type="button"
                  style={{
                    position: 'absolute',
                    right: '8px',
                    background: 'none',
                    border: 0,
                    cursor: 'pointer',
                    color: 'var(--color-on-surface-variant)',
                    padding: '6px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                >
                  <span className="material-symbols-outlined" style={{ fontSize: '20px' }}>
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>

              {/* Password Strength Indicator */}
              {mode === 'register' && password.length > 0 && (
                <div
                  style={{
                    marginTop: '0.5rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.35rem',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.75rem',
                      color: 'var(--color-text-secondary)',
                    }}
                  >
                    <span>Força da credencial:</span>
                    <span style={{ fontWeight: 600, color: 'var(--color-primary)' }}>
                      {passwordStrength.label}
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      gap: '4px',
                      height: '5px',
                      background: 'var(--color-surface-dim)',
                      borderRadius: '9999px',
                      overflow: 'hidden',
                    }}
                  >
                    {[1, 2, 3, 4].map((step) => (
                      <div
                        key={step}
                        style={{
                          flex: 1,
                          background:
                            step <= passwordStrength.score
                              ? step <= 2
                                ? 'var(--color-tertiary-container)'
                                : 'var(--color-secondary)'
                              : 'transparent',
                          transition: 'background 0.3s ease',
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            {errorMessage && (
              <div id="login-error-msg" className="alert-banner" role="alert" aria-live="assertive">
                {errorMessage}
                {lockoutSeconds > 0 && (
                  <div className="tabular-nums" style={{ marginTop: '0.25rem' }}>
                    Tempo restante: {lockoutSeconds}s
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              style={{
                width: '100%',
                height: '48px',
                fontSize: '0.95rem',
                fontWeight: 700,
                marginTop: '0.5rem',
                borderRadius: '12px',
              }}
              disabled={isDisabled}
            >
              {isSubmitting ? (
                <>
                  <span
                    className="material-symbols-outlined"
                    style={{ animation: 'spin 1s linear infinite' }}
                  >
                    progress_activity
                  </span>
                  <span>Autenticando...</span>
                </>
              ) : (
                <>
                  <span>
                    {mode === 'register' ? 'Criar minha conta no FinPulse' : 'Entrar no FinPulse'}
                  </span>
                  <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>
                    arrow_forward
                  </span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Bank-Grade Security Banner */}
        <div className="stitch-trust-banner">
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              background: 'var(--color-secondary)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <span
              className="material-symbols-outlined"
              style={{ fontSize: '20px', fontVariationSettings: "'FILL' 1" }}
            >
              encrypted
            </span>
          </div>
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontWeight: 700,
                fontSize: '0.85rem',
                color: 'var(--color-secondary)',
              }}
            >
              <span>Seus dados ficam com você</span>
              <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>
                verified_user
              </span>
            </div>
            <p
              style={{
                margin: '0.2rem 0 0',
                fontSize: '0.75rem',
                color: 'var(--color-text-secondary)',
                lineHeight: 1.4,
              }}
            >
              O FinPulse é auto-hospedado: seus lançamentos ficam no seu servidor e não são enviados
              para serviços de terceiros. O acesso é protegido por senha, com sessão de 7 dias e
              bloqueio temporário após 5 tentativas incorretas.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
