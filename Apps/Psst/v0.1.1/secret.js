// The presenter password never leaves the device. It's stretched into two keys: one proves to another
// presenter device that both know the password, the other encrypts the inbox saved on this one.
const enc = new TextEncoder(), dec = new TextDecoder()
const b64 = (bytes) => btoa(String.fromCharCode(...bytes))
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

export async function stretch(code, password) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(`psst-v1|${code}`), iterations: 600_000 }, base, 512)
  return b64(new Uint8Array(bits))
}

export async function openKeys(stretched) {
  const bits = unb64(stretched)
  const mac = await crypto.subtle.importKey('raw', bits.slice(0, 32), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
  const aes = await crypto.subtle.importKey('raw', bits.slice(32), 'AES-GCM', false, ['encrypt', 'decrypt'])
  return {
    prove: async (text) => b64(new Uint8Array(await crypto.subtle.sign('HMAC', mac, enc.encode(text)))),
    check: async (text, proof) => {
      try { return await crypto.subtle.verify('HMAC', mac, unb64(String(proof)), enc.encode(text)) } catch { return false }
    },
    async seal(bytes) {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, bytes) }
    },
    open: async ({ iv, data }) => new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aes, data)),
  }
}
export const sealJson = (keys, value) => keys.seal(enc.encode(JSON.stringify(value)))
export const openJson = async (keys, box) => JSON.parse(dec.decode(await keys.open(box)))
