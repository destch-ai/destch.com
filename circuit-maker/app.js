/* DESTCH Circuit Maker: an easy schematic editor that runs in the browser. */
{
const AI_URL = '';            // On destch.com: the address of the AI server. Empty = AI only works inside Claude.
const G = 50;                 // grid step
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const snap = v => Math.round(v / G) * G;

/* ---------- Project data ---------- */
let doc = { name: 'My circuit', parts: [], wires: [], syms: {}, view: 'pic' };
let sel = null;               // {k:'p'|'w', id}
let undo = [], redo = [], view = { x: -2000, y: -1500, z: 0.25 };
let paths = {}, nets = {}, drawing = null, drag = null, COMMON = {}, INDEX = null, MAP = {}, code = '';
const libs = {};

/* Power and name tags. They join everywhere with the same name. */
const tag = (g, p) => ({ r: '#', po: 0, pn: 0, pm: 0, g, p: [['~', '1', 0, 0, 0, p, 0, 'W']] });
const TAGS = {
  'Tag:GND': tag([['P', [0, 0, 0, -50], 0, 'N'], ['P', [-50, -50, 50, -50], 12, 'N'], ['P', [-30, -72, 30, -72], 12, 'N'], ['P', [-10, -94, 10, -94], 12, 'N']], 'D'),
  'Tag:PWR': tag([['P', [0, 0, 0, 50], 0, 'N'], ['P', [-30, 50, 0, 90, 30, 50, -30, 50], 0, 'N']], 'U'),
  'Tag:NAME': tag([['P', [0, 0, 0, 30], 0, 'N'], ['C', 0, 45, 15, 0, 'N']], 'U')
};
const rawSym = p => TAGS[p.k] || doc.syms[p.k];
/* Two views of the same circuit: real pictures and schematic. Each view keeps its own places. */
const real = () => doc.view !== 'sch';
const picCache = new WeakMap(), LET = { '1,0': 'L', '-1,0': 'R', '0,1': 'U', '0,-1': 'D' };
function picSym(k, s) {
  if (TAGS[k]) return s; let o = picCache.get(s); if (o) return o; const pic = PICS.make(/^Device:\w+ LED /.test(k) ? 'Device:LED' : k, s);
  o = { r: s.r, g: [], pic, p: s.p.map((q, i) => { const a = pic.at[i]; return [q[0], q[1], a[0], -a[1], 0, LET[a[2] + ',' + a[3]], q[6], q[7]]; }) };
  picCache.set(s, o); return o;
}
const symOf = p => { const s = rawSym(p); return real() ? picSym(p.k, s) : s; };
const picAt = p => `translate(${p.x} ${p.y}) rotate(${(p.r || 0) * 90})`;

/* ---------- Shapes: turn a symbol into lines and text at its place ---------- */
const ROT = [[1, 0, 0, 1], [0, -1, 1, 0], [-1, 0, 0, -1], [0, 1, -1, 0]];
function place(p) {
  const m = ROT[p.r || 0], f = p.m ? -1 : 1;
  return (x, y) => { x *= f; y = -y; return [p.x + m[0] * x + m[1] * y, p.y + m[2] * x + m[3] * y]; };
}
const DIR = { R: [1, 0], L: [-1, 0], U: [0, 1], D: [0, -1] };
function pinsOf(p) {
  const key = p.k + p.x + ',' + p.y + p.r + p.m + doc.view; if (p._pk === key) return p._pins;
  const s = symOf(p), t = place(p), o = t(0, 0);
  const out = s.p.map((q, i) => {
    const [x, y] = t(q[2], q[3]), d = DIR[q[5]] || [1, 0], e = t(d[0], d[1]);
    return { i, name: q[0], num: q[1], x, y, dx: Math.round(o[0] - e[0]), dy: Math.round(o[1] - e[1]), len: q[4], hid: q[6], type: q[7] };
  });
  Object.defineProperty(p, '_pins', { value: out, writable: true, configurable: true, enumerable: false });
  Object.defineProperty(p, '_pk', { value: key, writable: true, configurable: true, enumerable: false });
  return out;
}
const INK = '#0b1f3a', BODY = '#eef4ff', RED = '#a33a00', NUM = '#6a7688';
function shapes(p, plain) {
  const s = symOf(p), t = place(p), out = [];
  if (real() && !plain) {
    if (s.r === '#') {      // a coloured tag, like tape on a wire
      const q = pinsOf(p)[0], L = 70 + p.v.length * 40, x = q.x - q.dx * L, y = q.y - q.dy * L, h = 42, v = q.dy ? 1 : 0, c = isGnd(p.v) ? '#22262b' : p.k === 'Tag:NAME' ? '#1f5fbf' : '#d8261c';
      out.push({ t: 'l', a: v ? [[q.x - h, q.y], [q.x + h, q.y], [q.x + h, y], [q.x - h, y]] : [[q.x, q.y - h], [x, q.y - h], [x, q.y + h], [q.x, q.y + h]], w: 8, c, f: c, z: 1 }, { t: 't', x: (q.x + x) / 2, y: (q.y + y) / 2, s: 46, str: p.v, a: 'm', c: '#ffffff', b: 1, v });
    } else { const b = box(p); const up = pinsOf(p).some(q => !q.hid && q.dy < 0); out.push({ t: 't', x: up ? b.x0 : (b.x0 + b.x1) / 2, y: b.y0 - 60, s: 56, str: p.ref + '  ' + p.v, a: up ? 's' : 'm', c: INK, b: 1 }); }
    return out;
  }
  const line = (a, w, fill, closed) => out.push({ t: 'l', a, w: Math.max(w || 6, 6), f: fill, c: INK, z: closed });
  const fl = f => f === 'F' ? INK : f === 'f' ? BODY : null;
  for (const g of s.g) {
    if (g[0] === 'S') line([t(g[1], g[2]), t(g[3], g[2]), t(g[3], g[4]), t(g[1], g[4])], g[5], fl(g[6]), 1);
    else if (g[0] === 'P') { const a = []; for (let i = 0; i < g[1].length; i += 2) a.push(t(g[1][i], g[1][i + 1])); line(a, g[2], fl(g[3])); }
    else if (g[0] === 'C') { const c = t(g[1], g[2]); out.push({ t: 'c', x: c[0], y: c[1], r: g[3], w: Math.max(g[4], 6), f: fl(g[5]), c: INK }); }
    else if (g[0] === 'A') {
      const [, cx, cy, r, x1, y1, x2, y2, w, f] = g;
      let a = Math.atan2(y1 - cy, x1 - cx), b = Math.atan2(y2 - cy, x2 - cx), d = b - a;
      while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      const pts = []; for (let i = 0; i <= 14; i++) pts.push(t(cx + r * Math.cos(a + d * i / 14), cy + r * Math.sin(a + d * i / 14)));
      line(pts, w, fl(f));
    } else if (g[0] === 'T') { const c = t(g[2], g[3]); out.push({ t: 't', x: c[0], y: c[1], s: g[4], str: g[5], a: 'm', c: INK, v: ((g[1] ? 1 : 0) + (p.r || 0)) % 2 }); }
  }
  // Filled bodies first, so that lines stay on top
  out.sort((a, b) => (b.f === BODY) - (a.f === BODY));
  for (const q of pinsOf(p)) {
    if (q.hid) continue;
    const ix = q.x - q.dx * q.len, iy = q.y - q.dy * q.len, vert = q.dy !== 0;
    if (q.len) out.push({ t: 'l', a: [[q.x, q.y], [ix, iy]], w: 6, c: INK });
    if (plain) continue;
    const up = (x, y, str, sz, c, a, b) => out.push({ t: 't', x: vert ? x - (b || 0) : x, y: vert ? y : y - (b || 0), s: sz, str, a, c, v: vert ? 1 : 0 });
    if (s.pn && q.name !== '~') {
      const nm = q.name.replace(/~/g, '');
      if (s.po) { const k = s.po + 12; up(ix - q.dx * k, iy - q.dy * k, nm, 46, INK, (q.dx > 0 || q.dy < 0) ? 'e' : 's'); }
      else up((q.x + ix) / 2, (q.y + iy) / 2, nm, 42, INK, 'm', 34);
    }
    if (s.pm && q.len >= 90) up((q.x + ix) / 2, (q.y + iy) / 2, q.num, 36, NUM, 'm', 26);
  }
  // Reference and value
  if (!plain) {
    const b = box(p), m = (b.x0 + b.x1) / 2;
    if (s.r === '#') {
      const q = pinsOf(p)[0], L = 120;
      if (p.k !== 'Tag:GND' || p.v !== 'GND') {
        const ex = q.x - q.dx * L, ey = q.y - q.dy * L;
        out.push({ t: 't', x: q.dy ? q.x : ex, y: q.dy ? q.y - q.dy * (L + 15) : ey, s: 48, str: p.v, a: q.dy ? 'm' : (q.dx > 0 ? 'e' : 's'), c: RED, b: 1 });
      }
    } else if (b.x1 - b.x0 < 330 && b.y1 - b.y0 >= b.x1 - b.x0) {
      out.push({ t: 't', x: b.bx1 + 40, y: (b.y0 + b.y1) / 2 - 36, s: 52, str: p.ref, a: 's', c: RED, b: 1 }, { t: 't', x: b.bx1 + 40, y: (b.y0 + b.y1) / 2 + 36, s: 50, str: p.v, a: 's', c: INK });
    } else {
      const top = b.pinTop ? b.y0 - 40 : b.by0 - 40;
      out.push({ t: 't', x: m, y: top - 72, s: 52, str: p.ref, a: 'm', c: RED, b: 1 }, { t: 't', x: m, y: top, s: 50, str: p.v, a: 'm', c: INK });
    }
  }
  return out;
}
function box(p) {
  const s = symOf(p), t = place(p); let X = [], Y = [];
  if (real() && s.r === '#') {
    const q = pinsOf(p)[0], L = snap(70 + p.v.length * 40) + 20, X1 = q.x - q.dx * L, Y1 = q.y - q.dy * L, h = 42, a = Math.min(q.x, X1) - (q.dy ? h : 0), b = Math.max(q.x, X1) + (q.dy ? h : 0), c = Math.min(q.y, Y1) - (q.dx ? h : 0), d = Math.max(q.y, Y1) + (q.dx ? h : 0);
    return { bx0: a, bx1: b, by0: c, by1: d, x0: a, x1: b, y0: c, y1: d, pinTop: false };
  }
  if (s.pic) {
    const c = s.pic, a = t(c.x0, -c.y0), b = t(c.x1, -c.y1), x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
    if (c.block) { const e = t(c.block[0], -c.block[1]), f = t(c.block[2], -c.block[3]); return { bx0: Math.min(e[0], f[0]), bx1: Math.max(e[0], f[0]), by0: Math.min(e[1], f[1]), by1: Math.max(e[1], f[1]), x0, x1, y0, y1, pinTop: false }; }
    return { bx0: x0 + 50, bx1: x1 - 50, by0: y0 + 50, by1: y1 - 50, x0, x1, y0, y1, pinTop: false };
  }
  const add = (x, y) => { const q = t(x, y); X.push(q[0]); Y.push(q[1]); };
  for (const g of s.g) {
    if (g[0] === 'S') { add(g[1], g[2]); add(g[3], g[4]); }
    else if (g[0] === 'P') for (let i = 0; i < g[1].length; i += 2) add(g[1][i], g[1][i + 1]);
    else if (g[0] === 'C') { add(g[1] - g[3], g[2] - g[3]); add(g[1] + g[3], g[2] + g[3]); }
    else if (g[0] === 'A') { add(g[4], g[5]); add(g[6], g[7]); }
  }
  const pins = pinsOf(p).filter(q => !q.hid);
  if (!X.length) for (const q of pins) { X.push(q.x - q.dx * q.len); Y.push(q.y - q.dy * q.len); }
  const bx0 = Math.min(...X), bx1 = Math.max(...X), by0 = Math.min(...Y), by1 = Math.max(...Y);
  const x0 = Math.min(bx0, ...pins.map(q => q.x)), x1 = Math.max(bx1, ...pins.map(q => q.x)), y0 = Math.min(by0, ...pins.map(q => q.y)), y1 = Math.max(by1, ...pins.map(q => q.y));
  return { bx0, bx1, by0, by1, x0, x1, y0, y1, pinTop: y0 < by0 };
}

/* ---------- Connections ---------- */
const part = id => doc.parts.find(p => p.id === id);
const pinAt = e => { const p = part(e[0]); return p && pinsOf(p)[e[1]]; };
function findNets() {
  const up = {}, find = k => { while (up[k] !== k) k = up[k] = up[up[k]]; return k; }, join = (a, b) => { up[find(a)] = find(b); };
  const at = {}, names = {};
  for (const p of doc.parts) {
    rawSym(p).p.forEach((q, i) => {      // legs with the same place on the symbol are one leg inside the chip
      const k = p.id + '.' + i; up[k] = k;
      const c = p.id + ':' + q[2] + ',' + q[3]; if (at[c]) join(k, at[c]); else at[c] = k;
    });
    if (rawSym(p).r === '#') { const k = p.id + '.0', n = p.v.toUpperCase(); if (names[n]) join(k, names[n]); else names[n] = k; }
  }
  for (const w of doc.wires) join(w.a[0] + '.' + w.a[1], w.b[0] + '.' + w.b[1]);
  nets = {}; for (const k in up) nets[k] = find(k);
}

/* Find a clean path for every wire: around parts, never on top of another wire. */
class Heap { constructor() { this.a = []; } push(k, v) { const a = this.a; let i = a.length; a.push([k, v]); while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } } pop() { const a = this.a, t = a[0], e = a.pop(); if (a.length) { a[0] = e; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1][0] < a[c][0]) c++; if (a[i][0] <= a[c][0]) break; [a[c], a[i]] = [a[i], a[c]]; i = c; } } return t; } }
const MX = [1, 0, -1, 0], MY = [0, 1, 0, -1];
function elbow(a, b) {
  if (a.x === b.x || a.y === b.y) return [[a.x, a.y], [b.x, b.y]];
  if (a.dx || !a.dy) { const m = snap((a.x + b.x) / 2); return [[a.x, a.y], [m, a.y], [m, b.y], [b.x, b.y]]; }
  const m = snap((a.y + b.y) / 2); return [[a.x, a.y], [a.x, m], [b.x, m], [b.x, b.y]];
}
function route() {
  findNets(); paths = {};
  if (!doc.parts.length) return;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const bx = doc.parts.map(p => [p, box(p)]);
  for (const [, b] of bx) { x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1); }
  x0 = snap(x0) - 600; y0 = snap(y0) - 600; x1 = snap(x1) + 600; y1 = snap(y1) + 600;
  const W = (x1 - x0) / G + 1, H = (y1 - y0) / G + 1, N = W * H;
  if (N > 400000) { for (const w of doc.wires) { const a = pinAt(w.a), b = pinAt(w.b); if (a && b) paths[w.id] = elbow(a, b); } return; }
  const cell = (x, y) => Math.round((y - y0) / G) * W + Math.round((x - x0) / G);
  const block = new Uint8Array(N), hN = new Array(N), vN = new Array(N), own = new Array(N);
  for (const [p, b] of bx) {
    for (let y = Math.ceil(b.by0 / G) * G; y <= b.by1; y += G) for (let x = Math.ceil(b.bx0 / G) * G; x <= b.bx1; x += G) block[cell(x, y)] = 1;
    for (const q of pinsOf(p)) if (!q.hid) {
      const n = nets[p.id + '.' + q.i];
      for (let d = 0; d < q.len; d += G) { const c = cell(q.x - q.dx * d, q.y - q.dy * d); if (d) block[c] = 1; }
      const c = cell(q.x, q.y); own[c] = n; block[c] = 0;
    }
  }
  const near = [];   // keep free space in front of pins of other nets
  for (const [p] of bx) for (const q of pinsOf(p)) if (!q.hid) { const c = cell(q.x + q.dx * G, q.y + q.dy * G); if (c >= 0 && c < N) near[c] = nets[p.id + '.' + q.i]; }
  const len = w => { const a = pinAt(w.a), b = pinAt(w.b); return a && b ? Math.abs(a.x - b.x) + Math.abs(a.y - b.y) : 0; };
  for (const w of [...doc.wires].sort((a, b) => len(a) - len(b))) {
    const A = pinAt(w.a), B = pinAt(w.b); if (!A || !B) continue;
    const n = nets[w.a[0] + '.' + w.a[1]], S = cell(A.x, A.y), T = cell(B.x, B.y), tx = T % W, ty = (T - tx) / W;
    if (S === T) { paths[w.id] = [[A.x, A.y]]; continue; }
    const cost = new Map(), from = new Map(), open = new Heap(); let end = -1, steps = 0;
    for (let d = 0; d < 4; d++) { const c = (MX[d] === A.dx && MY[d] === A.dy) ? 0 : (MX[d] === -A.dx && MY[d] === -A.dy) ? 40 : 6; cost.set(S * 4 + d, c); open.push(c, S * 4 + d); }
    while (open.a.length && steps++ < 160000) {
      const [, k] = open.pop(), c = k >> 2, d = k & 3; if (c === T) { end = k; break; }
      const g = cost.get(k); if (from.has(-k - 1)) continue; from.set(-k - 1, 1);
      const x = c % W, y = (c - x) / W;
      for (let e = 0; e < 4; e++) {
        if (e === ((d + 2) & 3)) continue;
        const nx = x + MX[e], ny = y + MY[e]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const m = ny * W + nx, o = own[m];
        if (block[m] && m !== T) continue; if (o !== undefined && o !== n) continue;
        const same = e & 1 ? vN : hN, cross = e & 1 ? hN : vN;
        if ((same[m] !== undefined && same[m] !== n) || (same[c] !== undefined && same[c] !== n)) continue;
        if (e !== d && cross[c] !== undefined && cross[c] !== n) continue;
        let q = g + (same[m] === n ? 0.6 : 1) + (e !== d ? 4 : 0) + (cross[m] !== undefined && cross[m] !== n ? 3 : 0) + (near[m] !== undefined && near[m] !== n ? 5 : 0);
        if (m === T && !(MX[e] === -B.dx && MY[e] === -B.dy)) q += 6;
        const j = m * 4 + e; if (cost.has(j) && cost.get(j) <= q) continue;
        cost.set(j, q); from.set(j, k); open.push(q + Math.abs(nx - tx) * 0.6 + Math.abs(ny - ty) * 0.6, j);
      }
    }
    if (end < 0) { paths[w.id] = elbow(A, B); paths[w.id].bad = 1; continue; }
    const cs = []; for (let k = end; k !== undefined; k = from.get(k)) cs.push(k >> 2);
    cs.reverse();
    for (let i = 1; i < cs.length; i++) { const o = Math.abs(cs[i] - cs[i - 1]) === 1 ? hN : vN; o[cs[i]] = n; o[cs[i - 1]] = n; }
    const pts = cs.map(c => [x0 + (c % W) * G, y0 + Math.floor(c / W) * G]);
    paths[w.id] = pts.filter((q, i) => !i || i === pts.length - 1 || !((pts[i - 1][0] === q[0] && pts[i + 1][0] === q[0]) || (pts[i - 1][1] === q[1] && pts[i + 1][1] === q[1])));
  }
}
function dots() {
  const m = {}, out = [];
  for (const w of doc.wires) {
    const a = paths[w.id]; if (!a) continue; const n = nets[w.a[0] + '.' + w.a[1]];
    for (let i = 1; i < a.length; i++) {
      const dx = Math.sign(a[i][0] - a[i - 1][0]), dy = Math.sign(a[i][1] - a[i - 1][1]); let [x, y] = a[i - 1], g = 0;
      while ((x !== a[i][0] || y !== a[i][1]) && g++ < 9999) { const k = n + '|' + x + ',' + y; (m[k] ??= new Set()).add(dx + ',' + dy); x += dx * G; y += dy * G; (m[n + '|' + x + ',' + y] ??= new Set()).add(-dx + ',' + -dy); if (!dx && !dy) break; }
    }
  }
  const pin = new Set(); for (const p of doc.parts) for (const q of pinsOf(p)) if (!q.hid) pin.add(q.x + ',' + q.y);
  for (const k in m) { const c = k.slice(k.indexOf('|') + 1); if (m[k].size + (pin.has(c) ? 1 : 0) >= 3) out.push([...c.split(',').map(Number), k.slice(0, k.indexOf('|'))]); }
  return out;
}

