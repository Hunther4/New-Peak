import React from "react"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { render, screen, fireEvent, waitFor } from "@testing-library/react"
import { useStore } from "../store/store"
import { api, setAuthToken, clearAuthToken, getAuthToken } from "../api/client"
import * as deviceKeys from "../lib/deviceKeys"
import EnrollmentScreen from "../components/EnrollmentScreen"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const srcRoot = path.resolve(__dirname, "..")

function collectFiles(dir) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...collectFiles(full))
    } else if (/\.(js|jsx|ts|tsx)$/.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

describe("auth slice & EnrollmentScreen", () => {
  beforeEach(() => {
    localStorage.clear()
    clearAuthToken()
    useStore.getState().__unsafe_reset__()
    globalThis.fetch = vi.fn()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("enroll() generates keypair, posts public_key_b64, stores device_id, and stores NO session token", async () => {
    const fakePrivateKey = { type: "private" }
    vi.spyOn(deviceKeys, "generateDeviceKeyPair").mockResolvedValue({
      publicKeyB64: "SPKI_PUB_B64",
      privateKey: fakePrivateKey,
    })
    const saveSpy = vi.spyOn(deviceKeys, "savePrivateKey").mockResolvedValue(undefined)

    globalThis.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ device_id: "dev_enrolled_1", status: "pending" }),
    })

    const res = await useStore.getState().enroll({
      email: "user@example.com",
      label: "Laptop",
      enrollmentToken: "tok_123",
    })

    expect(res.device_id).toBe("dev_enrolled_1")
    expect(saveSpy).toHaveBeenCalledWith("dev_enrolled_1", fakePrivateKey)

    const [url, opts] = globalThis.fetch.mock.calls[0]
    expect(url).toContain("/api/auth/enroll")
    const body = JSON.parse(opts.body)
    expect(body.email).toBe("user@example.com")
    expect(body.public_key_b64).toBe("SPKI_PUB_B64")
    expect(body.label).toBe("Laptop")
    expect(body.enrollment_token).toBe("tok_123")
    expect(body.privateKey).toBeUndefined()
    expect(body.private_key).toBeUndefined()

    expect(localStorage.getItem("peak_auth_device_id")).toBe("dev_enrolled_1")
    expect(localStorage.getItem("peak_auth_token")).toBeNull()
    expect(getAuthToken()).toBeNull()
    expect(useStore.getState().authDeviceId).toBe("dev_enrolled_1")
    expect(useStore.getState().authStatus).not.toBe("authenticated")
  })

  it("login() requests challenge, signs canonical message, verifies, and stores bearer token", async () => {
    localStorage.setItem("peak_auth_device_id", "dev_login_1")
    const fakePrivateKey = { type: "private" }
    vi.spyOn(deviceKeys, "loadPrivateKey").mockResolvedValue(fakePrivateKey)
    const signSpy = vi.spyOn(deviceKeys, "signChallenge").mockResolvedValue("SIG_B64")

    globalThis.fetch
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            challenge_id: "ch_99",
            nonce: "nonce_99",
            email: "user@example.com",
            origin: "http://localhost",
            deployment_id: "dep_1",
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            access_token: "bearer_tok_xyz",
            user: { id: 7, email: "user@example.com" },
          }),
      })

    await useStore.getState().login({ email: "user@example.com" })

    expect(globalThis.fetch).toHaveBeenCalledTimes(2)
    const [chUrl, chOpts] = globalThis.fetch.mock.calls[0]
    expect(chUrl).toContain("/api/auth/challenge")
    expect(JSON.parse(chOpts.body)).toEqual({
      email: "user@example.com",
      device_id: "dev_login_1",
    })

    expect(signSpy).toHaveBeenCalledWith(fakePrivateKey, {
      challenge_id: "ch_99",
      nonce: "nonce_99",
      email: "user@example.com",
      origin: "http://localhost",
      deployment_id: "dep_1",
    })

    const [verUrl, verOpts] = globalThis.fetch.mock.calls[1]
    expect(verUrl).toContain("/api/auth/verify")
    expect(JSON.parse(verOpts.body)).toEqual({
      challenge_id: "ch_99",
      signature_b64: "SIG_B64",
    })

    expect(getAuthToken()).toBe("bearer_tok_xyz")
    expect(localStorage.getItem("peak_auth_token")).toBe("bearer_tok_xyz")
    expect(useStore.getState().authStatus).toBe("authenticated")
    expect(useStore.getState().authUser).toEqual({ id: 7, email: "user@example.com" })
  })

  it("restoreSession() verifies stored token via GET /api/auth/me and clears on 401", async () => {
    localStorage.setItem("peak_auth_token", "stored_tok_1")
    setAuthToken("stored_tok_1")

    globalThis.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ id: 1, email: "ada@example.com" }),
    })

    await useStore.getState().restoreSession()
    expect(useStore.getState().authStatus).toBe("authenticated")
    expect(useStore.getState().authUser).toEqual({ id: 1, email: "ada@example.com" })

    // Now simulate 401 on restoreSession
    globalThis.fetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      json: () => Promise.resolve({ detail: "Invalid token" }),
    })

    await useStore.getState().restoreSession()
    expect(useStore.getState().authStatus).toBe("unauthenticated")
    expect(useStore.getState().authUser).toBeNull()
    expect(getAuthToken()).toBeNull()
  })

  it("clears stored bearer session on any 401 response in api.request so subsequent requests send no stale Authorization", async () => {
    setAuthToken("stale_tok")
    globalThis.fetch
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        json: () => Promise.resolve({ detail: "Expired" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ ok: true }),
      })

    await expect(api.skills.getAll()).rejects.toThrow("Expired")
    expect(getAuthToken()).toBeNull()
    expect(localStorage.getItem("peak_auth_token")).toBeNull()

    await api.skills.getAll()
    const [, opts] = globalThis.fetch.mock.calls[1]
    expect(opts.headers.Authorization).toBeUndefined()
  })

  it("contains NO references to VITE_PEAK_API_KEY anywhere in frontend/src", () => {
    const files = collectFiles(srcRoot)
    const offenders = []
    for (const file of files) {
      if (file.endsWith("auth.slice.test.js")) continue
      const content = fs.readFileSync(file, "utf8")
      if (content.includes("VITE_PEAK_API_KEY")) {
        offenders.push(path.relative(srcRoot, file))
      }
    }
    expect(offenders).toEqual([])
  })

  it("EnrollmentScreen renders email input + submit button, posts SPKI public key, stores device_id, and stores NO session", async () => {
    const fakePrivateKey = { type: "private" }
    vi.spyOn(deviceKeys, "generateDeviceKeyPair").mockResolvedValue({
      publicKeyB64: "UI_SPKI_B64",
      privateKey: fakePrivateKey,
    })
    vi.spyOn(deviceKeys, "savePrivateKey").mockResolvedValue(undefined)

    globalThis.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ device_id: "dev_ui_1" }),
    })

    render(React.createElement(EnrollmentScreen))

    const emailInput = screen.getByLabelText(/email/i)
    const submitBtn = screen.getByRole("button", { name: /enroll/i })

    fireEvent.change(emailInput, { target: { value: "student@peak.cl" } })
    fireEvent.click(submitBtn)

    await waitFor(() => {
      expect(localStorage.getItem("peak_auth_device_id")).toBe("dev_ui_1")
    })
    expect(localStorage.getItem("peak_auth_token")).toBeNull()
    expect(getAuthToken()).toBeNull()
  })
})
