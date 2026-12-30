const AUTH_STORAGE_KEY = 'taskflow.token';

export interface StoredAuth {
  token: string;
  email: string;
}

export function loadAuth(): StoredAuth | null {
  if (typeof localStorage === 'undefined') return null;

  try {
    const stored = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!stored) return null;

    const parsed = JSON.parse(stored) as Partial<StoredAuth>;
    if (typeof parsed.token !== 'string' || typeof parsed.email !== 'string') {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      return null;
    }

    return { token: parsed.token, email: parsed.email };
  } catch {
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } catch {
      // Storage may be unavailable; the in-memory session can still work.
    }
    return null;
  }
}

export function saveAuth(auth: StoredAuth): void {
  try {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(auth));
  } catch {
    // Storage may be disabled by the browser.
  }
}

export function clearAuth(): void {
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // Storage may be disabled by the browser.
  }
}