/* ---------- Drawing on screen ---------- */
const svgOf = s => s.t === 'l' ? `<poly${s.z ? 'gon' : 'line'} points="${s.a.map(q => q.join()).join(' ')}" fill="${s.f || 'none'}" stroke="${s.c}" stroke-width="${s.w}" stroke-linejoin="round" stroke-linecap="round"/>`
  : s.t === 'c' ? `<circle cx="${s.x}" cy="${s.y}" r="${s.r}" fill="${s.f || 'none'}" stroke="${s.c}" stroke-width="${s.w}"/>`
  : `<text x="${s.x}" y="${s.y}" font-size="${s.s * 1.25}" fill="${s.c}" text-anchor="${{ s: 'start', m: 'middle', e: 'end' }[s.a]}" dominant-baseline="central"${s.b ? ' font-weight="700"' : ''}${s.v ? ` transform="rotate(-90 ${s.x} ${s.y})"` : ''}>${esc(s.str)}</text>`;
const WIRE = '#0a7d43', COL = ['#f2b705', '#2f7de1', '#2fa56a', '#ff7b1a', '#8e4fd0', '#1fb5c4', '#d64f9a', '#8a5a2b'];
let tint = {};
function paint() {      // black for ground, red for power, other colours for signals
  tint = {}; for (const p of doc.parts) if (rawSym(p).r === '#' && p.k !== 'Tag:NAME') tint[nets[p.id + '.0']] = isGnd(p.v) ? '#22262b' : '#d8261c';
  let i = 0; for (const w of doc.wires) tint[nets[w.a.join('.')]] ??= COL[i++ % COL.length];
}
const wcol = w => real() ? tint[nets[w.a.join('.')]] || WIRE : WIRE;
function wireSvg(w) {
  const a = paths[w.id]; if (!a) return ''; const on = sel?.k === 'w' && sel.id === w.id, s = a.map(q => q.join()).join(' ');
  return `<g data-w="${w.id}"><polyline points="${s}" fill="none" stroke="transparent" stroke-width="60"/><polyline points="${s}" fill="none" stroke="${on ? '#ff6b00' : wcol(w)}" stroke-width="${real() ? (on ? 34 : 26) : on ? 16 : 9}" stroke-linejoin="round" stroke-linecap="round"/>${real() ? `<polyline points="${s}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>` : ''}</g>`;
}
const dotSvg = () => dots().map(d => `<circle cx="${d[0]}" cy="${d[1]}" r="${real() ? 26 : 19}" fill="${real() ? tint[d[2]] || WIRE : WIRE}"/>`).join('');
const picOf = p => { const s = symOf(p); return s.pic ? `<g transform="${picAt(p)}">${PICS.dress(s.pic.svg, p.v)}</g>` : ''; };
function draw() {
  const used = new Set(doc.wires.flatMap(w => [w.a.join('.'), w.b.join('.')]));
  paint(); $('wires').innerHTML = doc.wires.map(wireSvg).join('') + dotSvg();
  if (($('layer').lastElementChild.id === 'wires') !== real()) $('layer').append($(real() ? 'wires' : 'parts'));   // wires lie on top of the boards
  $('sheet').classList.toggle('real', real()); $('vPic').setAttribute('aria-pressed', real()); $('vSch').setAttribute('aria-pressed', !real()); $('bFlip').hidden = real();
  $('parts').innerHTML = doc.parts.map(p => {
    const b = box(p), on = sel?.k === 'p' && sel.id === p.id;
    return `<g data-p="${p.id}"><rect x="${b.x0}" y="${b.y0}" width="${b.x1 - b.x0}" height="${b.y1 - b.y0}" fill="transparent"/>${on ? `<rect x="${b.x0 - 35}" y="${b.y0 - 35}" width="${b.x1 - b.x0 + 70}" height="${b.y1 - b.y0 + 70}" rx="25" fill="#ff6b0014" stroke="#ff6b00" stroke-width="9" stroke-dasharray="34 22"/>` : ''}${picOf(p)}${shapes(p).map(svgOf).join('')}</g>`;
  }).join('');
  $('pins').innerHTML = doc.parts.flatMap(p => pinsOf(p).filter(q => !q.hid).map(q => `<g class="pin${used.has(p.id + '.' + q.i) ? ' on' : ''}" data-n="${p.id}.${q.i}"><circle class="hit" cx="${q.x}" cy="${q.y}" r="${matchMedia('(pointer:coarse)').matches ? 62 : 46}"/><circle class="dot" cx="${q.x}" cy="${q.y}" r="${real() ? 24 : 17}"/><title>${esc(p.ref + ' ' + (q.name === '~' ? q.num : q.name.replace(/~/g, '')))}</title></g>`)).join('');
  $('empty').hidden = doc.parts.length > 0;
  $('bUndo').disabled = !undo.length; $('bRedo').disabled = !redo.length;
  if (document.activeElement !== $('pname')) $('pname').value = doc.name;
  look(); side(); window.simDraw?.();
}
function look() {
  const r = $('sheet').getBoundingClientRect();
  $('sheet').setAttribute('viewBox', `${view.x} ${view.y} ${r.width / view.z || 1} ${r.height / view.z || 1}`);
  const s = 100 * view.z * (view.z < 0.1 ? 5 : 1);
  $('sheet').style.backgroundSize = `${s}px ${s}px`; $('sheet').style.backgroundPosition = `${-view.x * view.z - s / 2}px ${-view.y * view.z - s / 2}px`;
}
function bounds() {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  if (real()) for (const p of doc.parts) { const b = box(p); add(b.x0, b.y0); add(b.x1, b.y1); }
  for (const p of doc.parts) for (const s of shapes(p)) {
    if (s.t === 'l') s.a.forEach(q => add(...q)); else if (s.t === 'c') { add(s.x - s.r, s.y - s.r); add(s.x + s.r, s.y + s.r); }
    else { const w = s.str.length * s.s * 0.72, l = s.a === 's' ? 0 : s.a === 'm' ? w / 2 : w; if (s.v) { add(s.x - s.s, s.y - w); add(s.x + s.s, s.y + w); } else { add(s.x - l, s.y - s.s); add(s.x - l + w, s.y + s.s); } }
  }
  for (const k in paths) paths[k].forEach(q => add(...q));
  return x0 > x1 ? { x0: -1000, y0: -700, x1: 1000, y1: 700 } : { x0, y0, x1, y1 };
}
function fit() {
  const b = bounds(), r = $('sheet').getBoundingClientRect(), w = b.x1 - b.x0, h = b.y1 - b.y0; if (!r.width) return;
  view.z = Math.min(0.5, (r.width - 50) / w, (r.height - 70) / h);
  view.x = (b.x0 + b.x1) / 2 - r.width / view.z / 2; view.y = (b.y0 + b.y1) / 2 - r.height / view.z / 2; look();
}
function zoom(k, cx, cy) {
  const r = $('sheet').getBoundingClientRect(); cx = cx ?? r.width / 2; cy = cy ?? r.height / 2;
  const z = Math.min(1.5, Math.max(0.02, view.z * k)); view.x += cx / view.z - cx / z; view.y += cy / view.z - cy / z; view.z = z; look();
}

