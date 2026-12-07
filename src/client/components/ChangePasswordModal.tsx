import { type FormEvent, useEffect, useRef, useState } from 'react';
import { ApiRequestError, apiClient } from '../api/client.js';
import { useToast } from './Toast.js';

export interface ChangePasswordModalProps {
  readonly isOpen: boolean;
  /** True for the primary account, whose password lives in APP_PASSWORD. */
  readonly isEnvManaged: boolean;
  readonly onClose: () => void;
}

export function ChangePasswordModal({ isOpen, isEnvManaged, onClose }: ChangePasswordModalProps) {
  const toast = useToast();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const currentInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPasswords(false);
    setErrorMessage(null);
    const timer = setTimeout(() => currentInputRef.current?.focus(), 50);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    setErrorMessage(null);
    if (!currentPassword) {
      setErrorMessage('Informe a senha atual.');
      return;
    }
    if (newPassword.length < 4) {
      setErrorMessage('A nova senha deve ter pelo menos 4 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('A confirmação não confere com a nova senha.');
      return;
    }

    setIsSubmitting(true);
    try {
      await apiClient.changePassword({ currentPassword, newPassword });
      toast.success('Senha alterada. Suas outras sessões foram encerradas por segurança.');
      onClose();
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Não foi possível alterar a senha. Tente novamente.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !isSubmitting) {
          onClose();
        }
      }}
    >
      <dialog open className="modal-box" aria-labelledby="change-password-title">
        <h2 id="change-password-title" style={{ margin: '0 0 0.5rem', fontSize: '1.15rem' }}>
          Alterar senha
        </h2>

        {isEnvManaged ? (
          <>
            <p
              style={{
                color: 'var(--color-text-secondary)',
                fontSize: '0.925rem',
                lineHeight: 1.5,
              }}
            >
              A senha da conta principal é definida pela variável de ambiente{' '}
              <code>APP_PASSWORD</code> do servidor. Para trocá-la, altere o valor no ambiente e
              reinicie o servidor.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-primary" onClick={onClose}>
                Entendi
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={(event) => void handleSubmit(event)} noValidate>
            <div style={{ display: 'grid', gap: '0.85rem' }}>
              <div className="field-group">
                <label htmlFor="change-current-password" className="field-label">
                  Senha atual
                </label>
                <input
                  ref={currentInputRef}
                  id="change-current-password"
                  type={showPasswords ? 'text' : 'password'}
                  className="input-control"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  disabled={isSubmitting}
                  autoComplete="current-password"
                />
              </div>
              <div className="field-group">
                <label htmlFor="change-new-password" className="field-label">
                  Nova senha
                </label>
                <input
                  id="change-new-password"
                  type={showPasswords ? 'text' : 'password'}
                  className="input-control"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  disabled={isSubmitting}
                  autoComplete="new-password"
                />
              </div>
              <div className="field-group">
                <label htmlFor="change-confirm-password" className="field-label">
                  Confirmar nova senha
                </label>
                <input
                  id="change-confirm-password"
                  type={showPasswords ? 'text' : 'password'}
                  className="input-control"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  disabled={isSubmitting}
                  autoComplete="new-password"
                />
              </div>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={showPasswords}
                  onChange={(event) => setShowPasswords(event.target.checked)}
                />
                Mostrar senhas
              </label>

              {errorMessage && (
                <div className="alert-banner" role="alert" aria-live="assertive">
                  {errorMessage}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={onClose}
                  disabled={isSubmitting}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Alterando...' : 'Alterar senha'}
                </button>
              </div>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
