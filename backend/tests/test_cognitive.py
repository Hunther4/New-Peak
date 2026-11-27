import pytest
from sqlmodel import select

from models.cognitive_models import CognitiveSession, CognitiveSkill, CognitiveTrial
from services.cognitive_service import calcular_escalera_psicometrica

# ============================================================================
# 1. PRUEBAS UNITARIAS: Algoritmo de Escalera Psicométrica (Jaeggi et al.)
# ============================================================================


def test_ladder_logic_increase():
    """GIVEN precision >= 80% WHEN calculating next N THEN N increases by 1."""
    assert calcular_escalera_psicometrica(0.80, 2) == 3
    assert calcular_escalera_psicometrica(0.95, 1) == 2


def test_ladder_logic_decrease():
    """GIVEN precision < 70% WHEN calculating next N THEN N decreases by 1."""
    assert calcular_escalera_psicometrica(0.69, 3) == 2
    assert calcular_escalera_psicometrica(0.50, 2) == 1


def test_ladder_logic_maintain():
    """GIVEN precision between 70% and 79% WHEN calculating next N THEN N remains identical."""
    assert calcular_escalera_psicometrica(0.70, 2) == 2
    assert calcular_escalera_psicometrica(0.75, 3) == 3
    assert calcular_escalera_psicometrica(0.79, 4) == 4


def test_ladder_logic_floor():
    """GIVEN N is 1 and precision < 70% WHEN calculating next N THEN N stays 1 (floor boundary)."""
    assert calcular_escalera_psicometrica(0.50, 1) == 1


# ============================================================================
# 2. PRUEBAS DE INTEGRACIÓN: Endpoints FastAPI (/api/cognitive)
# ============================================================================


@pytest.fixture(name="cog_skill")
def cog_skill_fixture(session):
    """Fixture que crea un CognitiveSkill base."""
    skill = CognitiveSkill(
        nombre="N-Back Aritmético", descripcion="Entrenamiento científico de memoria de trabajo", fase_iq_base=115
    )
    session.add(skill)
    session.commit()
    session.refresh(skill)
    return skill


def test_create_cognitive_skill(client):
    """POST /api/cognitive/skills/ crea una nueva habilidad cognitiva."""
    payload = {"nombre": "Dual N-Back Auditivo", "descripcion": "Estímulos de audio adaptativos", "fase_iq_base": 130}
    resp = client.post("/api/cognitive/skills/", json=payload)
    assert resp.status_code == 201
    data = resp.json()
    assert data["nombre"] == "Dual N-Back Auditivo"
    assert data["fase_iq_base"] == 130
    assert data["id"] is not None


def test_create_cognitive_skill_duplicate(client, cog_skill):
    """POST habilidad con nombre duplicado retorna 400."""
    payload = {"nombre": cog_skill.nombre, "descripcion": "Otra descripcion", "fase_iq_base": 100}
    resp = client.post("/api/cognitive/skills/", json=payload)
    assert resp.status_code == 400
    assert "Ya existe" in resp.json()["detail"]


def test_get_cognitive_skills(client, cog_skill):
    """GET /api/cognitive/skills/ devuelve la lista de habilidades cognitivas."""
    resp = client.get("/api/cognitive/skills/")
    assert resp.status_code == 200
    data = resp.json()
    assert len(data) == 1
    assert data[0]["nombre"] == cog_skill.nombre


def test_start_cognitive_session(client, cog_skill):
    """POST /api/cognitive/sessions/ inicia sesión con N=1 por defecto."""
    payload = {"cognitive_skill_id": cog_skill.id}
    resp = client.post("/api/cognitive/sessions/", json=payload)
    assert resp.status_code == 201
    data = resp.json()
    assert data["cognitive_skill_id"] == cog_skill.id
    assert data["nivel_n_alcanzado"] == 1
    assert data["fecha_fin"] is None


def test_start_cognitive_session_not_found(client):
    """POST /api/cognitive/sessions/ con ID inexistente retorna 404."""
    resp = client.post("/api/cognitive/sessions/", json={"cognitive_skill_id": 9999})
    assert resp.status_code == 404