/* ---------- Changing the circuit ---------- */
const pack = () => JSON.stringify(doc);
function keep() { undo.push(pack()); if (undo.length > 80) undo.shift(); redo = []; }
function done() {
  const ids = new Set(doc.parts.map(p => p.id)); doc.wires = doc.wires.filter(w => ids.has(w.a[0]) && ids.has(w.b[0]));
  const ks = new Set(doc.parts.map(p => p.k)); for (const k in doc.syms) if (!ks.has(k)) delete doc.syms[k];
  // Two pins on the same spot are joined with a wire
  findNets(); const spot = {};
  for (const p of doc.parts) for (const q of pinsOf(p)) if (!q.hid) { const c = q.x + ',' + q.y, o = spot[c]; if (o && o[0] !== p.id && nets[o.join('.')] !== nets[p.id + '.' + q.i]) { doc.wires.push({ id: newId(), a: o, b: [p.id, q.i] }); findNets(); } spot[c] ??= [p.id, q.i]; }
  route(); draw(); store();
}
function store() { try { localStorage.setItem('destchCircuit', pack()); } catch {} }
function step(a, b) { if (!a.length) return; b.push(pack()); const v = doc.view; doc = JSON.parse(a.pop()); if (doc.view !== v) home(); sel = null; stopWire(); route(); draw(); store(); }
const newId = () => 1 + Math.max(0, ...doc.parts.map(p => p.id), ...doc.wires.map(w => w.id));
function nextRef(r) { if (r === '#') return ''; let n = 1; while (doc.parts.some(p => p.ref === r + n)) n++; return r + n; }
async function getSym(k) {
  if (TAGS[k]) return TAGS[k]; if (doc.syms[k]) return doc.syms[k]; if (COMMON[k]) return COMMON[k].s;
  const i = k.indexOf(':'), lib = k.slice(0, i), name = k.slice(i + 1);
  if (!/^[\w+.-]+$/.test(lib)) return null;
  await index(); const row = INDEX.find(r => r[1] === lib && r[0] === name); if (!row) return null;
  const f = MAP[lib]; libs[f] ??= get('p' + f + '.json').catch(e => { delete libs[f]; throw e; });
  return (await libs[f])[lib][row[2] || name];
}
/* Standard values that shops sell: made by rule, so that the list stays small */
function values() {
  const E6 = [10, 15, 22, 33, 47, 68], E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82], E24 = [10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91], E96 = Array.from({ length: 96 }, (_, i) => Math.round(100 * 10 ** (i / 96)));
  const out = [], add = (sym, v, tail, about, kw, n = 2) => out.push([v + ' ' + tail, 'Device', sym, about, kw, n, v]), num = x => String(+x.toPrecision(3));
  const ohm = o => o >= 1e6 ? num(o / 1e6) + 'M' : o >= 1e3 ? num(o / 1e3) + 'k' : num(o), far = p => p >= 1e6 ? num(p / 1e6) + 'uF' : p >= 1e3 ? num(p / 1e3) + 'nF' : num(p) + 'pF';
  const range = (S, lo, hi, f) => { for (let d = -2; d < 9; d++) for (const m of S) { const x = m * 10 ** d; if (x >= lo * 0.9999 && x <= hi * 1.0001) f(x); } }, uH = u => u >= 1000 ? num(u / 1000) + 'mH' : num(u) + 'uH';
  for (const [w, n] of [['1/4W', 'Resistor 5%, 1/4 watt'], ['1/2W', 'Resistor 5%, 1/2 watt'], ['1W', 'Resistor 5%, 1 watt'], ['2W', 'Resistor 5%, 2 watt']]) range(E24, 1, 1e7, o => add('R', ohm(o), 'resistor ' + w, n, 'resistor ohm carbon film'));
  range(E96, 10, 1e6, o => add('R', ohm(o), 'resistor 1%', 'Metal film resistor 1%, 1/4 watt', 'resistor ohm precision'));
  for (const z of ['0402', '0603', '0805', '1206']) range(E96, 1, 1e7, o => add('R', ohm(o), 'resistor SMD ' + z, 'SMD chip resistor 1%, size ' + z, 'resistor ohm surface mount'));
  range(E12, 10, 1e6, c => add('C', far(c), 'ceramic capacitor', 'Ceramic capacitor, 50V', 'capacitor cap'));
  for (const z of ['0402', '0603', '0805', '1206', '1210']) range(E12, 10, 1e6, c => add('C', far(c), 'capacitor SMD ' + z, 'SMD ceramic capacitor, size ' + z, 'capacitor cap surface mount'));
  range(E6, 1e3, 1e6, c => add('C', far(c), 'film capacitor', 'Film capacitor, 100V', 'capacitor cap'));
  for (const v of [16, 25, 35, 50]) range(E6, 1e6, 47e8, c => add('C_Polarized', far(c), 'electrolytic ' + v + 'V', 'Electrolytic capacitor (+ and -), ' + v + ' volt', 'capacitor cap polarized'));
  range(E12, 1, 1e4, u => add('L', uH(u), 'inductor', 'Inductor (coil)', 'coil choke')); range(E12, 1, 1e3, u => add('L', uH(u), 'inductor SMD', 'SMD power inductor', 'coil choke'));
  for (const c of ['Red', 'Green', 'Blue', 'Yellow', 'White', 'Orange', 'Infrared', 'UV']) for (const z of ['3mm', '5mm', '10mm', 'SMD 0603', 'SMD 0805']) add('LED', c, 'LED ' + z, c + ' LED, ' + z, 'light diode');
  for (const o of [100, 500, 1e3, 2e3, 5e3, 1e4, 2e4, 5e4, 1e5, 25e4, 5e5, 1e6]) { add('R_Potentiometer', ohm(o), 'potentiometer', 'Potentiometer with knob', 'pot variable resistor', 3); add('R_Potentiometer_Trim', ohm(o), 'trimmer', 'Small trimmer potentiometer', 'pot variable resistor preset', 3); }
  for (const f of ['32.768kHz', '4MHz', '6MHz', '8MHz', '10MHz', '11.0592MHz', '12MHz', '14.7456MHz', '16MHz', '18.432MHz', '20MHz', '24MHz', '25MHz', '26MHz', '27MHz', '40MHz']) add('Crystal', f, 'crystal', 'Quartz crystal', 'xtal clock');
  for (const a of ['100mA', '250mA', '500mA', '1A', '2A', '3A', '5A', '10A', '15A', '20A']) add('Fuse', a, 'fuse', 'Glass fuse 5x20 mm', 'protection');
  return out;
}
const get = u => fetch(u).then(r => { if (!r.ok) throw Error('no file'); return r.json(); });
const index = () => index.p ??= Promise.all([get('index.json'), get('map.json')]).then(([d, m]) => { MAP = m; INDEX = d.concat(values()); }).catch(e => { index.p = null; throw e; });
function freePlace(p, others) {   // look for an empty place, going around in circles
  const x = p.x, y = p.y;
  for (let i = 0; i < 200; i++) {
    const b = box(p); if (!others.some(o => { const c = box(o); return b.x0 - 150 < c.x1 && b.x1 + 150 > c.x0 && b.y0 - 150 < c.y1 && b.y1 + 150 > c.y0; })) return;
    const a = i * 0.9, d = 200 + i * 90; p.x = snap(x + Math.cos(a) * d); p.y = snap(y + Math.sin(a) * d);
  }
}
async function addPart(k, at, v) {
  let s; try { s = await getSym(k); } catch { s = null; }
  if (!s) return say('This part could not load. Please try again.');
  keep(); if (!TAGS[k]) doc.syms[k] = s;
  const r = $('sheet').getBoundingClientRect(); let x = at ? at[0] : view.x + r.width / view.z / 2, y = at ? at[1] : view.y + r.height / view.z / 2;
  x = snap(x); y = snap(y); const p = { id: newId(), k, ref: nextRef(s.r), v: v ?? COMMON[k]?.v ?? INDEX?.find(r => r[6] && r[1] + ':' + r[0] === k)?.[6] ?? '', x, y, r: 0, m: 0 };
  if (!p.v) p.v = k.slice(k.indexOf(':') + 1);
  if (!at) freePlace(p, doc.parts);
  doc.parts.push(p); sel = { k: 'p', id: p.id }; done();
  if (!at) { const b = box(p); if (b.x0 < view.x || b.x1 > view.x + r.width / view.z || b.y0 < view.y || b.y1 > view.y + r.height / view.z) fit(); }
  return p;
}
function connect(a, b) {
  if (a[0] === b[0] && a[1] === b[1]) return;
  if (doc.wires.some(w => (w.a + '' === a + '' && w.b + '' === b + '') || (w.a + '' === b + '' && w.b + '' === a + ''))) return say('These two pins are already joined.');
  keep(); doc.wires.push({ id: newId(), a, b }); done();
}
/* Tags that belong to one part only: they move, turn and go away with it */
function tagsOf(id) {
  const out = [];
  for (const t of doc.parts) if (rawSym(t).r === '#') { const w = doc.wires.filter(w => w.a[0] === t.id || w.b[0] === t.id); if (w.length === 1) { const e = w[0].a[0] === t.id ? w[0].b : w[0].a; if (e[0] === id) out.push([t, e]); } }
  return out;
}
const tagRot = (k, q) => k === 'Tag:GND' ? (q.dx > 0 ? 3 : q.dx < 0 ? 1 : q.dy < 0 ? 2 : 0) : (q.dx > 0 ? 1 : q.dx < 0 ? 3 : q.dy > 0 ? 2 : 0);
function remove() {
  if (!sel) return; keep();
  if (sel.k === 'p') { const gone = tagsOf(sel.id).map(t => t[0].id); doc.parts = doc.parts.filter(p => !gone.includes(p.id)); doc.wires = doc.wires.filter(w => w.a[0] !== sel.id && w.b[0] !== sel.id); doc.parts = doc.parts.filter(p => p.id !== sel.id); }
  else doc.wires = doc.wires.filter(w => w.id !== sel.id);
  sel = null; done();
}
function turn(flip) { const p = sel?.k === 'p' && part(sel.id); if (!p) return; keep();
  const far = tagsOf(p.id).map(([t, e]) => { const q = pinAt(e); return [t, e, Math.max(100, snap(Math.abs(t.x - q.x) + Math.abs(t.y - q.y)))]; });
  if (flip) p.m = p.m ? 0 : 1; else p.r = ((p.r || 0) + 1) % 4;
  for (const [t, e, d] of far) { const q = pinAt(e); t.x = q.x + q.dx * d; t.y = q.y + q.dy * d; t.r = tagRot(t.k, q); t.m = 0; } done(); }
