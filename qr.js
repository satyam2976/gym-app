// Draws the app's own address as a QR code, so a computer can hand it to a phone.
// Byte mode, error level L, versions 1 to 5: addresses up to 106 characters.
const ALL = [26, 44, 70, 100, 134], EC = [7, 10, 15, 20, 26];

function mul(x, y) { let z = 0; for (let i = 7; i >= 0; i--) z = (z << 1) ^ ((z >>> 7) * 0x11d) ^ ((y >>> i & 1) * x); return z; }
function check(data, n) { // Reed-Solomon codewords
  const g = Array(n).fill(0); g[n - 1] = 1;
  for (let i = 0, root = 1; i < n; i++, root = mul(root, 2)) for (let j = 0; j < n; j++) g[j] = mul(g[j], root) ^ (g[j + 1] || 0);
  const out = Array(n).fill(0);
  for (const b of data) { const f = b ^ out.shift(); out.push(0); g.forEach((c, i) => { out[i] ^= mul(c, f); }); }
  return out;
}

export function matrix(text) {
  const b = [...new TextEncoder().encode(text)], v = ALL.findIndex((n, i) => b.length + 2 <= n - EC[i]);
  if (v < 0) return null;
  const nib = [4, b.length >> 4, b.length & 15, ...b.flatMap(x => [x >> 4, x & 15]), 0], data = []; // mode, length, text, end
  for (let i = 0; i < nib.length; i += 2) data.push(nib[i] << 4 | nib[i + 1]);
  for (let p = 0xec; data.length < ALL[v] - EC[v]; p ^= 0xec ^ 0x11) data.push(p);
  const words = [...data, ...check(data, EC[v])];

  const n = 21 + 4 * v, M = Array.from({ length: n }, () => Array(n).fill(null));
  const ring = (r0, c0, size, light) => { for (let r = -size; r <= size; r++) for (let c = -size; c <= size; c++) if (M[r0 + r]?.[c0 + c] !== undefined) M[r0 + r][c0 + c] = light.includes(Math.max(Math.abs(r), Math.abs(c))) ? 0 : 1; };
  for (let i = 0; i < n; i++) M[6][i] = M[i][6] = i % 2 ? 0 : 1;
  ring(3, 3, 4, [2, 4]); ring(3, n - 4, 4, [2, 4]); ring(n - 4, 3, 4, [2, 4]);
  if (v) ring(n - 7, n - 7, 2, [1]);
  let rem = 8; // level L, mask 0
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const f = (8 << 10 | rem) ^ 0x5412, bit = i => f >>> i & 1;
  for (let i = 0; i < 15; i++) {
    if (i < 6) M[i][8] = bit(i); else if (i < 8) M[i + 1][8] = bit(i); else if (i === 8) M[8][7] = bit(i); else M[8][14 - i] = bit(i);
    if (i < 8) M[8][n - 1 - i] = bit(i); else M[n - 15 + i][8] = bit(i);
  }
  M[n - 8][8] = 1;

  let i = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const up = ((right + 1) & 2) === 0;
    for (let k = 0; k < n; k++) for (const c of [right, right - 1]) {
      const r = up ? n - 1 - k : k;
      if (M[r][c] === null) { M[r][c] = ((words[i >> 3] ?? 0) >>> (7 - (i & 7)) & 1) ^ ((r + c) % 2 ? 0 : 1); i++; }
    }
  }
  return M;
}

export function qr(text) {
  const M = matrix(text);
  if (!M) return '';
  const n = M.length + 8, d = M.flatMap((row, r) => row.map((on, c) => on ? `M${c + 4} ${r + 4}h1v1h-1z` : '')).join('');
  return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="App ke link ka QR code"><path fill="#fff" d="M0 0h${n}v${n}H0z"/><path fill="#000" d="${d}"/></svg>`;
}
