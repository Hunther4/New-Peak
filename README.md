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

**New Peak** (`v1.2.0`) es una plataforma self-hosted de preparación para la **PAES** (Chile) y práctica deliberada. Combina estimación psicométrica **3PL IRT**, repetición espaciada **FSRS**, cuaderno de errores, gimnasio cognitivo y un coach socrático con RAG.

---

## Arquitectura

<p align="center">
  <img src="assets/architecture.svg" alt="Arquitectura de New Peak" width="100%" />
</p>

---

## Qué incluye

- **Psicometría 3PL IRT:** Estimación de habilidad latente ($\theta$) mediante Bayes EAP y Newton-Raphson MLE calibrada con escalas DEMRE.
- **Repetición Espaciada FSRS:** Planificación adaptativa por subtema (`Matemática M1/M2`, `Lectura`, `Ciencias`).
- **Cuaderno Negro de Errores:** Catálogo de preguntas falladas con clasificación por tipo de error y modo de repaso focalizado.
- **Rutina Semanal PAES:** Barra de planificación con presets configurables y seguimiento diario.
- **Gimnasio Cognitivo:** Cálculo mental, Dual N-Back y ejercicios de resistencia cognitiva con atajos de teclado.
- **Coach Socrático (RAG):** Asistente apoyado en ChromaDB y proveedores LLM configurables (Groq, OpenRouter, GeneralCompute o LM Studio local).
- **Seguridad y Multi-Usuario:** Autenticación por llave de dispositivo (`WebCrypto ECDSA P-256`), pantalla de login y auth gate, migración de propiedad por usuario, CSP con nonce por request y rate limiting con SlowAPI.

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
