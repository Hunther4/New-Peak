<div align="center">

<img src="assets/banner.svg" alt="New Peak — Plataforma de Preparación PAES y Práctica Deliberada" width="100%" />

[![CI](https://github.com/Hunther4/New-Peak/actions/workflows/ci.yml/badge.svg)](https://github.com/Hunther4/New-Peak/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.11+-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-009688?style=flat-square&logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-4-38B2AC?style=flat-square&logo=tailwindcss&logoColor=white)
![License](https://img.shields.io/badge/License-Personal%20Non--Commercial-orange?style=flat-square)

</div>

**New Peak** (`v1.2.0`) es una plataforma de estudio self-hosted diseñada para preparar la **PAES** (Prueba de Acceso a la Educación Superior de Chile) y entrenar habilidades cognitivas mediante práctica deliberada.

En lugar de resolver guías al azar, New Peak mide en qué nivel real estás, detecta exactamente qué te cuesta y te programa qué repasar y cuándo, todo corriendo en tu propio equipo con tus datos en local.

---

## Arquitectura

<p align="center">
  <img src="assets/architecture.svg" alt="Arquitectura de New Peak" width="100%" />
</p>

---

## Cómo funciona (módulos principales)

- **Ensayos y Práctica PAES (`M1`, `M2`, `Lectura`, `Ciencias`):** Banco de más de 1.100 preguntas con renderizado matemático (`KaTeX`), atajos de teclado y cálculo de puntaje basado en curvas oficiales DEMRE.
- **Estimación de Nivel Real (3PL IRT):** En vez de contar solo cuántas buenas sacaste, estima tu habilidad real ($\theta$) considerando qué tan difícil es cada pregunta, cuánto discrimina y la probabilidad de adivinar.
- **Repaso Inteligente (FSRS):** Algoritmo de repetición espaciada que calcula cuándo estás a punto de olvidar un subtema y te lo vuelve a mostrar en el momento óptimo.
- **Cuaderno Negro de Errores:** Guarda automáticamente las preguntas que fallas, las agrupa por tipo de equivocación y permite sesiones de repaso enfocadas solo en tus puntos débiles.
- **Rutina Semanal:** Barra de planificación con presets configurables para organizar qué estudiar cada día sin perder tiempo decidiendo.
- **Gimnasio Cognitivo:** Entrenamiento corto de cálculo mental, memoria de trabajo (*Dual N-Back*) y resistencia cognitiva.
- **Coach Socrático (IA opcional):** Tutor que te guía con pistas en vez de darte la respuesta directa, apoyado en temarios DEMRE (ChromaDB RAG) y compatible con Groq, OpenRouter, GeneralCompute o **LM Studio local**.
- **Privacidad y Multi-Usuario:** Base de datos SQLite local, login con llaves de dispositivo (`WebCrypto ECDSA P-256`), aislamiento de datos por usuario, CSP con nonce por request y protección contra abuso con SlowAPI.

---

## Hoja de Ruta

- **App nativa para Android (próximamente):** Llevar New Peak a una aplicación Android descargable e instalable directamente en el teléfono, para estudiar y sincronizar sin necesidad de configurar ni levantar el servidor local en PC.

---

## Inicio Rápido (Windows)

### Requisitos
- **Windows** con PowerShell 5.1+
- **Python 3.11+** (entorno virtual en `backend/venv`)
- **Node.js 22+** y [pnpm](https://pnpm.io/)

### Lanzamiento en 1 comando

Desde la raíz del proyecto (CMD o PowerShell):

```powershell
.\paes.ps1
```

También disponibles como accesos directos desde CMD/PowerShell:

```cmd
paes
peak
teseo
```

El lanzador verifica dependencias y puertos (`8000` y `7700`), levanta FastAPI + Vite y abre la aplicación automáticamente:

- **Frontend:** http://localhost:7700
- **API OpenAPI:** http://127.0.0.1:8000/docs

---

## Configuración

Las variables de entorno se cargan desde `backend/.env` (plantilla en [`backend/.env.example`](backend/.env.example)):

| Variable | Descripción | Default |
| :--- | :--- | :--- |
| `DATABASE_URL` | Cadena de conexión SQLite | `sqlite:///./peak.db` |
| `GROQ_API_KEY` | API key opcional de Groq (Coach Socrático) | `""` |
| `OPENROUTER_API_KEY` | API key opcional de OpenRouter | `""` |
| `GENERALCOMPUTE_API_KEY` | API key opcional de GeneralCompute | `""` |
| `LM_STUDIO_BASE_URL` | Endpoint local compatible con OpenAI | `http://127.0.0.1:1234/v1` |
| `DISABLE_AUTH` | Bypass de auth solo para dev local (bloqueado si `PRODUCTION=1`) | `0` |

---

## Pruebas y Calidad

Los quality gates corren automáticamente en GitHub Actions (`.github/workflows/ci.yml`).

```bash
# Backend (desde backend/ — 76 archivos de test, cobertura mínima 72%)
python -m pytest --cov=api --cov=core --cov=models --cov=services --cov-report=term-missing
ruff check .

# Frontend (desde frontend/ — 34 archivos de test Vitest)
pnpm run test:coverage
pnpm run build
```

---

## Estructura

```text
├── backend/
│   ├── api/              # Endpoints REST (auth, paes, coach, models, gym)
│   ├── core/             # Seguridad, ECDSA, sesiones, middleware, RAG, router LLM
│   ├── models/           # Esquemas SQLModel
│   ├── services/         # Motor 3PL IRT, FSRS y lógica PAES
│   ├── migrations/       # Migraciones idempotentes
│   └── tests/            # Suite Pytest
├── frontend/
│   └── src/              # React 19, Zustand slices, WebCrypto, páginas y tests
├── assets/               # Banner y diagrama de arquitectura SVG
├── openspec/             # Especificaciones y tracking del programa multi-usuario
├── Dockerfile            # Contenedor unificado
└── paes.ps1              # Orquestador local Windows
```

---

## Licencia

Este proyecto se distribuye bajo la **[Licencia de Uso Personal, Local y No Comercial](LICENSE)**. Uso estrictamente local y personal; prohibida la redistribución pública, uso comercial o despliegue como SaaS sin autorización expresa del autor.
