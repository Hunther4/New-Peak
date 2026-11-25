import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { api, getActiveDeviceId, setAuthToken, getAuthToken, clearAuthToken } from "../client"

// Save original fetch so we can restore between tests
const originalFetch = globalThis.fetch

beforeEach(() => {
  globalThis.fetch = vi.fn()
  localStorage.clear()
  clearAuthToken()
})

afterEach(() => {
  vi.restoreAllMocks()
  clearAuthToken()
})

describe("api client - request flow", () => {
  it("returns parsed JSON on successful response", async () => {
    const data = { id: 1, name: "test" }
    globalThis.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(data),
    })

    const result = await api.skills.getAll()
    expect(result).toEqual(data)
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  })

  it("makes a GET request to the correct URL", async () => {
    globalThis.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    })

    await api.skills.getBySlug("math")
    const [url, opts] = globalThis.fetch.mock.calls[0]

    expect(url).toContain("/api/skills/by-slug/math")
    expect(opts.method).toBeUndefined() // GET by default
  })

  it("sends POST with JSON body for create endpoints", async () => {
    globalThis.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ id: "s1" }),
    })

    const payload = { skill_id: 1 }
    await api.sessions.create(payload)

    const [, opts] = globalThis.fetch.mock.calls[0]
    expect(opts.method).toBe("POST")
    expect(opts.body).toBe(JSON.stringify(payload))
    expect(opts.headers["Content-Type"]).toBe("application/json")
  })

  it("throws an error with detail on 4xx response", async () => {
    globalThis.fetch.mockResolvedValue({
      ok: false,
      status: 400,
      statusText: "Bad Request",
      json: () => Promise.resolve({ detail: "Invalid skill ID" }),
    })

    await expect(api.skills.getAll()).rejects.toThrow("Invalid skill ID")
  })

  it("throws an error with statusText when error JSON has no detail", async () => {
    globalThis.fetch.mockResolvedValue({
      ok: false,
      status: 404,
      statusText: "Not Found",
      json: () => Promise.resolve({}),
    })

    await expect(api.skills.getAll()).rejects.toThrow("Error 404")
  })

  it("falls back to statusText when error JSON parsing fails", async () => {
    globalThis.fetch.mockResolvedValue({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
      json: () => Promise.reject(new Error("parse error")),
    })

    await expect(api.skills.getAll()).rejects.toThrow("Internal Server Error")
  })

  it("throws an error on 5xx response", async () => {
    globalThis.fetch.mockResolvedValue({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
      json: () => Promise.resolve({ detail: "Server error" }),
    })

    await expect(api.skills.getAll()).rejects.toThrow("Server error")
  })

  it("throws an error when fetch rejects (network error)", async () => {
    globalThis.fetch.mockRejectedValue(new Error("Network failure"))

    await expect(api.skills.getAll()).rejects.toThrow("Network failure")
  })

  it("sets Authorization Bearer header when auth token is configured and never sends X-API-Key", async () => {
    setAuthToken("bearer-token-123")

    globalThis.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    })

    await api.skills.getAll()

    const [, opts] = globalThis.fetch.mock.calls[0]
    expect(opts.headers["Authorization"]).toBe("Bearer bearer-token-123")
    expect(opts.headers["X-API-Key"]).toBeUndefined()
  })

  it("does NOT include Authorization or X-API-Key header when no auth token is set", async () => {
    globalThis.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    })

    await api.skills.getAll()

    const [, opts] = globalThis.fetch.mock.calls[0]
    expect(opts.headers["Authorization"]).toBeUndefined()
    expect(opts.headers["X-API-Key"]).toBeUndefined()
  })

  it("clears auth token on 401 response so subsequent requests send no Authorization header", async () => {
    setAuthToken("expired-token")

    globalThis.fetch
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        json: () => Promise.resolve({ detail: "Unauthorized" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({}),
      })

    await expect(api.skills.getAll()).rejects.toThrow("Unauthorized")
    expect(getAuthToken()).toBeNull()

    await api.skills.getAll()
    const [, opts] = globalThis.fetch.mock.calls[1]
    expect(opts.headers["Authorization"]).toBeUndefined()
  })

  it("handles query string parameters correctly", async () => {
    globalThis.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve([]),
    })

    await api.sessions.getAll(42)

    const [url] = globalThis.fetch.mock.calls[0]
    expect(url).toContain("?skill_id=42")
  })

  it("makes HEAD request when called via method override", async () => {
    globalThis.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    })

    // The api module exposes `request` directly for custom calls
    await api.request("/test", { method: "HEAD" })

    const [, opts] = globalThis.fetch.mock.calls[0]
    expect(opts.method).toBe("HEAD")
  })

  it("sends PATCH request for partial updates", async () => {
    globalThis.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    })

    await api.mental.completeChallenge("ch1", true)

    const [, opts] = globalThis.fetch.mock.calls[0]
    expect(opts.method).toBe("PATCH")
    expect(opts.body).toContain("true")
  })

  it("sends FormData for avatar upload (no Content-Type header)", async () => {
    globalThis.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ avatar_url: "https://example.com/av.jpg" }),
    })

    const file = new File(["fake"], "avatar.png", { type: "image/png" })
    await api.profile.uploadAvatar(file)

    const [, opts] = globalThis.fetch.mock.calls[0]
    // FormData must NOT have Content-Type set (browser sets it with boundary)
    expect(opts.body).toBeInstanceOf(FormData)
    expect(opts.headers["Content-Type"]).toBeUndefined()
  })

  it("sets Authorization Bearer on avatar upload when configured and never sends X-API-Key", async () => {
    setAuthToken("token-for-upload")

    globalThis.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ avatar_url: "x" }),
    })

    const file = new File(["fake"], "avatar.png", { type: "image/png" })
    await api.profile.uploadAvatar(file)

    const [, opts] = globalThis.fetch.mock.calls[0]
    expect(opts.headers["Authorization"]).toBe("Bearer token-for-upload")
    expect(opts.headers["X-API-Key"]).toBeUndefined()
  })
})

