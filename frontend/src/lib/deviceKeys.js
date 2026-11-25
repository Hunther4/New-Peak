const DB_NAME = "peak_auth"
const STORE_NAME = "keys"
const DB_VERSION = 1

export function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer)
  let binary = ""
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary)
}

export function base64ToArrayBuffer(b64) {
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes.buffer
}

function openKeyDb(indexedDBImpl = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    if (!indexedDBImpl) {
      reject(new Error("IndexedDB is not available"))
      return
    }
    const req = indexedDBImpl.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error("Failed to open IndexedDB"))
  })
}

export const defaultIdbAdapter = {
  async get(key) {
    const db = await openKeyDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly")
      const store = tx.objectStore(STORE_NAME)
      const req = store.get(key)
      req.onsuccess = () => resolve(req.result ?? null)
      req.onerror = () => reject(req.error || new Error("Failed to read key"))
    })
  },
  async set(key, value) {
    const db = await openKeyDb()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite")
      const store = tx.objectStore(STORE_NAME)
      const req = store.put(value, key)
      req.onsuccess = () => resolve()
      req.onerror = () => reject(req.error || new Error("Failed to store key"))
    })
  },
}

/**
 * Generate a non-extractable ECDSA P-256 device keypair and export SPKI public key as base64.
 */
export async function generateDeviceKeyPair(cryptoProvider = globalThis.crypto) {
  if (!cryptoProvider?.subtle) {
    throw new Error("WebCrypto subtle API is not available")
  }
  const keyPair = await cryptoProvider.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign", "verify"],
  )
  const spkiBuffer = await cryptoProvider.subtle.exportKey("spki", keyPair.publicKey)
  return {
    publicKeyB64: arrayBufferToBase64(spkiBuffer),
    privateKey: keyPair.privateKey,
  }
}

export async function savePrivateKey(deviceId, privateKey, idbAdapter = defaultIdbAdapter) {
  await idbAdapter.set(deviceId, privateKey)
}

export async function loadPrivateKey(deviceId, idbAdapter = defaultIdbAdapter) {
  return idbAdapter.get(deviceId)
}

/**
 * Build the canonical 6-line UTF-8 challenge message for peak-auth-v1.
 */
export function canonicalMessage({ challenge_id, nonce, email, origin, deployment_id }) {
  const text = `peak-auth-v1\n${challenge_id}\n${nonce}\n${email}\n${origin}\n${deployment_id}\n`
  const encoded = new TextEncoder().encode(text)
  return new Uint8Array(encoded.buffer, encoded.byteOffset, encoded.byteLength)
}

/**
 * Sign a canonical challenge payload using ECDSA SHA-256 (IEEE P1363 r||s base64).
 */
export async function signChallenge(privateKey, challengePayload, cryptoProvider = globalThis.crypto) {
  if (!cryptoProvider?.subtle) {
    throw new Error("WebCrypto subtle API is not available")
  }
  const messageBytes = canonicalMessage(challengePayload)
  const signatureBuffer = await cryptoProvider.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    messageBytes,
  )
  return arrayBufferToBase64(signatureBuffer)
}
