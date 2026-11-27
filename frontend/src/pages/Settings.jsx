import { useState, useCallback } from "react"
import { Link } from "react-router"
import { useStore } from "../store/store"
import { useToast } from "../components/ui/Toast"
import AiModeToggle from "../components/AiModeToggle"
import ModelInfo from "../components/ModelInfo"
import ProviderKeys from "../components/ProviderKeys"
import CloudModelPicker from "../components/CloudModelPicker"
import ProfileAvatar from "../components/ProfileAvatar"
import { Modal } from "../components/ui/Modal"
import { PageTransition } from "../components/ui/PageTransition"

export default function Settings() {
  const { fetchSkills, fetchSummary, fetchTimeline, fetchMentalReps, fetchChallenges } = useStore()
  const toast = useToast()
  const [clearing, setClearing] = useState(false)
  const [showClearConfirm, setShowClearConfirm] = useState(false)
  const [showClearFinal, setShowClearFinal] = useState(false)

  const handleClearData = useCallback(async () => {
    setShowClearConfirm(false)
    setShowClearFinal(false)
    setClearing(true)
    try {
      const { default: api } = await import("../api/client")
      await api.sessions.clearAll()
      fetchSkills()
      fetchSummary()
      fetchTimeline()
      fetchMentalReps()
      fetchChallenges()
      toast.success("Datos limpiados correctamente.")
    } catch (e) {
      console.error("Error al limpiar:", e)
      toast.error("Error al limpiar datos.")
    } finally {
      setClearing(false)
    }
  }, [fetchSkills, fetchSummary, fetchTimeline, fetchMentalReps, fetchChallenges, toast])

  return (
    <PageTransition>
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-black text-white">Ajustes</h1>
        <p className="text-sm text-neutral-400 mt-1">Configuración de tu cuenta y preferencias</p>
      </div>

      {/* Profile */}
      <section className="card space-y-4">
        <h2 className="text-sm font-bold text-white uppercase tracking-wider">Perfil</h2>
        <ProfileAvatar />
      </section>

      {/* AI Mode */}
      <section className="card space-y-4">
        <h2 className="text-sm font-bold text-white uppercase tracking-wider">Motor de IA</h2>
        <p className="text-xs text-neutral-400">Elige entre procesamiento local o en la nube.</p>
        <AiModeToggle />
        <div className="pt-2">
          <ModelInfo />
        </div>
      </section>

      {/* Provider API keys */}
      <section className="card space-y-4">
        <h2 className="text-sm font-bold text-white uppercase tracking-wider">API Keys</h2>
        <p className="text-xs text-neutral-400">
          Ingresa las API keys de los proveedores cloud para habilitar sus modelos. Se guardan en el servidor y nunca se muestran completas.
        </p>
        <ProviderKeys />
      </section>

      {/* Cloud model picker (live /models per key) */}
      <section className="card space-y-4">
        <h2 className="text-sm font-bold text-white uppercase tracking-wider">Modelos en la nube</h2>
        <p className="text-xs text-neutral-400">
          Lista de modelos que devuelve el proveedor con la key guardada. Elige uno o deja la selección automática.
        </p>
        <CloudModelPicker />
      </section>

      {/* Danger Zone */}
      <section className="card space-y-4 border-red-500/20">
        <h2 className="text-sm font-bold text-red-400 uppercase tracking-wider">Zona de peligro</h2>
        <p className="text-xs text-neutral-400">
          Borrar todos los registros de práctica. Las skills, el perfil y la configuración se mantienen.
        </p>
        <button
          onClick={() => setShowClearConfirm(true)}
          disabled={clearing}
          className="px-4 py-2 rounded-xl text-xs font-bold text-red-400 bg-red-500/10 border border-red-500/20 hover:bg-red-500/20 hover:border-red-500/30 transition-all duration-200 disabled:opacity-40"
        >
          {clearing ? "Borrando..." : "Borrar todos los datos de práctica"}
        </button>
      </section>

      {/* Clear confirm modal — step 1 */}
      <Modal
        isOpen={showClearConfirm}
        onClose={() => setShowClearConfirm(false)}
        title="¿Eliminar datos?"
        onConfirm={() => setShowClearFinal(true)}
        confirmText="Continuar"
        confirmVariant="ghost"
      >
        <p>Se borrarán todas las sesiones, juegos y evaluaciones. No se puede deshacer.</p>
      </Modal>

      {/* Clear confirm modal — step 2 (final) */}
      <Modal
        isOpen={showClearFinal}
        onClose={() => setShowClearFinal(false)}
        title="¿Estás seguro?"
        onConfirm={handleClearData}
        confirmText="Sí, borrar todo"
        confirmVariant="ghost"
      >
        <p>
          Esta acción es <span className="text-red-400 font-bold">irreversible</span>. Todos los datos de práctica se perderán.
        </p>
      </Modal>

      {/* Back */}
      <Link
        to="/"
        className="inline-flex items-center gap-2 text-sm text-neutral-400 hover:text-white transition-colors"
      >
        ← Volver al panel
      </Link>
    </div>
    </PageTransition>
  )
}
