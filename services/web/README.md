# TaskFlow Web

Frontend minimalista de TaskFlow: React 19, TypeScript estricto, Vite y TanStack Query v5. Consume la API compartida en `/api/v1` y no requiere un framework de UI ni un router.

## Desarrollo local

Requisitos: Node.js 22 y npm. La API debe escuchar en `http://localhost:3000`.

```bash
npm ci
npm run dev
```

Vite proxea `/api/*` a la API local sin modificar la ruta. La URL base se puede cambiar en tiempo de build con `VITE_API_BASE_URL`; `env.example` documenta su valor por defecto.

## Verificación

```bash
npm test
npm run typecheck
npm run build
npm run preview
```

Los tests usan Vitest en entorno Node y cubren el cliente HTTP, errores, expiración de sesión, transiciones, filtros y helpers de reportes.

## Funcionalidad

- Login y registro con validación inline. El registro inicia sesión automáticamente.
- Sesión JWT en `localStorage` (`taskflow.token`); un 401 limpia sesión y caché.
- CRUD de tareas, filtro por estado, paginación y acciones limitadas a las transiciones del contrato.
- Generación y consulta del último reporte JSON/CSV, métricas en tabla y descarga CSV mediante `Blob`.
- Estados de carga, vacío y error; errores de mutaciones junto a la acción correspondiente.

## Imagen Docker

Build multi-stage: compila con Node 22 y sirve `dist/` con Nginx unprivileged en el puerto 8080.

```bash
docker build -t taskflow-web .
docker run --rm -p 8080:8080 taskflow-web
```

Para cambiar la API embebida en el bundle:

```bash
docker build --build-arg VITE_API_BASE_URL=/api/v1 -t taskflow-web .
```

Dentro de la topología Compose, Nginx proxea `/api/` a `http://api:3000`, conserva el path, aplica fallback SPA y cachea los assets versionados de Vite.
