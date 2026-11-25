import { describe, it, expect, vi } from "vitest"
import {
  generateDeviceKeyPair,
  savePrivateKey,
  loadPrivateKey,
  canonicalMessage,
  signChallenge,
  arrayBufferToBase64,
  base64ToArrayBuffer,
} from "../lib/deviceKeys"

describe("deviceKeys", () => {
  it("round-trips ArrayBuffer to base64 and back", () => {
    const bytes = new Uint8Array([0, 1, 2, 127, 128, 255])
    const b64 = arrayBufferToBase64(bytes.buffer)
    expect(typeof b64).toBe("string")
    const decoded = new Uint8Array(base64ToArrayBuffer(b64))
    expect(Array.from(decoded)).toEqual(Array.from(bytes))
  })

  it("generates ECDSA P-256 keypair, exports SPKI public key as base64, and never exposes private key bytes", async () => {
    const fakePrivateKey = { type: "private", algorithm: { name: "ECDSA", namedCurve: "P-256" } }
    const fakePublicKey = { type: "public", algorithm: { name: "ECDSA", namedCurve: "P-256" } }
    const fakeSpki = new Uint8Array([48, 89, 48, 19, 6, 7]).buffer

    const subtle = {
      generateKey: vi.fn().mockResolvedValue({
        privateKey: fakePrivateKey,
        publicKey: fakePublicKey,
      }),
      exportKey: vi.fn().mockResolvedValue(fakeSpki),
      sign: vi.fn(),
    }

    const result = await generateDeviceKeyPair({ subtle })

    expect(subtle.generateKey).toHaveBeenCalledWith(
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign", "verify"],
    )
    expect(subtle.exportKey).toHaveBeenCalledTimes(1)
    expect(subtle.exportKey).toHaveBeenCalledWith("spki", fakePublicKey)
    expect(result.publicKeyB64).toBe(arrayBufferToBase64(fakeSpki))
    expect(result.privateKey).toBe(fakePrivateKey)
    expect(result.privateKeyB64).toBeUndefined()
  })

  it("saves and loads the private key via injectable IndexedDB adapter", async () => {
    const store = new Map()
    const idbAdapter = {
      set: vi.fn(async (k, v) => {
        store.set(k, v)
      }),
      get: vi.fn(async (k) => store.get(k) ?? null),
    }

    const fakePrivateKey = { type: "private", id: "k1" }
    await savePrivateKey("dev-123", fakePrivateKey, idbAdapter)
    const loaded = await loadPrivateKey("dev-123", idbAdapter)

    expect(idbAdapter.set).toHaveBeenCalledWith("dev-123", fakePrivateKey)
    expect(idbAdapter.get).toHaveBeenCalledWith("dev-123")
    expect(loaded).toBe(fakePrivateKey)
  })

  it("builds canonical 6-line UTF-8 challenge message", () => {
    const msgBytes = canonicalMessage({
      challenge_id: "ch_1",
      nonce: "nonce_abc",
      email: "ada@example.com",
      origin: "https://peak.example.com",
      deployment_id: "dep_42",
    })

    expect(msgBytes).toBeInstanceOf(Uint8Array)
    const decoded = new TextDecoder().decode(msgBytes)
    expect(decoded).toBe(
      "peak-auth-v1\nch_1\nnonce_abc\nada@example.com\nhttps://peak.example.com\ndep_42\n",
    )
  })

  it("signs canonical challenge with ECDSA SHA-256 and returns base64 IEEE P1363 signature", async () => {
    const fakeSig = new Uint8Array(64).fill(7).buffer
    const fakePrivateKey = { type: "private" }
    const subtle = {
      sign: vi.fn().mockResolvedValue(fakeSig),
    }

    const challenge = {
      challenge_id: "ch_2",
      nonce: "n_2",
      email: "ada@example.com",
      origin: "https://peak.example.com",
      deployment_id: "dep_1",
    }

    const sigB64 = await signChallenge(fakePrivateKey, challenge, { subtle })

    expect(subtle.sign).toHaveBeenCalledTimes(1)
    const [algo, key, data] = subtle.sign.mock.calls[0]
    expect(algo).toEqual({ name: "ECDSA", hash: "SHA-256" })
    expect(key).toBe(fakePrivateKey)
    expect(new TextDecoder().decode(data)).toBe(
      "peak-auth-v1\nch_2\nn_2\nada@example.com\nhttps://peak.example.com\ndep_1\n",
    )
    expect(sigB64).toBe(arrayBufferToBase64(fakeSig))
  })
})