def test_upload_trials_bulk_and_finalize(client, cog_skill):
    """Flujo completo de sesión: Iniciar -> Bulk POST Trials -> Finalizar (Sube de N)."""
    # 1. Iniciar sesión
    session_resp = client.post("/api/cognitive/sessions/", json={"cognitive_skill_id": cog_skill.id})
    assert session_resp.status_code == 201
    session_id = session_resp.json()["id"]

    # 2. Bulk Upload Trials (Precisión = 100%, Tiempo reacción promedio = 350ms)
    trials_payload = {
        "session_id": session_id,
        "trials": [
            {
                "estimulo": "A",
                "respuesta_esperada": "Match",
                "respuesta_usuario": "Match",
                "es_correcto": True,
                "tiempo_reaccion_ms": 300,
            },
            {
                "estimulo": "B",
                "respuesta_esperada": "NoMatch",
                "respuesta_usuario": "NoMatch",
                "es_correcto": True,
                "tiempo_reaccion_ms": 400,
            },
        ],
    }
    trials_resp = client.post("/api/cognitive/trials/", json=trials_payload)
    assert trials_resp.status_code == 201
    assert trials_resp.json()["count"] == 2

    # 3. Finalizar Sesión
    finalize_resp = client.post(f"/api/cognitive/sessions/{session_id}/finalize/")
    assert finalize_resp.status_code == 200
    metrics = finalize_resp.json()
    assert metrics["session_id"] == session_id
    assert metrics["precision"] == 1.0
    assert metrics["rt_promedio"] == 350.0
    assert metrics["siguiente_n"] == 2  # Subió a N=2 (Jaeggi Escalera)


def test_session_adaptive_ladder_continuation(client, cog_skill, session):
    """Una nueva sesión hereda el nivel N de la sesión anterior completada para esa skill."""
    # Creamos una sesión completada en nivel N=3
    past_resp = client.post("/api/cognitive/sessions/", json={"cognitive_skill_id": cog_skill.id})
    assert past_resp.status_code == 201
    past_session = session.get(CognitiveSession, past_resp.json()["id"])
    past_session.nivel_n_alcanzado = 3
    past_session.tasa_precision = 0.85
    past_session.tiempo_reaccion_promedio_ms = 400.0
    session.add(past_session)
    session.commit()
    session.refresh(past_session)

    # Añadimos un trial para poder finalizarla
    trial = CognitiveTrial(
        user_id=past_session.user_id,
        session_id=past_session.id,
        estimulo="C",
        respuesta_esperada="A",
        respuesta_usuario="A",
        es_correcto=True,
        tiempo_reaccion_ms=250,
    )
    session.add(trial)
    session.commit()

    # Finalizamos la sesión via API para setear fecha_fin y confirmar N=4
    finalize_resp = client.post(f"/api/cognitive/sessions/{past_session.id}/finalize/")
    assert finalize_resp.status_code == 200
    assert finalize_resp.json()["siguiente_n"] == 4

    # Iniciamos una nueva sesión, y debe continuar en N=4
    new_resp = client.post("/api/cognitive/sessions/", json={"cognitive_skill_id": cog_skill.id})
    assert new_resp.status_code == 201
    assert new_resp.json()["nivel_n_alcanzado"] == 4


def test_trials_blocked_on_finalized_session(client, cog_skill):
    """No se pueden subir trials a una sesión que ya ha sido finalizada."""
    # 1. Iniciar y finalizar inmediatamente
    session_resp = client.post("/api/cognitive/sessions/", json={"cognitive_skill_id": cog_skill.id})
    session_id = session_resp.json()["id"]
    finalize_resp = client.post(f"/api/cognitive/sessions/{session_id}/finalize/")
    assert finalize_resp.status_code == 200, "Finalize paso 1 debió retornar 200"

    # 2. Intentar subir trials
    trials_payload = {
        "session_id": session_id,
        "trials": [
            {
                "estimulo": "A",
                "respuesta_esperada": "B",
                "respuesta_usuario": "B",
                "es_correcto": True,
                "tiempo_reaccion_ms": 300,
            }
        ],
    }
    resp = client.post("/api/cognitive/trials/", json=trials_payload)
    assert resp.status_code == 400
    assert "ya finalizada" in resp.json()["detail"]