function copy() { const p = sel?.k === 'p' && part(sel.id); if (!p) return; keep(); const q = { ...p, id: newId(), x: p.x + 300, y: p.y + 300, ref: nextRef(symOf(p).r) }; doc.parts.push(q); sel = { k: 'p', id: q.id }; done(); }

/* ---------- Mouse, pen and finger ---------- */
const at = e => { const r = $('sheet').getBoundingClientRect(); return [view.x + (e.clientX - r.left) / view.z, view.y + (e.clientY - r.top) / view.z]; };
const stopWire = () => { drawing = null; $('ghost').innerHTML = ''; $('sheet').classList.remove('wiring'); };
function ghost(e) {
  if (!drawing) return; const a = pinAt(drawing); if (!a) return stopWire(); const [x, y] = at(e);
  $('ghost').innerHTML = `<polyline points="${elbow(a, { x, y }).map(q => q.join()).join(' ')}" fill="none" stroke="#ff6b00" stroke-width="11" stroke-dasharray="34 24"/>`;
}
const fingers = new Map(); let pinch = 0;
const hitPin = e => { const t = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-n]'); return t ? t.dataset.n.split('.').map(Number) : null; };
$('sheet').addEventListener('pointerdown', e => {
  fingers.set(e.pointerId, e); $('sheet').setPointerCapture(e.pointerId); document.activeElement?.blur?.();
  if (fingers.size === 2) { if (drag?.k === 'p' && drag.moved) { doc = JSON.parse(undo.pop()); route(); draw(); } drag = null; stopWire(); pinch = 0; return; }
  const n = hitPin(e), t = document.elementFromPoint(e.clientX, e.clientY), w = t?.closest?.('[data-w]'), p = t?.closest?.('[data-p]');
  if (n) {
    if (drawing) { const a = drawing; stopWire(); connect(a, n); return; }
    drawing = n; drag = { k: 'n', n, x: e.clientX, y: e.clientY }; $('sheet').classList.add('wiring'); say('Now press the second pin.'); return;
  }
  if (drawing && w) {   // join to an existing wire
    const q = doc.wires.find(o => o.id === +w.dataset.w), [x, y] = at(e), d = m => { const c = pinAt(m); return Math.hypot(c.x - x, c.y - y); }, a = drawing; stopWire(); connect(a, d(q.a) < d(q.b) ? q.a : q.b); return;
  }
  if (drawing) { stopWire(); say('Wire stopped.'); }
  if (p) { const o = part(+p.dataset.p), [x, y] = at(e); sel = { k: 'p', id: o.id }; drag = { k: 'p', o, dx: o.x - x, dy: o.y - y, before: pack(), tags: tagsOf(o.id).map(t => t[0]) }; draw(); }
  else if (w) { sel = { k: 'w', id: +w.dataset.w }; drag = null; draw(); }
  else { drag = { k: 'v', x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; if (sel) { sel = null; draw(); } }
});
$('sheet').addEventListener('pointermove', e => {
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, e);
  if (fingers.size === 2) {
    const [a, b] = [...fingers.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), r = $('sheet').getBoundingClientRect();
    if (pinch) zoom(d / pinch, (a.clientX + b.clientX) / 2 - r.left, (a.clientY + b.clientY) / 2 - r.top); pinch = d; return;
  }
  ghost(e); if (!drag) return;
  if (drag.k === 'v') { view.x = drag.vx - (e.clientX - drag.x) / view.z; view.y = drag.vy - (e.clientY - drag.y) / view.z; look(); }
  if (drag.k === 'p') {
    const [x, y] = at(e), nx = snap(x + drag.dx), ny = snap(y + drag.dy), o = drag.o; if (nx === o.x && ny === o.y) return;
    if (!drag.moved) { undo.push(drag.before); redo = []; drag.moved = 1; }
    for (const t of drag.tags) { t.x += nx - o.x; t.y += ny - o.y; }
    o.x = nx; o.y = ny; for (const w of doc.wires) if (w.a[0] === o.id || w.b[0] === o.id) paths[w.id] = elbow(pinAt(w.a), pinAt(w.b)); draw();
  }
});
const lift = e => {
  fingers.delete(e.pointerId); pinch = 0;
  if (drag?.k === 'p') drag.moved ? done() : e.type === 'pointerup' && window.simTap?.(drag.o);
  if (drag?.k === 'n' && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 12) { const n = hitPin(e), a = drag.n; if (n && n + '' !== a + '') { stopWire(); connect(a, n); } else if (!n) stopWire(); }
  drag = null;
};
$('sheet').addEventListener('pointerup', lift); $('sheet').addEventListener('pointercancel', lift);
$('sheet').addEventListener('wheel', e => { e.preventDefault(); const r = $('sheet').getBoundingClientRect(); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
addEventListener('keydown', e => {
  if (e.target.closest?.('input,textarea,select')) return; const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (c && k === 'z') { e.preventDefault(); e.shiftKey ? step(redo, undo) : step(undo, redo); } else if (c && k === 'y') { e.preventDefault(); step(redo, undo); }
  else if (c && k === 'd') { e.preventDefault(); copy(); } else if (c) return;
  else if (k === 'delete' || k === 'backspace') { e.preventDefault(); remove(); } else if (k === 'r') turn(); else if (k === 'f') turn(1); else if (k === 'escape') { stopWire(); sel = null; draw(); }
});

/* ---------- Parts list on the left ---------- */
function thumb(s, k) {
  if (real() && k && !TAGS[k]) { const c = picSym(k, s).pic, d = Math.max(c.x1 - c.x0, c.y1 - c.y0) * 1.12; return `<svg viewBox="${(c.x0 + c.x1 - d) / 2} ${(c.y0 + c.y1 - d) / 2} ${d} ${d}" aria-hidden="true">${PICS.dress(c.svg, COMMON[k]?.v)}</svg>`; }
  const was = doc.view; doc.view = 'sch'; try { return thumbSch(s); } finally { doc.view = was; }
}
function thumbSch(s) {
  const p = { k: '_t', x: 0, y: 0, r: 0, m: 0, ref: '', v: '' }; doc.syms._t = s; const b = box(p), d = Math.max(b.x1 - b.x0, b.y1 - b.y0) + 40;
  const h = shapes(p, 1).map(q => svgOf({ ...q, w: Math.max(q.w || 0, d / 60) })).join(''); delete doc.syms._t;
  return `<svg viewBox="${(b.x0 + b.x1 - d) / 2} ${(b.y0 + b.y1 - d) / 2} ${d} ${d}" aria-hidden="true">${h}</svg>`;
}
const TAGROW = [['Tag:GND', 'GND (ground)', 'GND'], ['Tag:PWR', '+5V', '+5V'], ['Tag:PWR', '+3V3', '+3V3'], ['Tag:PWR', '+12V', '+12V'], ['Tag:PWR', 'VIN', 'VIN'], ['Tag:NAME', 'Name tag', 'SIGNAL']];
function home() {
  const cats = {}; for (const k in COMMON) (cats[COMMON[k].c] ??= []).push(k);
  $('list').innerHTML = `<details open><summary>Power and ground</summary><div class="grid">${TAGROW.map(r => `<button data-k="${r[0]}" data-v="${r[2]}">${thumb(TAGS[r[0]])}<span>${r[1]}</span></button>`).join('')}</div></details>` +
    Object.keys(cats).map((c, i) => `<details${i < 2 ? ' open' : ''}><summary>${esc(c)}</summary><div class="grid">${cats[c].map(k => `<button data-k="${esc(k)}">${thumb(COMMON[k].s, k)}<span>${esc(COMMON[k].t)}</span></button>`).join('')}</div></details>`).join('');
}
function search(q, n = 60) {
  const ws = q.toLowerCase().split(/\s+/).filter(Boolean), out = []; if (!ws.length) return out;
  for (const k in COMMON) { const c = COMMON[k], a = (k + ' ' + c.t + ' ' + c.c).toLowerCase(); if (ws.every(w => a.includes(w))) out.push([200 - c.t.length / 10, k, c.t, k.split(':')[1], c.s.p.filter(p => !p[6]).length]); }
  for (const r of INDEX || []) {
    const nm = r[0].toLowerCase(), all = nm + ' ' + (r[3] + ' ' + r[4] + ' ' + r[1]).toLowerCase(); let s = 0, ok = 1;
    for (const w of ws) { if (nm === w) s += 100; else if (nm.startsWith(w)) s += 60; else if (nm.includes(w)) s += 35; else if (all.includes(w)) s += 10; else { ok = 0; break; } }
    const k = r[1] + ':' + r[0]; if (ok && !COMMON[k]) out.push([s - nm.length / 10 + (r[1] === 'Device' ? 8 : 0), k, r[0], r[3] || r[1].replaceAll('_', ' '), r[5]]);
  }
  out.sort((a, b) => b[0] - a[0]); out.total = out.length; const o = out.slice(0, n); o.total = out.total; return o;
}
let timer;
function find() {
  const q = $('q').value.trim(); if (!q) return home();
  const r = search(q);
  $('list').innerHTML = (r.length ? `<p class="hint">${r.total.toLocaleString('en')} found${r.total > r.length ? ', best ' + r.length + ' shown' : ''}</p>` : `<p class="hint">${INDEX ? 'Nothing found. Try a shorter word.' : 'Loading the big parts list…'}</p>`) +
    r.map(x => `<button class="row" data-k="${esc(x[1])}"><b>${esc(x[2])}</b><span>${esc(x[3])}</span><i>${x[4]} pins</i></button>`).join('');
}
$('q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(find, 140); if (!INDEX) index().then(find).catch(() => say('The big parts list could not load.')); });
$('list').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b && !b.dragged) { addPart(b.dataset.k, null, b.dataset.v); if (innerWidth < 900) tab('sheet'); } });
$('list').addEventListener('pointerdown', e => {   // drag a part onto the sheet with a mouse
  const b = e.target.closest('[data-k]'); if (!b || e.pointerType !== 'mouse') return; b.dragged = false;
  const mv = m => { if (!b.dragged && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > 8) { b.dragged = true; document.body.style.cursor = 'grabbing'; } };
  const upp = u => { removeEventListener('pointermove', mv); removeEventListener('pointerup', upp); document.body.style.cursor = ''; if (b.dragged) { const r = $('sheet').getBoundingClientRect(); if (u.clientX > r.left && u.clientX < r.right && u.clientY > r.top && u.clientY < r.bottom) addPart(b.dataset.k, at(u), b.dataset.v); setTimeout(() => { b.dragged = false; }, 0); } };
  addEventListener('pointermove', mv); addEventListener('pointerup', upp);
});

