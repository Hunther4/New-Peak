import { useEffect, useState, useCallback, lazy, Suspense } from "react"
import { createBrowserRouter, RouterProvider } from "react-router"
import { useStore } from "./store/store"
import { ToastProvider } from "./components/ui"
import AppShell from "./components/layout/AppShell"
import Dashboard from "./pages/Dashboard"
import CognitiveGym from "./pages/CognitiveGym"
import Practice from "./pages/Practice"
import PaesStudy from "./pages/PaesStudy"
import { CruchAdmissionSimulator } from "./components/paes/CruchAdmissionSimulator"
import MetacognitionLab from "./pages/MetacognitionLab"
import Settings from "./pages/Settings"
// Admin es opcional: solo existe en el entorno local con PEAK_ADMIN_KEY. En un clon limpio
// (GitHub/CI) el módulo no está y la app igual compila.
const _adminModules = import.meta.glob("./pages/Admin.jsx")
const Admin = _adminModules["./pages/Admin.jsx"]
  ? lazy(_adminModules["./pages/Admin.jsx"])
  : null
import NotFound from "./pages/NotFound"
import WelcomeScreen from "./components/WelcomeScreen"
import LoginScreen from "./components/LoginScreen"
import EnrollmentScreen from "./components/EnrollmentScreen"

// Card spotlight effect — optimized for desktop with fine pointer
function useCardSpotlight() {
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return
    const hasFineHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    if (!hasFineHover || prefersReducedMotion) return

    let rafId = null
    const handleMouseMove = (e) => {
      const card = e.target.closest(".card")
      if (!card) return

      if (rafId) cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(() => {
        const rect = card.getBoundingClientRect()
        const x = ((e.clientX - rect.left) / rect.width) * 100
        const y = ((e.clientY - rect.top) / rect.height) * 100
        card.style.setProperty("--mouse-x", `${x}%`)
        card.style.setProperty("--mouse-y", `${y}%`)
      })
    }

    document.addEventListener("mousemove", handleMouseMove, { passive: true })
    return () => {
      document.removeEventListener("mousemove", handleMouseMove)
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [])
}

// Auth gate wrapper — restores session on mount, gates unauthenticated users
export function AuthGate({ children }) {
  const authStatus = useStore((s) => s.authStatus)
  const restoreSession = useStore((s) => s.restoreSession)
  const [showEnroll, setShowEnroll] = useState(false)

  useEffect(() => {
    restoreSession()
  }, [restoreSession])

  if (authStatus === "idle") {
    return (
      <div
        role="status"
        aria-label="Loading"
        className="min-h-screen bg-neutral-950 flex items-center justify-center"
      >
        <div className="w-6 h-6 border-2 border-neutral-700 border-t-green-500 rounded-full animate-spin" />
      </div>
    )
  }

  if (authStatus !== "authenticated") {
    return (
      <div className="min-h-screen bg-neutral-950 flex items-center justify-center p-4">
        {showEnroll ? (
          <EnrollmentScreen
            onEnrolled={() => setShowEnroll(false)}
            onSwitchToLogin={() => setShowEnroll(false)}
          />
        ) : (
          <LoginScreen onSwitchToEnroll={() => setShowEnroll(true)} />
        )}
      </div>
    )
  }

  return children
}

// Profile guard wrapper — shows spinner while loading, welcome if no profile
function ProfileGuard({ children }) {
  const { profile, profileLoading, fetchProfile } = useStore()

  useEffect(() => {
    fetchProfile()
  }, [])

  if (profileLoading) {
    return (
      <div className="min-h-screen bg-neutral-950 flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-neutral-700 border-t-green-500 rounded-full animate-spin" />
      </div>
    )
  }

  if (!profile) {
    return <WelcomeScreen />
  }

  return children
}

// Router configuration
const router = createBrowserRouter(
  [
    {
      path: "/",
      element: (
        <AuthGate>
          <ProfileGuard>
            <ToastProvider>
              <AppShell />
            </ToastProvider>
          </ProfileGuard>
        </AuthGate>
      ),
      children: [
        { index: true, element: <Dashboard /> },
        { path: "gym", element: <CognitiveGym /> },
        { path: "gym/:gameType", element: <Practice /> },
        { path: "practice/:gameType", element: <Practice /> },
        { path: "paes", element: <PaesStudy /> },
        { path: "otros/admision", element: <CruchAdmissionSimulator /> },
        { path: "lab", element: <MetacognitionLab /> },
        { path: "settings", element: <Settings /> },
        ...(Admin ? [{ path: "admin", element: <Suspense fallback={null}><Admin /></Suspense> }] : []),
        { path: "*", element: <NotFound /> },
      ],
    },
  ],
  {
    future: {
      v7_relativeSplatPath: true,
    },
  }
)

function App() {
  useCardSpotlight()

  return <RouterProvider router={router} />
}

export default App