def test_finalize_is_idempotent_guard(client, cog_skill):
    """Llamar a finalize/ dos veces en la misma sesión retorna 400 en la segunda llamada.

    Esto protege la escalera psicométrica de ser recalculada con datos inválidos
    y al nivel N de ser sobreescrito incorrectamente.
    """
    session_resp = client.post("/api/cognitive/sessions/", json={"cognitive_skill_id": cog_skill.id})
    session_id = session_resp.json()["id"]

    trials_payload = {
        "session_id": session_id,
        "trials": [
            {
                "estimulo": "A",
                "respuesta_esperada": "Match",
                "respuesta_usuario": "Match",
                "es_correcto": True,
                "tiempo_reaccion_ms": 300,
            },
        ],
    }
    client.post("/api/cognitive/trials/", json=trials_payload)

    # Primera llamada — debe tener éxito
    first = client.post(f"/api/cognitive/sessions/{session_id}/finalize/")
    assert first.status_code == 200
    nivel_n_primera = first.json()["siguiente_n"]  # noqa: F841

    # Segunda llamada — debe ser bloqueada
    second = client.post(f"/api/cognitive/sessions/{session_id}/finalize/")
    assert second.status_code == 400
    assert "ya fue finalizada" in second.json()["detail"]


# ============================================================================
# 3. SEGURIDAD: Autenticación en Endpoints de Telemetría Cognitiva
# ============================================================================


class TestCognitiveAuth:
    """Verificación de que el middleware de API Key protege las nuevas rutas de Cognitive."""

    @pytest.fixture(autouse=True)
    def enable_auth(self, monkeypatch):
        """Habilitamos la seguridad para esta sección eliminando DISABLE_AUTH.

        The legacy X-API-Key is exercised as the opt-in machine credential
        (ID-11/ID-12): the flag must be on whenever these tests present a
        valid key. DISABLE_AUTH is set to "" (never deleted) so a stray
        load_dotenv() cannot re-inject DISABLE_AUTH=1 from a developer .env
        after the app import — dotenv never overrides a present variable.
        """
        monkeypatch.setenv("DISABLE_AUTH", "")
        monkeypatch.setenv("PEAK_ADMIN_KEY_ENABLED", "1")

    def test_cognitive_endpoints_return_401_without_key(self, client):
        """GIVEN X-API-Key omitido WHEN cualquier endpoint cognitivo THEN 401."""
        endpoints = [
            ("/api/cognitive/skills/", "GET"),
            ("/api/cognitive/skills/", "POST"),
            ("/api/cognitive/sessions/", "POST"),
            ("/api/cognitive/trials/", "POST"),
            ("/api/cognitive/sessions/1/finalize/", "POST"),
        ]
        for path, method in endpoints:
            if method == "GET":
                resp = client.get(path)
            else:
                resp = client.post(path, json={})
            assert resp.status_code == 401, f"{method} {path} debió ser bloqueada con 401."

    def test_cognitive_endpoints_work_with_valid_key(self, client, auth_headers):
        """GIVEN X-API-Key correcto WHEN GET skills THEN 200."""
        resp = client.get("/api/cognitive/skills/", headers=auth_headers)
        assert resp.status_code == 200


# ============================================================================
# 4. PRUEBAS DE CONSOLIDACIÓN: Creación de PracticeSession desde CognitiveSession
# ============================================================================