describe("api client - endpoint groups exist", () => {
  it("auth has required methods", () => {
    expect(api.auth.enroll).toBeInstanceOf(Function)
    expect(api.auth.challenge).toBeInstanceOf(Function)
    expect(api.auth.verify).toBeInstanceOf(Function)
    expect(api.auth.me).toBeInstanceOf(Function)
    expect(api.auth.logout).toBeInstanceOf(Function)
  })

  it("skills has required methods", () => {
    expect(api.skills.getAll).toBeInstanceOf(Function)
    expect(api.skills.getById).toBeInstanceOf(Function)
    expect(api.skills.getBySlug).toBeInstanceOf(Function)
  })

  it("sessions has required methods", () => {
    expect(api.sessions.getAll).toBeInstanceOf(Function)
    expect(api.sessions.getById).toBeInstanceOf(Function)
    expect(api.sessions.create).toBeInstanceOf(Function)
  })

  it("memoryGame has required methods", () => {
    expect(api.memoryGame.createSession).toBeInstanceOf(Function)
    expect(api.memoryGame.createRound).toBeInstanceOf(Function)
    expect(api.memoryGame.submitAttempt).toBeInstanceOf(Function)
    expect(api.memoryGame.consolidate).toBeInstanceOf(Function)
    expect(api.memoryGame.getState).toBeInstanceOf(Function)
    expect(api.memoryGame.getHistory).toBeInstanceOf(Function)
  })

  it("mathThinking has required methods", () => {
    expect(api.mathThinking.createSession).toBeInstanceOf(Function)
    expect(api.mathThinking.createRound).toBeInstanceOf(Function)
    expect(api.mathThinking.submitAttempt).toBeInstanceOf(Function)
    expect(api.mathThinking.getHint).toBeInstanceOf(Function)
  })
})

describe("api client - provider keys & available-for-key", () => {
  beforeEach(() => {
    globalThis.fetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    })
  })

  it("getKeys GETs /api/models/keys", async () => {
    await api.models.getKeys()
    const [url, opts] = globalThis.fetch.mock.calls[0]
    expect(url).toContain("/api/models/keys")
    expect(opts.method).toBeUndefined()
  })

  it("setKey PUTs {key} to /api/models/keys/{provider}", async () => {
    await api.models.setKey("groq", "gsk_abc")
    const [url, opts] = globalThis.fetch.mock.calls[0]
    expect(url).toContain("/api/models/keys/groq")
    expect(opts.method).toBe("PUT")
    expect(opts.body).toBe(JSON.stringify({ key: "gsk_abc" }))
  })

  it("getAvailableForKey GETs with provider query", async () => {
    await api.models.getAvailableForKey("generalcompute")
    const [url] = globalThis.fetch.mock.calls[0]
    expect(url).toContain("/api/models/available-for-key?provider=generalcompute")
  })
})

describe("api client - getActiveDeviceId", () => {
  beforeEach(() => localStorage.clear())

  it("regenerates a malformed stored id", () => {
    localStorage.setItem("peak_device_id", "bad-id")
    const id = getActiveDeviceId()
    expect(id).toMatch(/^dev_[0-9a-f]{32}$/)
    expect(localStorage.getItem("peak_device_id")).toBe(id)
  })

  it("keeps a valid stored id", () => {
    const valid = "dev_" + "a".repeat(32)
    localStorage.setItem("peak_device_id", valid)
    expect(getActiveDeviceId()).toBe(valid)
  })
})