/* ---------- Selected part ---------- */
function side() {
  const p = sel?.k === 'p' && part(sel.id), w = sel?.k === 'w'; $('props').hidden = !p && !w; window.simSide?.(p || null); if (!p && !w) return;
  $('ptitle').textContent = w ? 'Wire' : (COMMON[p.k]?.t || (TAGS[p.k] ? 'Tag' : p.k.split(':')[1]));
  $('pedit').hidden = !!w; $('pturn').hidden = !!w; if (w) return;
  $('prefl').hidden = !!TAGS[p.k]; if (document.activeElement !== $('pref')) $('pref').value = p.ref; if (document.activeElement !== $('pval')) $('pval').value = p.v;
}
for (const [id, f] of [['pref', 'ref'], ['pval', 'v']]) $(id).addEventListener('change', () => { const p = sel?.k === 'p' && part(sel.id); if (!p) return; const v = $(id).value.trim().slice(0, 40); if (v && v !== p[f]) { keep(); p[f] = v; done(); } });

/* ---------- Check ---------- */
function check() {
  route(); const bad = [], warn = [], by = {}, used = new Set(doc.wires.flatMap(w => [w.a.join('.'), w.b.join('.')]));
  for (const p of doc.parts) if (symOf(p).r === '#') { const n = nets[p.id + '.0']; (by[n] ??= new Set()).add(p.v.toUpperCase()); if (!used.has(p.id + '.0')) warn.push(`A ${p.v} tag is not joined to anything.`); }
  const PW = /^(GND|\+?\d|V[A-Z]+)/;
  for (const n in by) { const a = [...by[n]].filter(v => PW.test(v)); if (a.length > 1) bad.push(`Short circuit: ${a.join(' and ')} are joined together.`); }
  const size = {}; for (const k in nets) size[nets[k]] = (size[nets[k]] || 0) + 1;
  const free = (p, q) => size[nets[p.id + '.' + q.i]] < 2;
  for (const p of doc.parts) {
    const s = symOf(p); if (s.r === '#') continue; const pins = pinsOf(p).filter(q => !q.hid);
    if (pins.length > 1 && pins.every(q => nets[p.id + '.' + q.i] === nets[p.id + '.' + pins[0].i])) { bad.push(`${p.ref} (${p.v}): all pins are joined together.`); continue; }
    if (pins.every(q => free(p, q))) { warn.push(`${p.ref} (${p.v}) is not connected.`); continue; }
    if (pins.length === 2) { if (pins.some(q => free(p, q))) warn.push(`${p.ref} (${p.v}) has only one side connected.`); }
    else if (!pins.some(q => /GND|VSS/i.test(q.name) && !free(p, q)) && pins.some(q => /^A?GND|^VSS/i.test(q.name))) warn.push(`${p.ref} (${p.v}) has no ground (GND).`);
    if (/^Device:(LED|\w+ LED .*)$/.test(p.k)) {
      const near = doc.parts.some(o => rawSym(o).r === 'R' && pinsOf(o).some(q => pins.some(z => nets[o.id + '.' + q.i] === nets[p.id + '.' + z.i])));
      if (!near) warn.push(`${p.ref} (LED) has no resistor. It can burn.`);
    }
  }
  for (const w of doc.wires) if (paths[w.id]?.bad) { warn.push('One wire has no free path. Move the parts apart a little.'); break; }
  return { bad, warn };
}
function showCheck() {
  const { bad, warn } = check();
  open('Circuit check', (doc.parts.length ? '' : '<p>Your sheet is empty.</p>') + (bad.length ? `<h3>Fix these</h3><ul class="bad">${bad.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '') + (warn.length ? `<h3>Please look at</h3><ul>${warn.slice(0, 14).map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '') + (doc.parts.length && !bad.length && !warn.length ? '<p class="good">No simple mistakes found.</p>' : '') + '<p class="hint">This finds simple mistakes only. Always test on a real board before you build.</p>');
}

/* ---------- PDF, picture and project files ---------- */
const today = () => { const d = new Date(); return d.getDate() + ' ' + d.toLocaleString('en', { month: 'short' }) + ' ' + d.getFullYear(); };
function bom() {
  const m = {}; for (const p of doc.parts) { if (symOf(p).r === '#') continue; const k = p.k + '|' + p.v; (m[k] ??= { t: COMMON[p.k]?.t || p.k.split(':')[1], v: p.v, r: [] }).r.push(p.ref); }
  return Object.values(m).map(o => ({ ...o, n: o.r.length }));
}
function pdf(shot) {
  const ansi = s => String(s).replace(/[Ωω]/g, 'ohm').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[^\x20-\x7e\xa0-\xff]/g, '?').replace(/[\\()]/g, c => '\\' + c);
  const rgb = c => [1, 3, 5].map(i => (parseInt(c.slice(i, i + 2), 16) / 255).toFixed(3)).join(' '), f = v => (+v).toFixed(2);
  const m = document.createElement('canvas').getContext('2d'), wide = (s, z, b) => { m.font = `${b ? 'bold ' : ''}100px Helvetica, Arial, "Liberation Sans"`; return m.measureText(s).width * z / 100; };
  const W = 842, H = 595, pages = [];
  const text = (x, y, s, z, c = INK, b = 0, a = 's', v = 0) => { const w = wide(s, z, b) * (a === 's' ? 0 : a === 'm' ? 0.5 : 1); return `BT /F${b ? 2 : 1} ${f(z)} Tf ${rgb(c)} rg ${v ? `0 1 -1 0 ${f(x)} ${f(y - w)}` : `1 0 0 1 ${f(x - w)} ${f(y)}`} Tm (${ansi(s)}) Tj ET\n`; };
  const stamp = window.destchMarkPdf?.(), mark = stamp ? [[160, 480], [421, 480], [682, 480], [290, 325], [552, 325], [160, 170], [421, 170], [682, 170]].map(q => `q ${rgb('#e9edf3')} rg .2143 .078 -.078 .2143 ${q[0]} ${q[1]} cm /Mk Do Q\n`).join('') : '';
  const frame = (title, no) => mark + `${rgb(INK)} RG 1 w 24 24 794 547 re S ${rgb(INK)} rg 24 24 794 40 re f ${rgb('#ff6b00')} rg 24 64 794 3 re f\n` + text(38, 46, 'DESTCH', 15, '#ffffff', 1) + text(38, 33, 'destch.com', 8, '#ffffff') + text(130, 46, doc.name.slice(0, 60), 12, '#ffffff', 1) + text(130, 33, title, 8, '#ffffff') + text(804, 46, today(), 9, '#ffffff', 0, 'e') + text(804, 33, 'Page ' + no, 8, '#ffffff', 0, 'e') + text(38, 12, 'Check this circuit before you build it. DESTCH is not responsible for damage.  Symbols: KiCad libraries, CC BY-SA 4.0.', 7, NUM);
  const b = bounds(), sc = Math.min(0.12, 750 / (b.x1 - b.x0), 470 / (b.y1 - b.y0)), ox = W / 2 - (b.x0 + b.x1) / 2 * sc, oy = 319 + (b.y0 + b.y1) / 2 * sc, X = x => f(ox + x * sc), Y = y => f(oy - y * sc);
  const circ = (x, y, r) => { const k = r * 0.5523, q = (a, c) => X(a) + ' ' + Y(c); return `${q(x + r, y)} m ${q(x + r, y + k)} ${q(x + k, y + r)} ${q(x, y + r)} c ${q(x - k, y + r)} ${q(x - r, y + k)} ${q(x - r, y)} c ${q(x - r, y - k)} ${q(x - k, y - r)} ${q(x, y - r)} c ${q(x + k, y - r)} ${q(x + r, y - k)} ${q(x + r, y)} c h`; };
  let o = frame('Schematic', 1) + '1 J 1 j\n';
  const poly = a => a.map((q, i) => `${X(q[0])} ${Y(q[1])} ${i ? 'l' : 'm'}`).join(' ');
  for (const w of doc.wires) if (paths[w.id]) o += `${rgb(WIRE)} RG ${f(9 * sc)} w ${poly(paths[w.id])} S\n`;
  for (const d of dots()) o += `${rgb(WIRE)} rg ${circ(d[0], d[1], 19)} f\n`;
  for (const p of doc.parts) for (const s of shapes(p)) {
    if (s.t === 't') { const z = s.s * 1.25 * sc, n = z * 0.35; o += text(+X(s.x) + (s.v ? n : 0), +Y(s.y) - (s.v ? 0 : n), s.str, z, s.c, s.b, s.a, s.v); }
    else o += `${rgb(s.c)} RG ${s.f ? rgb(s.f) + ' rg ' : ''}${f(s.w * sc)} w ${s.t === 'c' ? circ(s.x, s.y, s.r) : poly(s.a) + (s.z ? ' h' : '')} ${s.f ? 'B' : 'S'}\n`;
  }
  pages.push(o);
  if (shot) { const k = Math.min(760 / shot.w, 478 / shot.h), w = shot.w * k, h = shot.h * k; pages.push(frame('Wiring picture', 2) + `q ${f(w)} 0 0 ${f(h)} ${f(421 - w / 2)} ${f(319 - h / 2)} cm /G0 gs /Im0 Do Q\n`); }
  const rows = bom(); for (let i = 0; i < rows.length; i += 26) {
    let t = frame('Parts list', pages.length + 1) + text(40, 545, 'Qty', 10, INK, 1) + text(80, 545, 'Part', 10, INK, 1) + text(360, 545, 'Value', 10, INK, 1) + text(560, 545, 'Name on drawing', 10, INK, 1);
    rows.slice(i, i + 26).forEach((r, j) => { const y = 526 - j * 17.5; t += text(40, y, r.n + '', 10) + text(80, y, r.t.slice(0, 48), 10) + text(360, y, r.v.slice(0, 34), 10) + text(560, y, r.r.join(', ').slice(0, 44), 10); }); pages.push(t);
  }
  const obj = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Kids[${pages.map((_, i) => 5 + i * 2 + ' 0 R').join(' ')}]/Count ${pages.length}>>`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>'];
  const im = 5 + pages.length * 2;
  pages.forEach((p, i) => obj.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>${shot || stamp ? `/XObject<<${shot ? `/Im0 ${im} 0 R` : ''}${stamp ? `/Mk ${im + (shot ? 1 : 0)} 0 R` : ''}>>/ExtGState<</G0<</BM/Multiply>>>>` : ''}>>/Contents ${6 + i * 2} 0 R>>`, `<</Length ${p.length}>>stream\n${p}\nendstream`));
  if (shot) obj.push(`<</Type/XObject/Subtype/Image/Width ${shot.w}/Height ${shot.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${shot.d.length}>>stream\n${shot.d}\nendstream`);
  if (stamp) obj.push(`<</Type/XObject/Subtype/Form/BBox[-520 -260 520 260]/Length ${stamp.length}>>stream\n${stamp}\nendstream`);
  let d = '%PDF-1.4\n'; const off = obj.map((s, i) => { const n = d.length; d += `${i + 1} 0 obj\n${s}\nendobj\n`; return n; }), x = d.length;
  d += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${off.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${obj.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
  return new Blob([Uint8Array.from(d, c => c.charCodeAt(0))], { type: 'application/pdf' });
}
const files = () => doc.wires.map(o => paths[o.id] ? `<polyline points="${paths[o.id].map(q => q.join()).join(' ')}" fill="none" stroke="${wcol(o)}" stroke-width="${real() ? 26 : 9}" stroke-linejoin="round" stroke-linecap="round"/>` : '').join('') + dotSvg();
function svgFile(plain) {
  const b = bounds(), p = 120, w = b.x1 - b.x0 + 2 * p, h = b.y1 - b.y0 + 2 * p + 90;
  return { w, h, s: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x0 - p} ${b.y0 - p} ${w} ${h}" width="${w / 5}" height="${h / 5}" font-family="Helvetica,Arial,sans-serif"><rect x="${b.x0 - p}" y="${b.y0 - p}" width="${w}" height="${h}" fill="#fff"/>${real() ? PICS.defs : ''}${real() ? '' : files()}${doc.parts.map(q => picOf(q) + shapes(q).map(svgOf).join('')).join('')}${real() ? files() : ''}${plain ? '' : window.destchMarkSvg?.(b.x0 - p, b.y0 - p, w, h) || ''}<text x="${b.x1 + p - 30}" y="${b.y1 + p + 45}" font-size="50" text-anchor="end" fill="${NUM}">Made with DESTCH Circuit Maker, destch.com</text></svg>` };
}
async function save(kind) {
  if (!doc.parts.length && kind !== 'json') return say('Your sheet is empty. Add a part first.');
  route(); paint(); const name = (doc.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'circuit'); let data;
  const cut = async (f, k) => { const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(f.s); await im.decode(); const c = document.createElement('canvas'); c.width = Math.round(f.w * k); c.height = Math.round(f.h * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c; };
  if (kind === 'pdf') { const f = inView('pic', () => svgFile(1)), c = await cut(f, Math.min(2200 / Math.max(f.w, f.h), 0.6)); const shot = { w: c.width, h: c.height, d: atob(c.toDataURL('image/jpeg', 0.9).split(',')[1]) }; data = inView('sch', () => pdf(shot)); } else if (kind === 'json') data = new Blob([JSON.stringify({ app: 'destch-circuit', ...doc })], { type: 'application/json' });
  else {
    const f = svgFile(); if (kind === 'svg') data = new Blob([f.s], { type: 'image/svg+xml' });
    else { const c = await cut(f, Math.min(3500 / Math.max(f.w, f.h), 0.6)); data = await new Promise(r => c.toBlob(r, 'image/png')); }
  }
  const filename = name + '.' + kind;
  if (window.claude?.use) { const d = await claude.use('downloads'); if (!d) return say('Download is not available in this view.'); try { await d.save({ filename, data }); } catch { say('The file was not saved.'); } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000);
}
function valid(d) {
  if (!d || !Array.isArray(d.parts) || !Array.isArray(d.wires) || typeof d.syms !== 'object') return null;
  const parts = d.parts.filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isInteger(p.id) && (TAGS[p.k] || Array.isArray(d.syms[p.k]?.p) && Array.isArray(d.syms[p.k]?.g))).map(p => ({ id: p.id, k: String(p.k), ref: String(p.ref ?? ''), v: String(p.v ?? ''), x: snap(p.x), y: snap(p.y), ...(typeof p.s === 'string' && p.s ? { s: p.s.slice(0, 120) } : {}), r: (p.r | 0) & 3, m: p.m ? 1 : 0, ...(Array.isArray(p.o) && p.o.length === 4 && p.o.every(Number.isFinite) ? { o: p.o } : {}) }));
  const n = Object.fromEntries(parts.map(p => [p.id, (TAGS[p.k] || d.syms[p.k]).p.length])), ok = e => Array.isArray(e) && Number.isInteger(e[1]) && e[1] >= 0 && e[1] < n[e[0]];
  return { name: String(d.name || 'My circuit').slice(0, 60), parts, wires: d.wires.filter(w => Number.isInteger(w?.id) && ok(w.a) && ok(w.b)).map(w => ({ id: w.id, a: [w.a[0], w.a[1]], b: [w.b[0], w.b[1]] })), syms: d.syms, ...(typeof d.models === 'string' ? { models: d.models.slice(0, 2e4) } : {}), view: d.view === 'pic' ? 'pic' : 'sch' };
}

/* ---------- From a parts list + connections to a clean drawing ---------- */
const norm = s => String(s).toUpperCase().replace(/[~\s_]/g, '');
function pinFor(p, want) {
  const ps = pinsOf(p).filter(q => !q.hid), w = norm(want), io = w.replace(/^(GPIO|IO|D|GP)(?=\d)/, '');
  const test = [q => norm(q.name) === w, q => norm(q.name).split(/[\/(),]/).includes(w), q => q.num.toUpperCase() === w, q => /^\d+$/.test(io) && ['IO', 'GPIO', 'D', 'GP'].some(a => norm(q.name) === a + io), q => /^(V|\+)/.test(w) && norm(q.name).replace('+', '') === w.replace('+', '')];
  if (p.k.startsWith('Module:')) test.splice(2, 2, test[3], test[2]);   // on a board, "23" means D23, not the 23rd pin
  for (const t of test) { const r = ps.find(t); if (r) return r; } return null;
}
const isGnd = n => /^(A|D|P)?GND|^VSS$|^0V$/i.test(n), isPwr = n => /^(\+?\d+(\.\d+)?V\d*|V(CC|DD|IN|BAT|BUS|OUT|M|MOT|SYS)\w*|\+\d+V?\d*|BAT\+?|V\+)$/i.test(n);
async function build(spec, old) {
  const lost = [], byRef = {}, d = { name: String(spec.name || 'My circuit').slice(0, 60), parts: [], wires: [], syms: {}, view: doc.view }; let id = 1;
  const keepDoc = doc;
  for (const q of (spec.parts || []).slice(0, 80)) {
    const k = String(q.part || ''); let s = null; try { s = TAGS[k] ? null : await getSym(k); } catch {}
    if (!s) { lost.push('Part not found: ' + k); continue; }
    d.syms[k] = s; const ref = String(q.ref || nextRef(s.r)).slice(0, 12), o = { id: id++, k, ref, v: String(q.value || COMMON[k]?.v || k.split(':')[1]).slice(0, 40), x: 0, y: 0, r: 0, m: 0 }; d.parts.push(o); byRef[ref.toUpperCase()] = o;
  }
  doc = d;
  try {
    const sig = [], pow = [];
    for (const [name, list] of Object.entries(spec.nets || {})) {
      const ends = [], seen = new Set();
      for (const e of Array.isArray(list) ? list : []) { const i = String(e).indexOf('.'), p = byRef[String(e).slice(0, i).toUpperCase()], q = p && pinFor(p, String(e).slice(i + 1)); if (!q) { lost.push('Connection not found: ' + e); continue; } const key = p.id + '.' + q.i; if (!seen.has(key)) { seen.add(key); ends.push([p.id, q.i]); } }
      if (isGnd(name) || isPwr(name)) pow.push([isGnd(name) ? 'GND' : name.toUpperCase(), ends]); else if (ends.length > 1) sig.push([name, ends]);
    }
    layout(d, sig);
    if (old) for (const p of d.parts) { const o = old.parts.find(x => x.ref === p.ref && x.k === p.k); if (o) p.old = o; }
    if (old && d.parts.every(p => p.old)) d.parts.forEach(p => { Object.assign(p, { x: p.old.x, y: p.old.y, r: p.old.r, m: p.old.m }); });
    d.parts.forEach(p => { delete p.old; });
    for (const [name, ends] of sig) {
      const far = ends.length > 6; // big shared lines become name tags, so that the drawing stays readable
      if (far) { ends.forEach(e => tagAt(d, e, 'Tag:NAME', name)); continue; }
      const left = ends.slice(1), inn = [ends[0]];
      while (left.length) { let best = [1e9]; for (const a of inn) for (const b of left) { const A = pinAt(a), B = pinAt(b), l = Math.abs(A.x - B.x) + Math.abs(A.y - B.y); if (l < best[0]) best = [l, a, b]; } d.wires.push({ id: 5000 + d.wires.length, a: best[1], b: best[2] }); inn.push(best[2]); left.splice(left.indexOf(best[2]), 1); }
    }
    for (const [name, ends] of pow) ends.forEach(e => tagAt(d, e, name === 'GND' ? 'Tag:GND' : 'Tag:PWR', name));
    // Give every item its own number
    route();
    for (const w of d.wires.filter(w => paths[w.id]?.bad)) { d.wires.splice(d.wires.indexOf(w), 1); const nm = sig.find(s => s[1].some(e => e + '' === w.a + ''))?.[0] || 'N' + w.id; for (const e of [w.a, w.b]) if (!d.parts.some(p => p.k === 'Tag:NAME' && p.v === nm.toUpperCase() && d.wires.some(o => o.a[0] === p.id && o.b + '' === e + ''))) tagAt(d, e, 'Tag:NAME', nm); }
  } finally { doc = keepDoc; }
  return { d, lost };
}
/* Change between pictures and schematic */
function setView(v) {
  if ((doc.view === 'sch') === (v === 'sch')) return; stopWire();
  const had = doc.parts.some(p => p.o), now = doc.parts.map(p => [p.x, p.y, p.r, p.m]);
  doc.view = v;
  if (!had) {
    findNets(); const g = {}, body = doc.parts.filter(p => rawSym(p).r !== '#'), tags = doc.parts.filter(p => rawSym(p).r === '#'), tn = new Set(tags.map(p => nets[p.id + '.0']));
    for (const w of doc.wires) for (const e of [w.a, w.b]) { const n = nets[e.join('.')]; if (rawSym(part(e[0])).r !== '#' && !tn.has(n)) { g[n] ??= []; if (!g[n].some(x => x + '' === e + '')) g[n].push(e); } }
    layout({ parts: body }, Object.entries(g).filter(x => x[1].length > 1));
    for (const t of tags) {
      const w = doc.wires.find(w => w.a[0] === t.id || w.b[0] === t.id), e = w && (w.a[0] === t.id ? w.b : w.a), q = e && rawSym(part(e[0])).r !== '#' && pinAt(e); if (!q) continue; const gnd = t.k === 'Tag:GND';
      t.m = 0; t.r = gnd ? (q.dx > 0 ? 3 : q.dx < 0 ? 1 : q.dy < 0 ? 2 : 0) : (q.dx > 0 ? 1 : q.dx < 0 ? 3 : q.dy > 0 ? 2 : 0); t.x = q.x + q.dx * 100; t.y = q.y + q.dy * 100;
    }
  } else {
    const ok = doc.parts.filter(p => p.o); ok.forEach(p => { [p.x, p.y, p.r, p.m] = p.o; });
    for (const p of doc.parts) if (!p.o) { if (real()) p.m = 0; freePlace(p, ok); ok.push(p); }
  }
  doc.parts.forEach((p, i) => { p.o = now[i]; }); route();
}
/* Do something with the other view, without changing the user's sheet */
function inView(v, f) { const was = doc; doc = JSON.parse(pack()); try { setView(v); route(); paint(); return f(); } finally { doc = was; route(); paint(); } }
function tagAt(d, e, k, v) {
  const q = pinAt(e), id = 1 + Math.max(...d.parts.map(p => p.id), ...d.wires.map(w => w.id), 0);
  // The tag points away from the part
  const r = tagRot(k, q);
  d.parts.push({ id, k, ref: '', v: v.toUpperCase(), x: q.x + q.dx * 100, y: q.y + q.dy * 100, r, m: 0 }); d.wires.push({ id: id + 1, a: [id, 0], b: e });
}
function layout(d, sig) {
  if (!d.parts.length) return;
  const vis = p => pinsOf(p).filter(q => !q.hid).length, links = {}; d.parts.forEach(p => { links[p.id] = []; });
  for (const [, ends] of sig) for (const a of ends) for (const b of ends) if (a[0] !== b[0]) links[a[0]].push([a[1], b[0], b[1]]);
  const main = [...d.parts].sort((a, b) => links[b.id].length * 3 + vis(b) - links[a.id].length * 3 - vis(a))[0];
  const put = { [main.id]: { side: 0, col: 0 } }, order = [], queue = [main], bal = { '-1': 0, '1': 0 };
  main.x = main.y = 0;
  while (queue.length) {
    const p = queue.shift();
    for (const [pi, oid, oi] of links[p.id]) {
      if (put[oid]) continue; const o = part(oid), q = pinsOf(p)[pi]; let s = put[p.id].side;
      if (!s) s = q.dx || (real() && Math.sign(q.x - p.x)) || (bal['-1'] > bal['1'] ? 1 : -1);
      put[oid] = { side: s, col: put[p.id].col + 1, from: [p.id, pi], pin: oi }; bal[s] += vis(o) + 2; order.push(o); queue.push(o);
    }
  }
  for (const p of d.parts) if (!put[p.id]) { const s = bal['-1'] > bal['1'] ? 1 : -1; put[p.id] = { side: s, col: 1 }; bal[s] += vis(p) + 2; order.push(p); }
  // Turn parts so that their connected pins look at the middle
  for (const p of order) {
    const s = put[p.id].side, ps = pinsOf(p).filter(q => !q.hid); let best = [-1e9];
    const two = ps.length === 2 && ps.every(q => q.dy), pin = put[p.id].pin;
    for (const r of real() ? (ps.length === 2 && ps.every(q => q.dx) && ps[0].dx !== ps[1].dx ? [0, 2] : [0]) : two ? [1, 3] : [0]) for (const m of real() ? [0] : [0, 1]) {
      p.r = r; p.m = m; let g = -m * 0.1; for (const l of links[p.id]) { const q = pinsOf(p)[l[0]]; g += q.dx === -s ? (l[0] === pin ? 3 : 1) : 0; } if (g > best[0]) best = [g, r, m];
    }
    p.r = best[1]; p.m = best[2];
  }
  // Columns
  const mb = box(main), edge = { '-1': mb.x0, '1': mb.x1 };
  for (let c = 1; c < 12; c++) for (const s of [-1, 1]) {
    const col = order.filter(p => put[p.id].side === s && put[p.id].col === c); if (!col.length) continue;
    for (const p of col) { const f = put[p.id].from, q = pinsOf(p)[put[p.id].pin ?? 0]; p.want = f ? pinAt(f).y - (q.y - p.y) : 0; }
    col.sort((a, b) => a.want - b.want); const gap = p => { const b = box(p), o = { t: p.y - b.y0 + (vis(p) > 2 || b.x1 - b.x0 > 330 ? 200 : 130), b: b.y1 - p.y + 110 }; const e = real() ? 450 : 150; if (pinsOf(p).some(q => !q.hid && q.dy > 0)) o.b += e; if (pinsOf(p).some(q => !q.hid && q.dy < 0)) o.t += real() ? 450 : 100; if (real()) o.t += 80; return o; };
    let y = -1e9; for (const p of col) { const g = gap(p); p.y = snap(Math.max(p.want, y + g.t)); y = p.y + g.b; }
    const wide = Math.max(...col.map(p => { const b = box(p); return b.x1 - b.x0; })), over = col.reduce((t, p) => t + p.y - p.want, 0) / col.length; col.forEach(p => { p.y -= snap(over); });
    const room = 550 + Math.min(12, col.length) * 50, near = edge[s] + s * room;
    for (const p of col) {
      p.x = 0; const b = box(p), f = put[p.id].from, home = snap(near - (s > 0 ? b.x0 : b.x1)); delete p.want; p.x = home;
      if (f && c > 1) {   // stay close to the part it belongs to, if that place is free
        const e = box(part(f[0])), x = snap((s > 0 ? e.x1 + 450 - b.x0 : e.x0 - 450 - b.x1)); p.x = x; const n = box(p);
        if (d.parts.some(o => { if (o === p || !(o === main || put[o.id].col < c || (put[o.id].col === c && put[o.id].side === s && o.set))) return false; const k = box(o); return n.x0 - 400 < k.x1 && n.x1 + 400 > k.x0 && n.y0 - 200 < k.y1 && n.y1 + 200 > k.y0; })) p.x = home;
      }
      Object.defineProperty(p, 'set', { value: 1, configurable: true, enumerable: false });
    }
    edge[s] = near + s * wide;
  }
}

/* ---------- Ready circuits ---------- */
const READY = [
  { t: 'Temperature on a display', name: 'Temperature on a display', parts: [{ ref: 'U1', part: 'Module:ESP32_DevKit' }, { ref: 'U2', part: 'Module:DHT22' }, { ref: 'U3', part: 'Module:OLED_0.96_I2C' }, { ref: 'R1', part: 'Device:R', value: '10k' }, { ref: 'R2', part: 'Device:R', value: '330' }, { ref: 'D1', part: 'Device:LED', value: 'Red' }], nets: { GND: ['U1.GND', 'U2.GND', 'U3.GND', 'D1.K'], '+3V3': ['U1.3V3', 'U2.VCC', 'U3.VCC', 'R1.2'], DATA: ['U1.D4', 'U2.DATA', 'R1.1'], SDA: ['U1.D21', 'U3.SDA'], SCL: ['U1.D22', 'U3.SCL'], LED: ['U1.D18', 'R2.1'], LED_A: ['R2.2', 'D1.A'] } },
  { t: 'Distance alarm', name: 'Distance alarm', parts: [{ ref: 'A1', part: 'MCU_Module:Arduino_UNO_R3', value: 'Arduino Uno' }, { ref: 'U1', part: 'Module:HC-SR04' }, { ref: 'BZ1', part: 'Device:Buzzer', value: 'Active buzzer' }, { ref: 'R1', part: 'Device:R', value: '330' }, { ref: 'D1', part: 'Device:LED', value: 'Red' }], nets: { GND: ['A1.GND', 'U1.GND', 'BZ1.-', 'D1.K'], '+5V': ['A1.+5V', 'U1.VCC'], TRIG: ['A1.D9', 'U1.TRIG'], ECHO: ['A1.D10', 'U1.ECHO'], BUZZ: ['A1.D8', 'BZ1.+'], LED: ['A1.D7', 'R1.1'], LED_A: ['R1.2', 'D1.A'] } },
  { t: 'Plant watering', name: 'Plant watering', parts: [{ ref: 'U1', part: 'Module:ESP32_DevKit' }, { ref: 'U2', part: 'Module:Soil_Moisture' }, { ref: 'K1', part: 'Module:Relay_Module_1CH', value: '5V relay' }, { ref: 'M1', part: 'Motor:Motor_DC', value: '12V pump' }, { ref: 'D1', part: 'Diode:1N4007' }], nets: { GND: ['U1.GND', 'U2.GND', 'K1.GND', 'M1.-', 'D1.A'], '+3V3': ['U1.3V3', 'U2.VCC'], '+5V': ['U1.VIN', 'K1.VCC'], '+12V': ['K1.COM'], SOIL: ['U2.AOUT', 'U1.D34'], PUMP: ['U1.D23', 'K1.IN'], MOTOR: ['K1.NO', 'M1.+', 'D1.K'] } },
  {"t":"LED and switch","name":"LED and switch","sim":1,"parts":[{"ref":"BT1","part":"Device:Battery","value":"9V"},{"ref":"SW1","part":"Switch:SW_SPST","value":"Switch"},{"ref":"R1","part":"Device:R","value":"470"},{"ref":"D1","part":"Device:LED","value":"Red"}],"nets":{"N1":["BT1.+","SW1.1"],"N2":["SW1.2","R1.1"],"N3":["R1.2","D1.A"],"GND":["BT1.-","D1.K"]}},
  {"t":"555 blinking LED","name":"555 blinking LED","sim":1,"parts":[{"ref":"BT1","part":"Device:Battery","value":"9V"},{"ref":"U1","part":"Timer:NE555P","value":"NE555"},{"ref":"R1","part":"Device:R","value":"10k"},{"ref":"R2","part":"Device:R","value":"68k"},{"ref":"C1","part":"Device:C_Polarized","value":"10uF"},{"ref":"C2","part":"Device:C","value":"10nF"},{"ref":"R3","part":"Device:R","value":"470"},{"ref":"D1","part":"Device:LED","value":"Red"}],"nets":{"VCC":["BT1.+","U1.8","U1.4","R1.1"],"N1":["R1.2","R2.1","U1.7"],"N2":["R2.2","U1.6","U1.2","C1.1"],"N3":["U1.5","C2.1"],"N4":["U1.3","R3.1"],"N5":["R3.2","D1.A"],"GND":["BT1.-","U1.1","C1.2","C2.2","D1.K"]}},
  {"t":"Low-pass filter","name":"Low-pass filter","sim":1,"parts":[{"ref":"V1","part":"Module:Signal_Source","value":"sine 1V 1kHz"},{"ref":"R1","part":"Device:R","value":"1k"},{"ref":"C1","part":"Device:C","value":"100nF"}],"nets":{"IN":["V1.+","R1.1"],"OUT":["R1.2","C1.1"],"GND":["V1.-","C1.2"]}},
  {"t":"Transistor amplifier","name":"Transistor amplifier","sim":1,"parts":[{"ref":"BT1","part":"Device:Battery","value":"12V"},{"ref":"V1","part":"Module:Signal_Source","value":"sine 0.02V 1kHz"},{"ref":"C1","part":"Device:C_Polarized","value":"10uF"},{"ref":"R1","part":"Device:R","value":"47k"},{"ref":"R2","part":"Device:R","value":"10k"},{"ref":"Q1","part":"Transistor_BJT:BC547","value":"BC547"},{"ref":"R3","part":"Device:R","value":"2.2k"},{"ref":"R4","part":"Device:R","value":"470"}],"nets":{"VCC":["BT1.+","R1.1","R3.1"],"IN":["V1.+","C1.2"],"B":["C1.1","R1.2","R2.1","Q1.B"],"OUT":["R3.2","Q1.C"],"E":["Q1.E","R4.1"],"GND":["BT1.-","V1.-","R2.2","R4.2"]}},
  {"t":"Op-amp amplifier x11","name":"Op-amp amplifier x11","sim":1,"parts":[{"ref":"BT1","part":"Device:Battery","value":"9V"},{"ref":"V1","part":"Module:Signal_Source","value":"sine 0.1V 1kHz +0.2V"},{"ref":"U1","part":"Amplifier_Operational:LM358","value":"LM358"},{"ref":"R1","part":"Device:R","value":"1k"},{"ref":"R2","part":"Device:R","value":"10k"}],"nets":{"VCC":["BT1.+","U1.8"],"IN":["V1.+","U1.3"],"FB":["U1.2","R1.1","R2.1"],"OUT":["U1.1","R2.2"],"GND":["BT1.-","V1.-","U1.4","R1.2"]}},
  {"t":"AC to DC power supply","name":"AC to DC power supply","sim":1,"parts":[{"ref":"V1","part":"Module:Signal_Source","value":"sine 12V 50Hz"},{"ref":"D1","part":"Diode:1N4007","value":"1N4007"},{"ref":"C1","part":"Device:C_Polarized","value":"1000uF"},{"ref":"U1","part":"Regulator_Linear:LM7805_TO220","value":"LM7805"},{"ref":"R1","part":"Device:R","value":"100 2W"}],"nets":{"AC":["V1.+","D1.A"],"DC":["D1.K","C1.1","U1.VI"],"OUT":["U1.VO","R1.1"],"GND":["V1.-","C1.2","U1.GND","R1.2"]}},
  {"t":"Motor with MOSFET","name":"Motor with MOSFET","sim":1,"parts":[{"ref":"BT1","part":"Device:Battery","value":"12V"},{"ref":"V1","part":"Module:Signal_Source","value":"square 5V 1kHz"},{"ref":"R1","part":"Device:R","value":"100"},{"ref":"Q1","part":"Transistor_FET:IRLZ44N","value":"IRLZ44N"},{"ref":"M1","part":"Motor:Motor_DC","value":"12V motor"},{"ref":"D1","part":"Diode:1N5819","value":"1N5819"}],"nets":{"VCC":["BT1.+","M1.+","D1.K"],"IN":["V1.+","R1.1"],"G":["R1.2","Q1.G"],"D":["Q1.D","M1.-","D1.A"],"GND":["BT1.-","V1.-","Q1.S"]}}
];
async function load(spec, old) { const { d, lost } = await build(spec, old); if (!d.parts.length) return { lost, empty: 1 }; if (doc.parts.length) keep(); doc = d; sel = null; done(); fit(); return { lost }; }

/* ---------- AI ---------- */
const AI_RULES = () => `You are the circuit helper inside a simple schematic tool for beginners and makers. Design a correct, safe, low-voltage circuit for the user's idea.

Answer in exactly this form:
1. A \`\`\`json block: {"name":"short project name","parts":[{"ref":"U1","part":"<part key>","value":"text"}],"nets":{"GND":["U1.GND","R1.2"],"+3V3":["U1.3V3"],"SDA":["U1.D21","U2.SDA"]},"note":"2 to 4 short sentences in very easy English: what it does, and what to be careful about"}
2. If there is a board that runs code, a \`\`\`cpp block with a short, complete Arduino sketch that uses the same pins.
Nothing else.

Rules:
- "part" must be a key from the common list below, or a key you got from the search_parts tool. Never invent a key. Use search_parts only when the common list has no fitting part.
- Every connection is "REF.PIN". PIN must be a pin name or pin number of that part, exactly as listed.
- Power nets are named GND, +3V3, +5V, +12V, VIN or VBAT. Every part must get power and ground. Never join two different power nets.
- Add the needed small parts: LED resistor, pull-up for a plain DHT22 or DS18B20, driver transistor or module for motors and relays, and a flyback diode for bare coils and motors.
- Mind voltage levels: ESP32, ESP8266 and Pico pins are 3.3V. The HC-SR04 echo needs a voltage divider there. Do not use ESP32 pins D34, D35, VP, VN as outputs.
- Never draw mains (110/230V) wiring. If the user asks for it, stop at the relay module's contacts and say in the note that an electrician must do the mains side.
- Keep it as small as possible, at most 25 parts.
- If the message is not about electronics, answer only with {"note":"..."} in the json block.

Common parts (key | name | pins):
${Object.keys(COMMON).map(k => `${k} | ${COMMON[k].t} | ${COMMON[k].s.p.filter(p => !p[6]).map(p => p[0] === '~' ? p[1] : p[0].replace(/~/g, '')).join(' ')}`).join('\n')}`;
const TOOL = { name: 'search_parts', description: 'Search the big parts library (about 30,000 parts) by name or by what the part does. Returns keys, descriptions and pins.', inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'One to three words, such as "LM317" or "current sensor"' } }, required: ['query'] },
  async execute({ query }) { await index(); const out = []; for (const r of search(String(query), 5)) { const s = await getSym(r[1]); out.push({ key: r[1], about: r[3], pins: s.p.filter(p => !p[6]).slice(0, 80).map(p => (p[0] === '~' ? '' : p[0].replace(/~/g, '') + ' ') + '#' + p[1]).join(', ') }); } return out.length ? out : 'Nothing found. Try another word.'; } };
