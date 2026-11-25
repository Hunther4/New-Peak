import { useState } from "react"
import { useStore } from "../store/store"

export default function EnrollmentScreen({ onEnrolled, onSwitchToLogin }) {
  const enroll = useStore((s) => s.enroll)
  const authLoading = useStore((s) => s.authLoading)
  const authError = useStore((s) => s.authError)
  const authDeviceId = useStore((s) => s.authDeviceId)

  const [email, setEmail] = useState("")
  const [label, setLabel] = useState("")
  const [enrollmentToken, setEnrollmentToken] = useState("")
  const [legacyKey, setLegacyKey] = useState("")
  const [localError, setLocalError] = useState(null)
  const [enrolledResult, setEnrolledResult] = useState(null)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLocalError(null)
    const trimmedEmail = email.trim()
    if (!trimmedEmail) {
      setLocalError("Email is required")
      return
    }

    try {
      const res = await enroll({
        email: trimmedEmail,
        label: label.trim() || undefined,
        enrollmentToken: enrollmentToken.trim() || undefined,
        legacyKey: legacyKey.trim() || undefined,
      })
      setEnrolledResult(res)
      if (onEnrolled) {
        onEnrolled(res)
      }
    } catch (err) {
      setLocalError(err.message || "Enrollment failed")
    }
  }

  const displayError = localError || authError

  return (
    <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-slate-900">Enroll This Device</h2>
      <p className="mt-1 text-sm text-slate-600">
        Register your device key to sign in without passwords.
      </p>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <label htmlFor="enroll-email" className="block text-sm font-medium text-slate-700">
            Email
          </label>
          <input
            id="enroll-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="enroll-label" className="block text-sm font-medium text-slate-700">
            Device Label (optional)
          </label>
          <input
            id="enroll-label"
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="MacBook Pro, Work Laptop"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="enroll-token" className="block text-sm font-medium text-slate-700">
            Enrollment Token (optional)
          </label>
          <input
            id="enroll-token"
            type="text"
            value={enrollmentToken}
            onChange={(e) => setEnrollmentToken(e.target.value)}
            placeholder="Paste invite or enrollment token"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="enroll-legacy-key" className="block text-sm font-medium text-slate-700">
            Legacy Key (optional)
          </label>
          <input
            id="enroll-legacy-key"
            type="password"
            value={legacyKey}
            onChange={(e) => setLegacyKey(e.target.value)}
            placeholder="Optional migration key"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          />
        </div>

        {displayError && (
          <p role="alert" className="text-sm text-red-600">
            {displayError}
          </p>
        )}

        {enrolledResult && (
          <p role="status" className="text-sm text-emerald-700">
            Device enrolled ({enrolledResult.device_id || authDeviceId}). You can now sign in once approved.
          </p>
        )}

        <div className="flex items-center justify-between gap-3 pt-2">
          <button
            type="submit"
            disabled={authLoading}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {authLoading ? "Enrolling..." : "Enroll Device"}
          </button>

          {onSwitchToLogin && (
            <button
              type="button"
              onClick={onSwitchToLogin}
              className="text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              Sign in instead
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
