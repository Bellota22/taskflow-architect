import { useState } from 'react';
import type { FormEvent } from 'react';
import { errorMessage } from '../lib/error-message';
import { useAuth } from '../state/auth-context';

type AuthMode = 'login' | 'register';
type FieldErrors = Partial<Record<'name' | 'email' | 'password', string>>;

export function AuthView() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const changeMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setFieldErrors({});
    setServerError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const errors: FieldErrors = {};

    if (mode === 'register' && (!name.trim() || name.trim().length > 80)) {
      errors.name = 'Ingresá un nombre de hasta 80 caracteres.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = 'Ingresá un email válido.';
    }
    if (mode === 'register' && password.length < 8) {
      errors.password = 'La contraseña debe tener al menos 8 caracteres.';
    } else if (mode === 'login' && !password) {
      errors.password = 'Ingresá tu contraseña.';
    }

    setFieldErrors(errors);
    setServerError(null);
    if (Object.keys(errors).length > 0) return;

    setPending(true);
    try {
      if (mode === 'login') {
        await login({ email, password });
      } else {
        await register({ name: name.trim(), email, password });
      }
    } catch (error) {
      setServerError(errorMessage(error));
    } finally {
      setPending(false);
    }
  };

  return (
    <main className="auth-layout">
      <section className="panel auth-panel" aria-labelledby="auth-title">
        <div className="auth-brand">
          <span className="brand-mark" aria-hidden="true">TF</span>
          <h1 id="auth-title">TaskFlow</h1>
        </div>
        <p className="auth-subtitle">Gestioná tus tareas y generá reportes de actividad.</p>

        <div className="segmented" role="group" aria-label="Acceso a la cuenta">
          <button type="button" aria-pressed={mode === 'login'} onClick={() => changeMode('login')}>
            Ingresar
          </button>
          <button type="button" aria-pressed={mode === 'register'} onClick={() => changeMode('register')}>
            Crear cuenta
          </button>
        </div>

        <form onSubmit={handleSubmit} aria-busy={pending} noValidate>
          {mode === 'register' && (
            <div className="field">
              <label htmlFor="auth-name">Nombre</label>
              <input
                id="auth-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
                maxLength={80}
                aria-invalid={Boolean(fieldErrors.name)}
              />
              {fieldErrors.name && <span className="field-error">{fieldErrors.name}</span>}
            </div>
          )}

          <div className="field">
            <label htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              aria-invalid={Boolean(fieldErrors.email)}
            />
            {fieldErrors.email && <span className="field-error">{fieldErrors.email}</span>}
          </div>

          <div className="field">
            <label htmlFor="auth-password">Contraseña</label>
            <input
              id="auth-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              aria-invalid={Boolean(fieldErrors.password)}
            />
            {mode === 'register' && !fieldErrors.password && (
              <span className="hint">Mínimo 8 caracteres.</span>
            )}
            {fieldErrors.password && <span className="field-error">{fieldErrors.password}</span>}
          </div>

          {serverError && <p className="error" role="alert">{serverError}</p>}
          <button type="submit" className="primary btn-block" disabled={pending}>
            {pending ? 'Procesando…' : mode === 'login' ? 'Ingresar' : 'Registrarme'}
          </button>
        </form>
      </section>
    </main>
  );
}