function current() {
  findNets(); const g = {}, names = {};
  for (const p of doc.parts) if (symOf(p).r === '#') names[nets[p.id + '.0']] = p.v; else for (const q of pinsOf(p)) if (!q.hid) (g[nets[p.id + '.' + q.i]] ??= []).push(p.ref + '.' + (q.name === '~' ? q.num : q.name.replace(/~/g, '')));
  const n = {}; let i = 1; for (const k in g) if (g[k].length > 1 || names[k]) n[names[k] || 'N' + i++] = g[k];
  return JSON.stringify({ name: doc.name, parts: doc.parts.filter(p => symOf(p).r !== '#').map(p => ({ ref: p.ref, part: p.k, value: p.v })), nets: n });
}
let busy = null;
async function ask() {
  if (busy) { busy.abort(); return; }
  const idea = $('idea').value.trim().slice(0, 1200); if (!idea) return $('idea').focus();
  const change = $('change').checked && doc.parts.length > 0; busy = new AbortController(); $('bAsk').textContent = 'Stop'; note('AI is thinking…', 1);
  try {
    const msg = AI_RULES() + (change ? `\n\nThe user already has this circuit. Give the full new circuit, and keep the same refs for parts that stay:\n${current()}` : '') + `\n\nThe user's idea:\n${idea}`; let text;
    const sample = window.claude?.use ? await claude.use('sample') : null;
    if (sample) text = (await sample(msg, { tools: [TOOL], signal: busy.signal, cache: false, onText: ({ text }) => { if (/```json/.test(text)) note('AI is drawing your circuit…', 1); } })).text;
    else if (AI_URL) { const r = await fetch(AI_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idea, circuit: change ? current() : null }), signal: busy.signal }); if (!r.ok) throw Error('server'); text = (await r.json()).text; }
    else return note('AI is not switched on here yet. You can use a ready circuit or draw by hand.');
    const j = text.match(/```json\s*([\s\S]*?)```/) || text.match(/(\{[\s\S]*\})/), spec = JSON.parse(j[1]);
    if (!spec.parts?.length) return note(spec.note || 'Please describe an electronics project.');
    const r = await load(spec, change ? doc : null); if (r.empty) return note('AI could not find the right parts. Please write your idea in another way.');
    code = (text.match(/```(?:cpp|c\+\+|arduino|ino|c)\s*([\s\S]*?)```/) || [])[1] || '';
    note(spec.note || 'Your circuit is ready.', 0, r.lost); if (innerWidth < 900) { tab('sheet'); fit(); say('Your circuit is ready.'); }
  } catch (e) {
    note(e?.name === 'AbortError' || busy?.signal.aborted ? 'Stopped.' : e?.code === 'not_granted' ? 'You did not allow the AI. You can press the button again.' : e?.code === 'rate_limited' ? 'Too many questions now. Please wait a few minutes.' : 'The AI answer did not work this time. Please try again.');
  } finally { busy = null; $('bAsk').textContent = 'Make my circuit'; }
}
function note(t, wait, lost) {
  const n = $('note'); n.hidden = false; n.textContent = t; n.classList.toggle('wait', !!wait); $('bCode').hidden = !code || !!wait;
  if (lost?.length) { const p = document.createElement('p'); p.className = 'lost'; p.textContent = 'Please check by hand: ' + lost.slice(0, 5).join('; '); n.append(p); }
}

/* ---------- Small windows, messages, buttons ---------- */
function open(t, html) { $('dt').textContent = t; $('db').innerHTML = html; $('dlg').showModal(); }
function say(t) { const m = $('msg'); m.textContent = t; m.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => m.classList.remove('on'), 2600); }
function tab(t) { document.body.dataset.tab = t; document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === t)); look(); }
const on = (id, f) => $(id).addEventListener('click', f);
on('bUndo', () => step(undo, redo)); on('bRedo', () => step(redo, undo)); on('bFit', fit); for (const [b, v] of [['vPic', 'pic'], ['vSch', 'sch']]) on(b, () => { if (real() === (v === 'pic')) return; keep(); sel = null; setView(v); done(); $('q').value = ''; home(); fit(); }); on('bIn', () => zoom(1.25)); on('bOut', () => zoom(0.8));
on('bCheck', showCheck); on('bTurn', () => turn()); on('bFlip', () => turn(1)); on('bCopy', copy); on('bDel', remove); on('bAsk', ask);
on('bNew', () => { if (doc.parts.length) keep(); doc = { name: 'My circuit', parts: [], wires: [], syms: {}, view: doc.view }; sel = null; code = ''; $('note').hidden = true; $('bCode').hidden = true; done(); say('New sheet. Press Undo to go back.'); });
on('bSave', () => open('Download', `<div class="files"><button data-f="pdf"><b>PDF</b><span>Schematic, wiring picture and parts list</span></button><button data-f="png"><b>PNG picture</b><span>For chat, slides or a report</span></button><button data-f="svg"><b>SVG drawing</b><span>Sharp at any size</span></button><button data-f="json"><b>Project file</b><span>Open it here again later</span></button></div><p class="hint">All free. Your design stays on your device.${AI_URL || window.claude?.use ? ' If you use the AI, your idea is sent to the AI.' : ''}</p>`));
on('bOpen', () => $('file').click());
$('file').addEventListener('change', async () => { const f = $('file').files[0]; $('file').value = ''; if (!f) return; let d = null; try { d = valid(JSON.parse(await f.text())); } catch {} if (!d) return say('This is not a circuit project file.'); try { if (doc.parts.length) keep(); doc = d; sel = null; done(); home(); fit(); } catch { step(undo, []); say('This file is damaged.'); } });
on('bCode', () => { open('Code for your board', '<pre id="codeBox"></pre><button class="main" id="bCopyCode">Copy code</button><p class="hint">Written by AI. Read it and test it before you use it.</p>'); $('codeBox').textContent = code; on('bCopyCode', () => navigator.clipboard.writeText(code).then(() => { $('bCopyCode').textContent = 'Copied'; }, () => { $('bCopyCode').textContent = 'Select the text and copy it'; })); });
$('db').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { $('dlg').close(); save(b.dataset.f); } }); on('dx', () => $('dlg').close());
$('dlg').addEventListener('click', e => { if (e.target === $('dlg')) $('dlg').close(); });
$('pname').addEventListener('change', () => { keep(); doc.name = $('pname').value.trim().slice(0, 60) || 'My circuit'; done(); });
$('ready').innerHTML = [0, 1].map(k => (k ? '<h3>To try in the simulator</h3>' : '') + READY.map((r, i) => !!r.sim == k ? `<button data-i="${i}">${r.t}</button>` : '').join('')).join('');
$('ready').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { code = ''; $('note').hidden = true; $('bCode').hidden = true; load(READY[b.dataset.i]); if (innerWidth < 900) { tab('sheet'); fit(); } } });
document.querySelector('.tabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) tab(b.dataset.t); });
$('idea').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) ask(); });
new ResizeObserver(() => { const r = $('sheet').getBoundingClientRect(); if (r.width && !look.ok) { look.ok = 1; fit(); } else look(); }).observe($('sheet'));

const small = matchMedia('(max-width:899px)'), dock = () => small.matches ? $('mid').append($('props')) : $('right').prepend($('props'));
small.addEventListener('change', dock); dock();
if (!AI_URL && !window.claude?.use) {   // no AI here: hide its box
  $('idea').closest('section').hidden = true; document.querySelector('.tabs [data-t=ai]').textContent = 'Ready circuits'; $('right').setAttribute('aria-label', 'Ready circuits');
  $('empty').querySelector('span').textContent = 'Pick a part, or open a ready circuit.';
  $('ready').insertAdjacentHTML('afterend', '<p class="hint">Check the circuit before you build it. Pin order can be different on your board, so follow the pin names.</p>');
}
async function start(hot) {
  $('sheet').insertAdjacentHTML('afterbegin', PICS.defs); tab('sheet');
  try { const r = await fetch('common.json'); if (!r.ok) throw 0; COMMON = await r.json(); } catch { $('list').innerHTML = '<p class="hint">The parts could not load. Please open the page again.</p>'; return; }
  home(); let d = null; try { d = valid(hot?.doc || JSON.parse(localStorage.getItem('destchCircuit'))); } catch {}
  if (hot?.idea) $('idea').value = hot.idea;
  if (d?.parts.length) { try { doc = d; if (!real() && !d.parts.some(p => p.o)) setView('pic'); route(); draw(); home(); fit(); } catch { doc = { name: 'My circuit', parts: [], wires: [], syms: {}, view: 'pic' }; route(); draw(); fit(); } } else { route(); draw(); fit(); }
  window.claude?.hot?.snapshot?.(() => ({ doc, idea: $('idea').value }));
  setTimeout(() => index().catch(() => {}), 1500);
}
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data);
window.sendInfo = () => {
  if (!doc.parts.length) { say('Your sheet is empty. Add a part first.'); return null; }
  const b = bom();
  return { tool: 'Circuit', title: doc.name, needs: ['Build it', 'Make a PCB', 'Check my circuit', 'Other'], lines: ['Project: ' + doc.name, 'Parts: ' + b.reduce((n, r) => n + r.n, 0), ...b.map(r => `${r.n} x ${r.t}${r.v && r.v !== r.t ? ' (' + r.v + ')' : ''}`)], hint: 'Circuit file: please see the attached PDF.', how: 'Your circuit PDF downloads now. Please add it to the email, then press Send.', file: () => save('pdf') };
};
window.circuitApp = { $, esc, rawSym, pinsOf, box, real, keep, done, fit, open, say, tab, get doc() { return doc; }, get nets() { return nets; }, get paths() { return paths; }, get view() { return view; }, get sel() { return sel; }, about: k => INDEX?.find(r => r[1] + ':' + r[0] === k)?.[3] || COMMON[k]?.t || '', words: k => INDEX?.find(r => r[1] + ':' + r[0] === k)?.[4] || '' };
window.circuitTest = { INDEXN: () => INDEX.length, setView, picSym, build, load, READY, check, pdf, svgFile, search, getSym, get doc() { return doc; }, get paths() { return paths; }, addPart, connect, index, route, COMMON: () => COMMON };
}
