import { useState } from "react"
import { useStore } from "../store/store"

export default function LoginScreen({ onSwitchToEnroll }) {
  const login = useStore((s) => s.login)
  const authLoading = useStore((s) => s.authLoading)
  const authError = useStore((s) => s.authError)
  const authDeviceId = useStore((s) => s.authDeviceId)

  const [email, setEmail] = useState("")
  const [localError, setLocalError] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLocalError(null)
    const trimmedEmail = email.trim()
    if (!trimmedEmail) {
      setLocalError("Email is required")
      return
    }

    try {
      await login({ email: trimmedEmail })
    } catch (err) {
      setLocalError(err.message || "Sign in failed")
    }
  }

  const displayError = localError || authError

  return (
    <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-slate-900">Sign In</h2>
      <p className="mt-1 text-sm text-slate-600">
        Sign in with your enrolled device key.
      </p>

      {authDeviceId && (
        <p className="mt-2 text-xs text-slate-500">
          Device: <span className="font-mono">{authDeviceId}</span>
        </p>
      )}

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <label htmlFor="login-email" className="block text-sm font-medium text-slate-700">
            Email
          </label>
          <input
            id="login-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          />
        </div>

        {displayError && (
          <p role="alert" className="text-sm text-red-600">
            {displayError}
          </p>
        )}

        <div className="flex items-center justify-between gap-3 pt-2">
          <button
            type="submit"
            disabled={authLoading}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {authLoading ? "Signing in..." : "Sign In"}
          </button>

          {onSwitchToEnroll && (
            <button
              type="button"
              onClick={onSwitchToEnroll}
              className="text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              Enroll this device
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
