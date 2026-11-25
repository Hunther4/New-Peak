import { api, setAuthToken, getAuthToken, clearAuthToken } from "../../api/client"
import { generateDeviceKeyPair, savePrivateKey, loadPrivateKey, signChallenge } from "../../lib/deviceKeys"

const AUTH_DEVICE_ID_KEY = "peak_auth_device_id"

function readStoredDeviceId() {
  try {
    return localStorage.getItem(AUTH_DEVICE_ID_KEY) || null
  } catch {
    return null
  }
}

function writeStoredDeviceId(deviceId) {
  try {
    if (deviceId) {
      localStorage.setItem(AUTH_DEVICE_ID_KEY, deviceId)
    } else {
      localStorage.removeItem(AUTH_DEVICE_ID_KEY)
    }
  } catch {
    // ignore storage errors
  }
}

export const createAuthSlice = (set, get) => {
  if (typeof api?.onUnauthorized === "function") {
    api.onUnauthorized(() => {
      set({
        authStatus: "unauthenticated",
        authUser: null,
      })
    })
  }

  return {
    authStatus: "idle",
    authUser: null,
    authDeviceId: readStoredDeviceId(),
    authError: null,
    authLoading: false,

    enroll: async ({ email, label, enrollmentToken, legacyKey } = {}) => {
      set({ authLoading: true, authError: null })
      try {
        const { publicKeyB64, privateKey } = await generateDeviceKeyPair()
        const payload = {
          email,
          public_key_b64: publicKeyB64,
          ...(label ? { label } : {}),
          ...(enrollmentToken ? { enrollment_token: enrollmentToken } : {}),
          ...(legacyKey ? { legacy_key: legacyKey } : {}),
        }

        const data = await api.auth.enroll(payload)
        const deviceId = data.device_id
        if (deviceId) {
          await savePrivateKey(deviceId, privateKey)
          writeStoredDeviceId(deviceId)
        }

        // Enrollment must never create or store a session token
        set({
          authDeviceId: deviceId || get().authDeviceId,
          authStatus: "enrolled",
          authLoading: false,
          authError: null,
        })
        return data
      } catch (err) {
        set({
          authLoading: false,
          authError: err.message || "Enrollment failed",
        })
        throw err
      }
    },

    login: async ({ email } = {}) => {
      set({ authLoading: true, authError: null })
      try {
        const deviceId = get().authDeviceId || readStoredDeviceId()
        if (!deviceId) {
          throw new Error("No enrolled device found")
        }

        const privateKey = await loadPrivateKey(deviceId)
        if (!privateKey) {
          throw new Error("Device private key not found")
        }

        const challenge = await api.auth.challenge(email, deviceId)
        const signatureB64 = await signChallenge(privateKey, {
          challenge_id: challenge.challenge_id,
          nonce: challenge.nonce,
          email: challenge.email ?? email,
          origin: challenge.origin,
          deployment_id: challenge.deployment_id,
        })

        const verified = await api.auth.verify(challenge.challenge_id, signatureB64)
        const token = verified.access_token || verified.token
        if (!token) {
          throw new Error("Missing access token in verify response")
        }

        setAuthToken(token)
        set({
          authStatus: "authenticated",
          authUser: verified.user || null,
          authDeviceId: deviceId,
          authLoading: false,
          authError: null,
        })
        return verified
      } catch (err) {
        set({
          authLoading: false,
          authError: err.message || "Login failed",
        })
        throw err
      }
    },

    logout: async () => {
      set({ authLoading: true, authError: null })
      try {
        if (getAuthToken()) {
          await api.auth.logout().catch(() => {})
        }
      } finally {
        clearAuthToken()
        set({
          authStatus: "unauthenticated",
          authUser: null,
          authLoading: false,
          authError: null,
        })
      }
    },

    restoreSession: async () => {
      const token = getAuthToken()
      if (!token) {
        set({
          authStatus: "unauthenticated",
          authUser: null,
          authLoading: false,
        })
        return null
      }

      set({ authLoading: true, authError: null })
      try {
        const user = await api.auth.me()
        set({
          authStatus: "authenticated",
          authUser: user,
          authDeviceId: readStoredDeviceId(),
          authLoading: false,
          authError: null,
        })
        return user
      } catch {
        clearAuthToken()
        set({
          authStatus: "unauthenticated",
          authUser: null,
          authLoading: false,
        })
        return null
      }
    },
  }
}
