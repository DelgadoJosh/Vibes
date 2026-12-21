// A small QR encoder: byte mode, error correction M, versions 1-6 (up to 106 bytes, plenty for a link).
// Returns rows of booleans (true = dark).
const SPEC = [null, [10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27]] // [ec per block, blocks, data per block]

const EXP = new Uint8Array(512), LOG = new Uint8Array(256)
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d }
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0)

function ecBytes(data, n) {
  let gen = [1]
  for (let i = 0; i < n; i++) {
    const next = new Array(gen.length + 1).fill(0)
    gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]) })
    gen = next
  }
  const rem = [...data, ...new Array(n).fill(0)]
  for (let i = 0; i < data.length; i++) {
    const f = rem[i]
    if (f) gen.forEach((g, j) => { rem[i + j] ^= mul(g, f) })
  }
  return rem.slice(data.length)
}

const MASKS = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
]

function penalty(m) {
  const n = m.length
  let p = 0, dark = 0
  for (const get of [(i, j) => m[i][j], (i, j) => m[j][i]]) {
    for (let i = 0; i < n; i++) {
      let run = 0, prev = null, s = ''
      for (let j = 0; j < n; j++) {
        const v = get(i, j)
        s += v ? 1 : 0
        run = v === prev ? run + 1 : 1
        prev = v
        if (run === 5) p += 3
        else if (run > 5) p += 1
      }
      for (const pat of ['10111010000', '00001011101']) for (let k = s.indexOf(pat); k >= 0; k = s.indexOf(pat, k + 1)) p += 40
    }
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (m[r][c]) dark++
    if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) p += 3
  }
  return p + 10 * Math.floor(Math.abs((dark * 20) / (n * n) - 10))
}

export function qr(text) {
  const bytes = new TextEncoder().encode(text)
  const v = SPEC.findIndex((s) => s && s[1] * s[2] - 2 >= bytes.length)
  if (v < 0) throw new Error('Too long for a QR code')
  const [ecLen, blocks, per] = SPEC[v], total = blocks * per, n = 17 + 4 * v

  let bits = '0100' + bytes.length.toString(2).padStart(8, '0') + [...bytes].map((b) => b.toString(2).padStart(8, '0')).join('')
  bits += '0'.repeat(Math.min(4, total * 8 - bits.length))
  bits += '0'.repeat((8 - (bits.length % 8)) % 8)
  const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2))
  for (let pad = 0xec; data.length < total; pad ^= 0xec ^ 0x11) data.push(pad)
  const db = Array.from({ length: blocks }, (_, i) => data.slice(i * per, (i + 1) * per))
  const eb = db.map((d) => ecBytes(d, ecLen))
  const out = []
  for (let i = 0; i < per; i++) for (const d of db) out.push(d[i])
  for (let i = 0; i < ecLen; i++) for (const e of eb) out.push(e[i])
  const stream = out.map((b) => b.toString(2).padStart(8, '0')).join('')

  const base = Array.from({ length: n }, () => new Array(n).fill(null))
  const finder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      if (r0 + r < 0 || r0 + r >= n || c0 + c < 0 || c0 + c >= n) continue
      const d = Math.max(Math.abs(r - 3), Math.abs(c - 3))
      base[r0 + r][c0 + c] = d !== 2 && d !== 4
    }
  }
  finder(0, 0); finder(0, n - 7); finder(n - 7, 0)
  if (v > 1) for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) base[n - 7 + r][n - 7 + c] = Math.max(Math.abs(r), Math.abs(c)) !== 1
  for (let i = 8; i < n - 8; i++) base[6][i] = base[i][6] = i % 2 === 0
  const formatCells = []
  for (let i = 0; i < 15; i++) {
    formatCells.push([
      i < 6 ? [i, 8] : i < 8 ? [i + 1, 8] : i === 8 ? [8, 7] : [8, 14 - i],
      i < 8 ? [8, n - 1 - i] : [n - 15 + i, 8],
    ])
  }
  for (const pair of formatCells) for (const [r, c] of pair) base[r][c] = false
  base[n - 8][8] = true

  let best = null
  MASKS.forEach((mask, k) => {
    const m = base.map((row) => [...row])
    let i = 0, up = true
    for (let c = n - 1; c > 0; c -= 2) {
      if (c === 6) c--
      for (let j = 0; j < n; j++) {
        const r = up ? n - 1 - j : j
        for (const cc of [c, c - 1]) if (base[r][cc] === null) m[r][cc] = (stream[i++] === '1') !== mask(r, cc)
      }
      up = !up
    }
    let rem = k << 10
    for (let b = 14; b >= 10; b--) if (rem & (1 << b)) rem ^= 0x537 << (b - 10)
    const fmt = ((k << 10) | rem) ^ 0x5412 // level M is 00
    formatCells.forEach((pair, b) => { for (const [r, c] of pair) m[r][c] = ((fmt >> b) & 1) === 1 })
    const p = penalty(m)
    if (!best || p < best.p) best = { m, p }
  })
  return best.m
}

export function drawQr(canvas, text, scale = 10, quiet = 4) {
  const m = qr(text), size = (m.length + quiet * 2) * scale
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')
  g.fillStyle = '#fff'
  g.fillRect(0, 0, size, size)
  g.fillStyle = '#000'
  m.forEach((row, r) => row.forEach((on, c) => { if (on) g.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale) }))
}
