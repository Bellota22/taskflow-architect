# ADR-0001 — API en NestJS con capas explícitas y patrones con propósito

- **Estado**: aceptado
- **Fecha**: 2026-01
- **Contexto**: servicio A del reto (CRUD de tareas, JWT, SOLID y al menos dos patrones
  evaluados rigurosamente).

## Decisión

Construir la API con **NestJS 11 + TypeScript estricto**, organizada por módulos de
feature (`auth`, `tasks`, `reports`, `health`) y, dentro de cada uno, en cuatro capas:

| Capa | Responsabilidad | Puede importar |
| --- | --- | --- |
| `domain` | Entidades, value objects, políticas, puertos (interfaces) y errores de dominio | nada de Nest/HTTP/`pg` |
| `application` | Casos de uso orquestando puertos | `domain` |
| `infrastructure` | Adaptadores: PostgreSQL, Redis, HTTP, bcrypt, reloj | `domain` + librerías |
| `presentation` | Controllers, DTOs con `class-validator`, guards, filtros | `application` + Nest |

Patrones aplicados y para qué sirve cada uno (no decorativos):

1. **Repository** — `TaskRepository` y `UserRepository` son puertos de dominio; los
   adaptadores `Postgres*Repository` concentran el SQL y los `InMemory*Repository`
   permiten probar casos de uso sin base de datos. Si mañana se cambia a otro motor, no
   se toca ni un caso de uso.
2. **Dependency Injection** — el contenedor de Nest inyecta los adaptadores en los casos
   de uso a través de tokens (`TASK_REPOSITORY`, `USER_REPOSITORY`, `EVENT_PUBLISHER`,
   `PASSWORD_HASHER`, `CLOCK`). Los casos de uso nunca hacen `new` de infraestructura: es
   el mecanismo que hace cumplir la inversión de dependencias.
3. **Strategy** — la publicación de eventos es un puerto con tres estrategias
   (`RedisStreamEventPublisher`, `HttpEventPublisher`, `InMemoryEventPublisher`). El
   hashing de contraseñas también es una estrategia (`BcryptPasswordHasher`). Permite
   cambiar el canal o el algoritmo sin condicionales dispersos.
4. **Factory** — `EventPublisherFactory` elige la estrategia según `EVENT_PUBLISHER`;
   `TaskFactory` construye tareas con uuid, timestamps y valores por defecto válidos,
   concentrando las invariantes del dominio.
5. **Política de dominio (sin patrón formal, regla pura)** — `TaskStatusTransitionPolicy`
   encapsula las transiciones permitidas; una transición inválida lanza
   `InvalidTaskTransitionError` y el filtro global la traduce a `409 INVALID_TRANSITION`.

Validación y errores:

- `ValidationPipe` global (`whitelist`, `transform`, `forbidNonWhitelisted`) produce
  `400 VALIDATION_ERROR`.
- Los errores de dominio se mapean a códigos por un filtro de excepciones global con un
  envelope estable `{statusCode, code, message, details, path, timestamp}`.
- La configuración se valida al arrancar (`validate()` de `@nestjs/config`); la app falla
  rápido si falta una variable requerida. Cero credenciales en el código.

Persistencia con `pg` directo y migraciones SQL ordenadas al arrancar (idempotentes,
registradas en `schema_migrations`) en lugar de un ORM. Razón: menos magia, SQL explícito
y revisable, y el repositorio queda evidente como patrón.

## Alternativas consideradas

- **Express plano**: más liviano, pero la inyección de dependencias habría que construirla
  a mano y el reto evalúa precisamente estructura y DI. Descartado.
- **TypeORM/Prisma**: sincronización automática de esquema cómoda, pero agrega una capa
  que oculta el repositorio y complica tests deterministas. Descartado para el alcance
  del reto; migrar a un ORM como adaptador sería un cambio localizado por el puerto.
- **Arquitectura hexagonal completa con DTOs separados en exceso**: agrega ceremonia sin
  valor para el tamaño del reto; las cuatro capas ya aíslan dominio e infraestructura.

## Consecuencias

- **Positivas**: casos de uso testeables con dobles en memoria, cambios de infraestructura
  localizados, errores consistentes para el frontend.
- **Negativas**: más archivos que un CRUD monolítico; el mapeo DTO ↔ dominio es manual.
- **Verificación**: la suite de unit tests de `services/api` cubre política de
  transiciones, invariantes, casos de uso con repositorios falsos, factory de publishers,
  filtro de excepciones y guard JWT.
