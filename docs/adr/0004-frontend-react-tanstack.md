# ADR-0004 — Frontend React mínimo con TanStack Query

- **Estado**: aceptado
- **Fecha**: 2026-01
- **Contexto**: servicio C del reto: consumir la API, ver tareas y disparar el reporte,
  con manejo limpio de estados y errores; sin evaluación de diseño gráfico.

## Decisión

**React 19 + Vite + TypeScript estricto**, con **@tanstack/react-query v5** como única
capa de estado del servidor. Sin router (la sesión decide qué vista se muestra) y sin
librería de UI: un CSS pequeño y legible.

- `src/lib/api-client.ts`: único punto de acceso HTTP. Normaliza cualquier fallo en
  `ApiError {status, code, message, details}` leyendo el envelope de error del contrato;
  los fallos de red se convierten en `NETWORK_ERROR`; un `401` emite un evento
  `auth-expired` que limpia la sesión y vuelve al login.
- **TanStack Query** maneja `loading`, `error`, reintentos y caché por `queryKey`
  (`['tasks', filtros]`). Las mutaciones (crear, editar, cambiar estado, eliminar)
  invalidan `['tasks']` para reflejar el estado real del servidor en lugar de mutarlo a
  mano. El botón de "Generar reporte" es una mutación explícita (`POST /reports`).
- `task-transitions.ts` replica la tabla de transiciones del contrato para mostrar solo
  botones válidos; la API sigue siendo la autoridad final (`409 INVALID_TRANSITION` se
  muestra igual como error inline).
- Token en `localStorage` con clave `taskflow.token`: suficiente para el reto; en
  producción se documenta cookie `httpOnly` + refresh (README, mejoras).
- El build se sirve con **Nginx unprivileged** (`nginxinc/nginx-unprivileged`), que
  ademas proxea `/api/` hacia `http://api:3000`, de modo que el frontend usa rutas
  relativas (`VITE_API_BASE_URL=/api/v1`) y no hay CORS.

## Alternativas consideradas

- **Redux/Zustand para todo**: estado del servidor y estado local mezclados; Query ya
  resuelve caché, reintentos y estados de carga.
- **`useEffect` + `useState` a mano**: más código repetitivo y propenso a carreras;
  peor manejo de errores.
- **Next.js**: innecesario para un SPA minimalista que depende de una API separada.

## Consecuencias

- **Positivas**: consumo de API declarativo, errores visibles y consistentes, build
  estático de un solo comando, tests de lógica pura sin DOM.
- **Negativas**: el cliente confía en la tabla de transiciones duplicada para la UX;
  el `401` global obliga a un manejo cuidadoso del ciclo de vida del token.
- **Verificación**: `vitest` sobre el api-client (éxito, envelope de error, 401, red),
  transiciones, helpers de CSV y filtros de query.
