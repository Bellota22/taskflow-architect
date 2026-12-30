import { ApiError } from './api-client';

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 'WORKER_UNAVAILABLE') {
      return 'El worker no está disponible. Intentalo nuevamente en unos segundos.';
    }
    return error.message;
  }

  if (error instanceof Error) return error.message;
  return 'Ocurrió un error inesperado.';
}
