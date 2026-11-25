# Auditoría de seguridad — PAES multi-usuario (nov 2026)

Documento de hallazgos verificados en código. Complementa `openspec/changes/multi-user-foundation/`.
Fuente: auditoría estricta por sub-agente + verificación manual de los 4 primeros hallazgos.

## CRÍTICO (verificado por lectura de código)

### 1. `POST /api/sessions/clear-all` borra los datos de TODOS los usuarios
- **Archivo:** `backend/api/routes/sessions.py:284-335`
- **Problema:** no recibe `principal`; ejecuta `DELETE FROM` sobre 15 tablas (`session`, `mentalrep`, `assessment`, `memorynumbersession`, `maththinkingsession`, `iqpracticesession`, `cognitivesession`, …) **sin `WHERE`**.
- **Explotable:** cualquier visitante con `confirm="DELETE_ALL_DATA"` borra la práctica de los 46 usuarios.
- **Fix:** exigir `principal` y filtrar por `user_id` (o gatear a owner hasta cerrar S8).

### 2. `GET /api/dashboard/timeline` filtra por skill, no por usuario
- **Archivo:** `backend/api/routes/dashboard.py:124-168`
- **Problema:** sin `principal`; query sin `.where(user_id == …)`. Devuelve `what_i_practiced`, `micro_error_found` y `ai_audit_log` de todos los usuarios.
- **Explotable:** cualquier visitante lee la práctica de todos.
- **Fix:** agregar `principal: Principal = UserPrincipalDep` y `.where(PracticeSession.user_id == principal.user_id)`.

### 3. El `device_id` se trunca a 12 caracteres
- **Archivo:** `backend/core/auth.py:258` (`clean_device = re.sub(... )[:12]`) y `:241-246` (la allowlist también trunca).
- **Problema:** el id real tiene 32 hex; el backend solo usa los primeros ~9 útiles. Dos devices que compartan esos 12 caracteres **resuelven al mismo usuario** (suplantación por colisión).
- **Fix:** dejar de truncar (usar el valor completo o un hash). **Ojo:** esto cambia los emails `user.<hash>@peak.local` y re-aprovisiona a los 45 usuarios existentes; requiere migración o aceptar re-aprovisionamiento.

### 4. Cualquiera sobrescribe las API keys globales de IA
- **Archivo:** `backend/api/routes/models.py:133-158`
- **Problema:** `PUT /api/models/keys/{provider}` no tiene guardia de admin y guarda en settings globales. `GET` devuelve estado enmascarado pero sin auth.
- **Fix:** gatear `PUT` a admin (mantener `GET` enmascarado).

### 5. `PEAK_BETA_MODE=1` en producción
- **Archivo:** `fly.toml:12`
- **Problema:** cualquier request con `X-Device-Id` obtiene cuenta auto-provisionada, sin token ni contraseña. La identidad es solo un header que el cliente escribe.
- **Nota:** NO quitar el flag a ciegas — es lo que hace funcionar la identidad por device. El problema es el truncado (punto 3) y la falta de firma, no el modo beta en sí.

## ALTO (verificado por el auditor, no re-corrí)

- **IDOR** en `routes/mental.py`, `routes/cognitive.py`, `routes/game_base.py`: lectura/escritura por id sin dueño.
- **`skills.py`**: `SkillLevelHistory` se lee por `skill_id` ignorando `user_id`.
- **`user_id` nullable en producción** vs NOT NULL en tests → los 117 fallos de CI son `IntegrityError` reales, no "deuda". Producción guarda huérfanos en silencio.
- **`core/database.py:11-19`**: si la DB no existe, copia `backend/peak.db` (con usuarios reales) como seed.
- **`/docs` y `/openapi.json` públicos** (no hay `DISABLE_DOCS=1` en `fly.toml`).

## MEDIO

- `.venv312` (166 MB) entra en la imagen Docker (`.dockerignore` no lo excluye).
- `conftest.py` pone `DISABLE_AUTH=1` autouse → los tests de auth no prueban auth.
- Scripts de seed hardcodean `user_id=1` (`seed_paes.py`, `seed_multidisciplinary.py`, `bank_importer.py`, `demre_batch_importer.py`, `seed_curriculum_expansion.py`).
- `test_paes_integration::test_socratic_tutor_step` devuelve 404 (regresión real).
- `.env` local tiene claves reales pero está untracked y excluido de git/Docker; no hay fugas en historial ni logs.

## BAJO / no auditable

- `admin.py` y `Admin.jsx` no existen en el checkout (gitignored): `_require_admin` y `X-Admin-Key` no se pudieron verificar. La app degrada bien.
- `test_security_headers::test_404` falla solo porque existe `frontend/dist` y el catch-all SPA devuelve 200.

## Plan de emergencia (antes de desplegar)

1. `clear-all`: exigir `principal` y borrar solo filas del usuario (o gatear a owner hasta S8). ~30 min.
2. `timeline`: agregar `principal` y filtrar por `user_id`. ~15 min.
3. `models/keys` PUT: guardia de admin. ~15 min.
4. `fly.toml`: agregar `DISABLE_DOCS='1'`. 1 línea.
5. Después: deploy de identidad, y recién entonces S8 completo.

## Riesgo a tener en cuenta

Mientras `user_id` siga nullable en producción, cada fix de escritura arregla filas nuevas pero no las huérfanas ya existentes — se necesita un backfill. Y el truncado a 12 chars, si se cambia, re-aprovisiona a todos los usuarios.
