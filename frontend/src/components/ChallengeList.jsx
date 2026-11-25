import { useState } from 'react';
import { useStore } from '../store/store';
import { Spinner, useToast } from './ui';
import { icons } from './ui/icons';

export default function ChallengeList() {
  const {
    challenges, summary,
    generateChallenge, generatingChallenge,
    completeChallenge, fetchChallenges,
  } = useStore()
  const toast = useToast()

  const selectedSkill = summary?.skills?.[0]
  const skillId = selectedSkill?.skill?.id
  const activeChallenges = challenges.filter((c) => !c.completed)
  const completedChallenges = challenges.filter((c) => c.completed)
  const [hoveredId, setHoveredId] = useState(null)

  const handleGenerate = async () => {
    if (!skillId) {
      toast.warning('Selecciona una habilidad primero.');
      return;
    }
    try {
      const result = await generateChallenge(skillId)
      if (result?.generated) {
        fetchChallenges(skillId)
      }
    } catch (e) {
      console.error("Error generando challenge:", e.message)
    }
  }

  const handleComplete = async (id) => {
    try {
      await completeChallenge(id, true)
    } catch (e) {
      console.error("Error completando challenge:", e.message)
    }
  }

  return (
    <div className="card space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="section-title !mb-0">Desafíos</h3>
        <button
          onClick={handleGenerate}
          disabled={generatingChallenge || !skillId}
          className="btn btn-ghost text-[10px] px-3 py-1.5 flex items-center gap-2 relative overflow-hidden group min-h-[36px]"
        >
          {generatingChallenge ? (
            <>
              <Spinner size="sm" />
              Generando...
            </>
          ) : (
            <> Nuevo</>
          )}
        </button>
      </div>

      {challenges.length === 0 ? (
        <div className="text-center py-6">
          <div className="w-10 h-10 rounded-xl bg-neutral-800/50 flex items-center justify-center mx-auto mb-3">
            <icons.focus size={20} strokeWidth={1.8} className="text-neutral-500" />
          </div>
          <p className="text-xs text-neutral-500 leading-relaxed">
            Los desafíos se generan a partir de tus sesiones deliberadas.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {activeChallenges.map((c, index) => (
            <div
              key={c.id}
              className="group relative flex items-start gap-3 p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] hover:border-white/[0.12] hover:bg-white/[0.03] transition-colors duration-200 cursor-pointer overflow-hidden"
              onMouseEnter={() => setHoveredId(c.id)}
              onMouseLeave={() => setHoveredId(null)}
              style={{ 
                animation: `fadeInUp 0.4s ease-out ${index * 0.1}s both`,
              }}
            >
              <button
                type="button"
                onClick={() => handleComplete(c.id)}
                className="min-w-[44px] min-h-[44px] -m-2.5 flex items-center justify-center shrink-0 cursor-pointer text-neutral-500 hover:text-amber-400 transition-colors z-10"
                title="Completar"
                aria-label="Completar desafío"
              >
                <span className="w-5 h-5 rounded-md border-2 border-neutral-700 hover:border-amber-500 flex items-center justify-center transition-colors" />
              </button>
              
              <div className="flex-1 min-w-0 relative z-10">
                <p className="text-sm text-neutral-300 leading-relaxed group-hover:text-white transition-colors duration-200">
                  {c.description}
                </p>
                <div className="flex items-center gap-2 mt-2">
                  <span className="text-[10px] text-neutral-600 font-mono">
                    {"●".repeat(c.difficulty_target)}{"○".repeat(5 - c.difficulty_target)}
                  </span>
                  <span className="text-[10px] text-neutral-700">
                    {new Date(c.created_at).toLocaleDateString()}
                  </span>
                </div>
              </div>
            </div>
          ))}

          {completedChallenges.length > 0 && (
            <details className="mt-3 group/details">
              <summary className="text-[10px] text-neutral-600 cursor-pointer hover:text-neutral-400 transition-colors uppercase tracking-wider font-bold flex items-center gap-2">
                <span className="w-4 h-px bg-neutral-800" />
                Completados ({completedChallenges.length})
                <span className="flex-1 h-px bg-neutral-800" />
              </summary>
              <div className="mt-3 space-y-2">
                {completedChallenges.map((c) => (
                  <div key={c.id} className="flex items-start gap-3 p-3 rounded-lg bg-white/[0.01] border border-white/[0.03] hover:border-green-500/10 hover:bg-white/[0.02] transition-colors duration-200">
                    <span className="w-5 h-5 rounded-md bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0 mt-0.5">
                      <icons.check size={12} strokeWidth={2} />
                    </span>
                    <div>
                      <p className="text-xs text-neutral-600 line-through">{c.description}</p>
                      <p className="text-[10px] text-neutral-800 mt-0.5 font-mono">
                        {c.completed_at ? new Date(c.completed_at).toLocaleDateString() : ""}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  )
}