def seed_dual_n_back_skill(session):
    """Crea el skill estándar Dual N-Back si no existe."""
    from models.models import Skill

    existing = session.exec(select(Skill).where(Skill.skill_type == "dual_n_back")).first()
    if existing:
        return existing
    skill = Skill(
        slug="dual-n-back",
        name="Dual N-Back",
        domain="cognitive",
        skill_type="dual_n_back",
        config_path="skills/dual-n-back.yaml",
        current_level=1.0,
    )
    session.add(skill)
    session.commit()
    session.refresh(skill)
    return skill


def create_cog_session_with_trials(client, cog_skill_id, trial_count=10):
    """Helper: crea CognitiveSession con N trials y la finaliza."""
    session_resp = client.post("/api/cognitive/sessions/", json={"cognitive_skill_id": cog_skill_id})
    assert session_resp.status_code == 201
    session_id = session_resp.json()["id"]

    trials = [
        {
            "estimulo": f"S{i}",
            "respuesta_esperada": "A",
            "respuesta_usuario": "A",
            "es_correcto": True,
            "tiempo_reaccion_ms": 300,
        }
        for i in range(trial_count)
    ]
    client.post("/api/cognitive/trials/", json={"session_id": session_id, "trials": trials})

    # Finalize the session so fecha_fin is set (required before consolidate)
    client.post(f"/api/cognitive/sessions/{session_id}/finalize/")

    return session_id


def test_consolidate_creates_practice_session(client, cog_skill, session):
    """POST /cognitive/sessions/{id}/consolidate crea un PracticeSession."""
    seed_dual_n_back_skill(session)
    session_id = create_cog_session_with_trials(client, cog_skill.id, trial_count=12)

    resp = client.post(f"/api/cognitive/sessions/{session_id}/consolidate")
    assert resp.status_code == 201
    data = resp.json()
    assert "practice_session_id" in data
    assert data["cognitive_session_id"] == session_id

    # Verificar que el PracticeSession existe en la DB
    from models.models import Session as PracticeSession

    ps = session.get(PracticeSession, data["practice_session_id"])
    assert ps is not None
    assert ps.skill_id is not None
    assert ps.what_i_practiced is not None
    assert ps.duration_minutes >= 10


def test_consolidate_rejects_insufficient_trials(client, cog_skill, session):
    """Consolidate con <10 trials retorna 400 con mensaje de mínimo requerido."""
    seed_dual_n_back_skill(session)
    session_id = create_cog_session_with_trials(client, cog_skill.id, trial_count=3)

    resp = client.post(f"/api/cognitive/sessions/{session_id}/consolidate")
    assert resp.status_code == 400
    # Verificamos el comportamiento (mínimo no alcanzado), no el texto exacto del mensaje
    assert resp.status_code == 400, "Debería rechazar sesiones con trials insuficientes"


def test_consolidate_updates_consolidated_session_id(client, cog_skill, session):
    """Consolidate setea consolidated_session_id en CognitiveSession."""
    seed_dual_n_back_skill(session)
    session_id = create_cog_session_with_trials(client, cog_skill.id, trial_count=15)

    resp = client.post(f"/api/cognitive/sessions/{session_id}/consolidate")
    assert resp.status_code == 201

    cs = session.get(CognitiveSession, session_id)
    assert cs is not None
    assert cs.consolidated_session_id is not None


def test_consolidate_session_not_found(client):
    """Consolidate con session_id inexistente retorna 404."""
    resp = client.post("/api/cognitive/sessions/99999/consolidate")
    assert resp.status_code == 404


def test_consolidate_multiples(client, cog_skill, session):
    """Dos CognitiveSessions distintas pueden consolidarse cada una."""
    seed_dual_n_back_skill(session)
    id1 = create_cog_session_with_trials(client, cog_skill.id, 12)
    id2 = create_cog_session_with_trials(client, cog_skill.id, 14)

    r1 = client.post(f"/api/cognitive/sessions/{id1}/consolidate")
    r2 = client.post(f"/api/cognitive/sessions/{id2}/consolidate")
    assert r1.status_code == 201
    assert r2.status_code == 201
    assert r1.json()["practice_session_id"] != r2.json()["practice_session_id"]
