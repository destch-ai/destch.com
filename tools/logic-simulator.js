/* DESTCH Logic Simulator: drawing, switches, K-map, tests. Everything stays in the browser. */
{
const L = LogicCore, $ = i => document.getElementById(i), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), G = 10;
const CV = ['#5f7088', '#ff6b00', '#b6bfca'];      // 0, 1, not known
const empty = () => ({ name: 'My logic', main: { parts: [], wires: [] }, blocks: {} });
let pro = empty(), cur = '', sel = null, undo = [], redo = [], view = { x: -100, y: -60, z: 1 }, sim = null, paths = {}, from = null, drag = null, running = true, tick = 0, page = 'circuit';
const sheet = () => cur ? pro.blocks[cur] : pro.main, part = id => sheet().parts.find(p => p.id === id);
const snap = v => Math.round(v / G) * G;

/* ---------- Size and pins ---------- */
const NICE = { AND: 'AND', OR: 'OR', NOT: 'NOT', NAND: 'NAND', NOR: 'NOR', XOR: 'XOR', XNOR: 'XNOR', BUF: 'Buffer', IN: 'Switch', BTN: 'Push button', CLK: 'Clock', HI: 'Always 1', LO: 'Always 0', OUT: 'Light', HEX: 'Number display', SEG7: '7-segment', SR: 'SR latch', DFF: 'D flip-flop', JK: 'JK flip-flop', TFF: 'T flip-flop', MUX: '2-way selector', CNT: '4-bit counter', REG: '4-bit register' };
const isGate = t => L.P[t]?.g || L.P[t]?.one;
function shape(p) {
  const ps = L.pins(p, pro), I = ps.filter(s => !s.o), O = ps.filter(s => s.o); let w, h;
  if (isGate(p.t)) { w = 60; h = Math.max(40, I.length * 20); } else if (['IN', 'BTN', 'CLK'].includes(p.t)) { w = 60; h = 40; } else if (p.t === 'OUT' || p.t === 'HI' || p.t === 'LO') { w = 40; h = 40; } else if (p.t === 'HEX') { w = 70; h = 100; } else if (p.t === 'SEG7') { w = 90; h = 160; }
  else { const a = Math.max(0, ...I.map(s => s.n.length)), b = Math.max(0, ...O.map(s => s.n.length)); w = Math.max(80, snap((a + b) * 8 + 34), p.t === 'BLOCK' ? snap(p.b.length * 9 + 30) : 0); w += w % 20; h = (Math.max(I.length, O.length, 1) + 1) * 20; }
  const put = (a, o) => a.map((s, j) => ({ ...s, x: o ? w + 20 : -20, y: isGate(p.t) || a.length === 1 && h === 40 ? (a.length === 1 ? h / 2 : 10 + j * 20) : 20 * (j + 1) }));
  return { w, h, pins: [...put(I, 0), ...put(O, 1)] };
}
const pinAt = e => { const p = part(e[0]); if (!p) return null; const s = shape(p).pins.find(s => s.k === e[1]); return s && { x: p.x + s.x, y: p.y + s.y, d: s.o ? 1 : -1, o: s.o, n: s.n }; };
const INK = '#0b1f3a';
function gateBody(t, w, h) {
  const f = `fill="#fff" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"`, inv = ['NAND', 'NOR', 'XNOR', 'NOT'].includes(t), e = inv ? w - 9 : w; let s = '';
  if (t === 'AND' || t === 'NAND') s = `<path d="M0 0H${e - 30}C${e + 10} 0 ${e + 10} ${h} ${e - 30} ${h}H0Z" ${f}/>`;
  else if (t === 'NOT' || t === 'BUF') s = `<path d="M6 ${h / 2 - 19}L${e} ${h / 2}L6 ${h / 2 + 19}Z" ${f}/>`;
  else { s = `<path d="M0 0H10C${e * .6} 0 ${e * .85} ${h * .25} ${e} ${h / 2}C${e * .85} ${h * .75} ${e * .6} ${h} 10 ${h}H0Q18 ${h / 2} 0 0Z" ${f}/>`; if (t[0] === 'X') s += `<path d="M-8 0Q10 ${h / 2} -8 ${h}" fill="none" stroke="${INK}" stroke-width="2.6"/>`; }
  return s + (inv ? `<circle cx="${w - 4.5}" cy="${h / 2}" r="4.5" ${f}/>` : '');
}
const T = (x, y, s, t, a = 'middle', c = INK, b = 0) => `<text x="${x}" y="${y}" font-size="${s}" text-anchor="${a}" dominant-baseline="central" fill="${c}"${b ? ' font-weight="700"' : ''}>${esc(t)}</text>`;
const SEG = { a: 'M30 30H62', b: 'M66 34V70', c: 'M66 80V116', d: 'M30 120H62', e: 'M26 80V116', f: 'M26 34V70', g: 'M30 75H62' }, DIG = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg', 'abcefg', 'cdefg', 'adef', 'bcdeg', 'adefg', 'aefg'];
const read = (p, k) => sim && p.id ? sim.read(p.id, k) : 2;
function body(p) {      // the moving part of the picture is drawn again when signals change
  const { w, h } = shape(p), v = p.v ? 1 : 0, box = (c = '#fff', r = 6) => `<rect width="${w}" height="${h}" rx="${r}" fill="${c}" stroke="${INK}" stroke-width="2.2"/>`;
  if (isGate(p.t)) return gateBody(p.t, w, h);
  if (p.t === 'IN') return box(v ? '#fff1e6' : '#fff', 10) + `<rect x="8" y="10" width="44" height="20" rx="10" fill="${v ? '#ff6b00' : '#aab5c3'}"/><circle cx="${v ? 42 : 18}" cy="20" r="7.5" fill="#fff"/>`;
  if (p.t === 'BTN') return box('#fff', 10) + `<circle cx="30" cy="20" r="14" fill="${v ? '#ff6b00' : '#0b1f3a'}"/><circle cx="30" cy="20" r="9" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.5"/>`;
  if (p.t === 'CLK') return box(v ? '#fff1e6' : '#fff', 10) + `<path d="M12 28V13H24V28H36V13H48V28" fill="none" stroke="${v ? '#ff6b00' : INK}" stroke-width="2.6" stroke-linejoin="round"/>`;
  if (p.t === 'HI' || p.t === 'LO') return box(p.t === 'HI' ? '#fff1e6' : '#fff') + T(20, 21, 20, p.t === 'HI' ? '1' : '0', 'middle', INK, 1);
  if (p.t === 'OUT') { const s = read(p, 'i0'); return `<circle cx="20" cy="20" r="18" fill="${s === 1 ? '#ffb31a' : s ? '#eef1f5' : '#fff'}" stroke="${s === 1 ? '#c96a00' : INK}" stroke-width="2.4"/>` + (s === 1 ? [0, 60, 120, 180, 240, 300].map(a => `<path d="M20 -4V-10" stroke="#ffb31a" stroke-width="3.5" stroke-linecap="round" transform="rotate(${a} 20 20)"/>`).join('') : '') + T(20, 21, 15, s === 2 ? '?' : s, 'middle', INK, 1); }
  const seg = (on, dx = 0, k = 1) => Object.keys(SEG).map(q => `<path d="${SEG[q]}" transform="translate(${dx} ${k < 1 ? 2 : 4}) scale(${k})" stroke="${on(q) ? '#ff6b00' : '#22385a'}" stroke-width="8" stroke-linecap="round"/>`).join('');
  if (p.t === 'HEX') { const a = ['8', '4', '2', '1'].map(k => read(p, 'i' + k)), bad = a.includes(2), n = a.reduce((x, y) => x * 2 + y, 0); return box(INK) + ['8', '4', '2', '1'].map((k, j) => T(7, 20 * (j + 1), 10, k, 'middle', '#9fb0c8')).join('') + seg(q => bad ? q === 'g' : DIG[n].includes(q), 8, .62); }
  if (p.t === 'SEG7') return box(INK) + 'abcdefg'.split('').map((k, j) => T(8, 20 * (j + 1), 11, k, 'middle', '#9fb0c8')).join('') + seg(q => read(p, 'i' + q) === 1, 8, 1);
  return box(p.t === 'BLOCK' ? '#eef4ff' : '#fff') + shape(p).pins.map(s => s.n === 'CLK' ? `<path d="M0 ${s.y - 6}L9 ${s.y}L0 ${s.y + 6}" fill="none" stroke="${INK}" stroke-width="1.8"/>` + T(13, s.y, 11, 'clk', 'start') : T(s.o ? w - 6 : 6, s.y, 12, s.n, s.o ? 'end' : 'start')).join('');
}
function art(p) {
  const { w, h, pins } = shape(p), or = ['OR', 'NOR', 'XOR', 'XNOR'].includes(p.t), lead = pins.map(s => `<path d="M${s.x} ${s.y}H${s.o ? w : or ? 9 : p.t === 'NOT' || p.t === 'BUF' ? 6 : 0}" stroke="${INK}" stroke-width="2.2"/>`).join('');
  const name = p.label ? (p.t === 'OUT' ? T(50, 20, 15, p.label, 'start', INK, 1) : T(-6, 20, 15, p.label, 'end', INK, 1)) : !isGate(p.t) && !['HI', 'LO'].includes(p.t) ? T(w / 2, -11, 12, p.t === 'BLOCK' ? p.b : NICE[p.t], 'middle', p.t === 'BLOCK' ? '#1f5fbf' : '#53617a', 1) : '';
  return lead + `<g class="bd">${body(p)}</g>` + name;
}

/* ---------- Wires: a clean way around the parts ---------- */
class Heap { constructor() { this.a = []; } push(k, v) { const a = this.a; let i = a.length; a.push([k, v]); while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } } pop() { const a = this.a, t = a[0], e = a.pop(); if (a.length) { a[0] = e; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1][0] < a[c][0]) c++; if (a[i][0] <= a[c][0]) break;[a[c], a[i]] = [a[i], a[c]]; i = c; } } return t; } }
const MX = [1, 0, -1, 0], MY = [0, 1, 0, -1], elbow = (a, b) => { const m = snap((a.x + b.x) / 2); return a.y === b.y ? [[a.x, a.y], [b.x, b.y]] : [[a.x, a.y], [m, a.y], [m, b.y], [b.x, b.y]]; };
const key = e => e[0] + ':' + e[1];
function route() {
  const c = sheet(); paths = {}; if (!c.parts.length || !sim) return; const sh = c.parts.map(p => [p, shape(p)]); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [p, s] of sh) { x0 = Math.min(x0, p.x - 20); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + s.w + 20); y1 = Math.max(y1, p.y + s.h); } x0 -= 120; y0 -= 120; x1 += 120; y1 += 120;
  const W = Math.round((x1 - x0) / G) + 1, H = Math.round((y1 - y0) / G) + 1, N = W * H, at = (x, y) => Math.round((y - y0) / G) * W + Math.round((x - x0) / G); if (N > 350000) { for (const w of c.wires) { const a = pinAt(w.a), b = pinAt(w.b); if (a && b) paths[w.id] = elbow(a, b); } return; }
  const block = new Uint8Array(N), hN = new Int32Array(N).fill(-1), vN = new Int32Array(N).fill(-1), own = new Int32Array(N).fill(-1), near = new Int32Array(N).fill(-1);
  for (const [p, s] of sh) { for (let y = p.y; y <= p.y + s.h; y += G) for (let x = p.x; x <= p.x + s.w; x += G) block[at(x, y)] = 1; if (!isGate(p.t) && !p.label && p.t !== 'HI' && p.t !== 'LO') for (let x = p.x; x <= p.x + s.w; x += G) block[at(x, p.y - 10)] = block[at(x, p.y - 20)] = 1; for (const q of s.pins) { const n = sim.netOf(p.id + ':' + q.k), d = q.o ? -G : G; block[at(p.x + q.x + d, p.y + q.y)] = 1; own[at(p.x + q.x, p.y + q.y)] = n; near[at(p.x + q.x - d, p.y + q.y)] = n; } }
  const len = w => { const a = pinAt(w.a), b = pinAt(w.b); return a && b ? Math.abs(a.x - b.x) + Math.abs(a.y - b.y) : 0; };
  for (const w of [...c.wires].sort((a, b) => len(a) - len(b))) {
    const A = pinAt(w.a), B = pinAt(w.b); if (!A || !B) continue; const n = sim.netOf(key(w.a)), S = at(A.x, A.y), E = at(B.x, B.y), tx = E % W, ty = (E - tx) / W; if (S === E) { paths[w.id] = [[A.x, A.y]]; continue; }
    const cost = new Map(), prev = new Map(), shut = new Set(), open = new Heap(); let end = -1, steps = 0; for (let d = 0; d < 4; d++) { const q = MY[d] ? 6 : MX[d] === A.d ? 0 : 40; cost.set(S * 4 + d, q); open.push(q, S * 4 + d); }
    while (open.a.length && steps++ < 120000) {
      const [, k] = open.pop(), m0 = k >> 2, d = k & 3; if (m0 === E) { end = k; break; } if (shut.has(k)) continue; shut.add(k); const g = cost.get(k), x = m0 % W, y = (m0 - x) / W;
      for (let e = 0; e < 4; e++) {
        if (e === ((d + 2) & 3)) continue; const nx = x + MX[e], ny = y + MY[e]; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const m = ny * W + nx; if (block[m] && m !== E || own[m] >= 0 && own[m] !== n) continue;
        const sa = e & 1 ? vN : hN, cr = e & 1 ? hN : vN; if (sa[m] >= 0 && sa[m] !== n || sa[m0] >= 0 && sa[m0] !== n || e !== d && cr[m0] >= 0 && cr[m0] !== n) continue;
        let q = g + (sa[m] === n ? .5 : 1) + (e !== d ? 4 : 0) + (cr[m] >= 0 && cr[m] !== n ? 3 : 0) + (near[m] >= 0 && near[m] !== n ? 5 : 0); if (m === E && MX[e] !== -B.d) q += 8; const j = m * 4 + e; if (cost.has(j) && cost.get(j) <= q) continue; cost.set(j, q); prev.set(j, k); open.push(q + (Math.abs(nx - tx) + Math.abs(ny - ty)) * .5, j);
      }
    }
    if (end < 0) { paths[w.id] = elbow(A, B); continue; } const cs = []; for (let k = end; k !== undefined; k = prev.get(k)) cs.push(k >> 2); cs.reverse();
    for (let i = 1; i < cs.length; i++) { const o = Math.abs(cs[i] - cs[i - 1]) === 1 ? hN : vN; o[cs[i]] = n; o[cs[i - 1]] = n; } const pt = cs.map(m => [x0 + (m % W) * G, y0 + Math.floor(m / W) * G]);
    paths[w.id] = pt.filter((q, i) => !i || i === pt.length - 1 || !(pt[i - 1][0] === q[0] && pt[i + 1][0] === q[0] || pt[i - 1][1] === q[1] && pt[i + 1][1] === q[1]));
  }
}
function dots() {
  const m = new Map(); for (const w of sheet().wires) { const a = paths[w.id]; if (!a) continue; const n = sim.netOf(key(w.a)); for (let i = 1; i < a.length; i++) { const dx = Math.sign(a[i][0] - a[i - 1][0]), dy = Math.sign(a[i][1] - a[i - 1][1]); let [x, y] = a[i - 1], g = 0; const add = (x, y, d) => { const k = n + '|' + x + '|' + y; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(d); }; while ((x !== a[i][0] || y !== a[i][1]) && g++ < 9999) { add(x, y, dx + ',' + dy); x += dx * G; y += dy * G; add(x, y, -dx + ',' + -dy); } } }
  return [...m].filter(e => e[1].size >= 3).map(e => e[0].split('|').map(Number));
}

/* ---------- Drawing ---------- */
const wsvg = (w, big) => { const a = paths[w.id]; if (!a) return ''; const s = a.map(q => q.join()).join(' '); return `<g data-w="${w.id}"><polyline points="${s}" fill="none" stroke="transparent" stroke-width="14"/><polyline class="ln" data-net="${sim.netOf(key(w.a))}" points="${s}" fill="none" stroke-width="${big ? 5 : 2.6}" stroke-linejoin="round" stroke-linecap="round"/></g>`; };
function draw() {
  const c = sheet(), used = new Set(c.wires.flatMap(w => [key(w.a), key(w.b)]));
  $('wires').innerHTML = c.wires.map(w => wsvg(w, sel?.w === w.id)).join('') + dots().map(d => `<circle class="dt" data-net="${d[0]}" cx="${d[1]}" cy="${d[2]}" r="4.6"/>`).join('');
  $('parts').innerHTML = c.parts.map(p => { const s = shape(p); return `<g data-p="${p.id}" transform="translate(${p.x} ${p.y})">${sel?.p === p.id ? `<rect x="-10" y="-10" width="${s.w + 20}" height="${s.h + 20}" rx="10" fill="#ff6b0012" stroke="#ff6b00" stroke-width="2" stroke-dasharray="7 5"/>` : ''}<rect width="${s.w}" height="${s.h}" fill="transparent"/>${art(p)}</g>`; }).join('');
  const r = matchMedia('(pointer:coarse)').matches ? 15 : 10; $('pins').innerHTML = c.parts.flatMap(p => shape(p).pins.map(s => `<g class="pin${used.has(p.id + ':' + s.k) ? ' on' : ''}" data-n="${p.id}:${esc(s.k)}"><circle class="hit" cx="${p.x + s.x}" cy="${p.y + s.y}" r="${r}"/><circle class="dot" cx="${p.x + s.x}" cy="${p.y + s.y}" r="4.5"/></g>`)).join('');
  $('empty').hidden = c.parts.length > 0; $('bUndo').disabled = !undo.length; $('bRedo').disabled = !redo.length; $('where').hidden = !cur; $('whereT').textContent = cur; if (document.activeElement !== $('pname')) $('pname').value = pro.name; paint(); look(); side();
}
function paint() {
  document.querySelectorAll('#wires [data-net]').forEach(e => { const v = sim.val[+e.dataset.net]; e.setAttribute(e.classList.contains('dt') ? 'fill' : 'stroke', CV[v]); if (e.classList.contains('ln')) v === 2 ? e.setAttribute('stroke-dasharray', '5 5') : e.removeAttribute('stroke-dasharray'); });
  for (const p of sheet().parts) if (['IN', 'BTN', 'CLK', 'OUT', 'HEX', 'SEG7'].includes(p.t)) { const g = document.querySelector(`[data-p="${p.id}"] .bd`); if (g) { const h = body(p); if (g._h !== h) { g.innerHTML = h; g._h = h; } } }
  status(); hot();
}
function look() { const r = $('sheet').getBoundingClientRect(); $('sheet').setAttribute('viewBox', `${view.x} ${view.y} ${r.width / view.z || 1} ${r.height / view.z || 1}`); const s = 20 * view.z * (view.z < .5 ? 5 : 1); $('sheet').style.backgroundSize = `${s}px ${s}px`; $('sheet').style.backgroundPosition = `${-view.x * view.z - s / 2}px ${-view.y * view.z - s / 2}px`; }
function box() { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const a = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }; for (const p of sheet().parts) { const s = shape(p), l = (p.label || '').length * 10 + 10; a(p.x - 20 - (p.label && p.t !== 'OUT' ? l : 0), p.y - 20); a(p.x + s.w + 20 + (p.t === 'OUT' ? l : 0), p.y + s.h + 6); } for (const k in paths) paths[k].forEach(q => a(...q)); return x0 > x1 ? [-200, -150, 500, 350] : [x0, y0, x1, y1]; }
function fit() { const [a, b, c, d] = box(), r = $('sheet').getBoundingClientRect(); if (!r.width) return; view.z = Math.min(1.5, (r.width - 50) / (c - a), (r.height - 130) / (d - b)); view.x = (a + c) / 2 - r.width / view.z / 2; view.y = (b + d) / 2 - (r.height + 10) / view.z / 2; look(); }
function zoom(k, x, y) { const r = $('sheet').getBoundingClientRect(); x ??= r.width / 2; y ??= r.height / 2; const z = Math.min(4, Math.max(.08, view.z * k)); view.x += x / view.z - x / z; view.y += y / view.z - y / z; view.z = z; look(); }
function status() {
  const c = sheet(), t = $('stat'); let m = '', bad = 1; const open = c.parts.reduce((n, p) => n + shape(p).pins.filter(s => !s.o && !sim.driver.has(sim.netOf(p.id + ':' + s.k)) && !(s.n in (L.P[p.t]?.def || {}))).length, 0);
  if (sim.clash.size) m = 'Two outputs are joined together. Remove one wire.'; else if (!sim.stable) m = 'The signal never stops changing (endless loop).'; else if (open && c.parts.length) { m = open + (open === 1 ? ' input is' : ' inputs are') + ' not joined yet'; bad = 0; } else if (c.parts.length) { m = 'All inputs are joined'; bad = -1; }
  t.textContent = m; t.className = bad > 0 ? 'bad' : bad < 0 ? 'good' : ''; t.hidden = !m;
}

/* ---------- Changes ---------- */
const pack = () => JSON.stringify({ pro, cur }), keep = () => { undo.push(pack()); if (undo.length > 80) undo.shift(); redo = []; };
function build(fresh) { const old = fresh ? null : sim?.memory(); try { sim = new L.Sim(sheet(), pro, old); } catch { sim = new L.Sim({ parts: [], wires: [] }, pro); say('This circuit is too big.'); } sim.start(); }
function clean() { for (const c of [pro.main, ...Object.values(pro.blocks)]) { const m = new Map(c.parts.map(p => [p.id, new Set(L.pins(p, pro).map(s => s.k))])); c.wires = c.wires.filter(w => m.get(w.a[0])?.has(w.a[1]) && m.get(w.b[0])?.has(w.b[1])); } }
function done(fresh) { clean(); build(fresh); route(); draw(); panel(); try { localStorage.setItem('destchLogic', pack()); } catch {} }
function step(a, b) { if (!a.length) return; b.push(pack()); ({ pro, cur } = JSON.parse(a.pop())); sel = null; stop(); done(); blocksList(); }
const newId = () => 1 + Math.max(0, ...[pro.main, ...Object.values(pro.blocks)].flatMap(c => [...c.parts, ...c.wires].map(p => p.id)));
function label(t) { const used = new Set(sheet().parts.map(p => p.label)), a = t === 'OUT' ? ['Y', 'Z', 'W', 'V'] : t === 'CLK' ? ['CLK'] : [...'ABCDEFGH']; for (const x of a) if (!used.has(x)) return x; for (let i = 1; ; i++) { const x = (t === 'OUT' ? 'Y' : t === 'CLK' ? 'CLK' : 'IN') + i; if (!used.has(x)) return x; } }
function add(t, at, b) {
  if (t === 'BLOCK' && (!pro.blocks[b] || cur && L.uses(pro, b, cur))) return say('A block can not be inside itself.'); keep(); const r = $('sheet').getBoundingClientRect(), p = { id: newId(), t, x: 0, y: 0 }; if (b) p.b = b; if (L.P[t]?.g) p.n = 2; if (['IN', 'BTN', 'CLK', 'OUT'].includes(t)) p.label = label(t); if (['IN', 'BTN', 'CLK'].includes(t)) p.v = 0;
  const s = shape(p); let x = at ? at[0] - s.w / 2 : view.x + r.width / view.z / 2 - s.w / 2, y = at ? at[1] - s.h / 2 : view.y + r.height / view.z / 2 - s.h / 2; p.x = snap(x); p.y = snap(y);
  if (!at) for (let i = 0; i < 200; i++) { if (!sheet().parts.some(o => { const q = shape(o); return p.x - 40 < o.x + q.w + 30 && p.x + s.w + 40 > o.x - 30 && p.y - 15 < o.y + q.h && p.y + s.h + 15 > o.y; })) break; p.x = snap(x + Math.cos(i * .9) * (40 + i * 12)); p.y = snap(y + Math.sin(i * .9) * (40 + i * 12)); }
  sheet().parts.push(p); sel = { p: p.id }; done(); if (innerWidth < 900) tab('sheet');
}
function join(a, b) {
  if (key(a) === key(b)) return; const na = sim.netOf(key(a)), nb = sim.netOf(key(b)); if (na === nb) return say('These are already joined.'); if (sim.driver.has(na) && sim.driver.has(nb)) return say('Two outputs can not be joined. Use a gate between them.');
  keep(); sheet().wires.push({ id: newId(), a, b }); done();
}
function remove() { if (!sel) return; keep(); const c = sheet(); if (sel.p) { c.parts = c.parts.filter(p => p.id !== sel.p); c.wires = c.wires.filter(w => w.a[0] !== sel.p && w.b[0] !== sel.p); } else c.wires = c.wires.filter(w => w.id !== sel.w); sel = null; done(); }
function copyPart() { const p = part(sel?.p); if (!p) return; keep(); const q = { ...p, id: newId(), x: p.x + 40, y: p.y + shape(p).h + 30 }; if (q.label) q.label = label(q.t); sheet().parts.push(q); sel = { p: q.id }; done(); }
function flip(p, v) { sim.set(p, v); sim.settle(); paint(); }

/* ---------- Mouse, pen, finger ---------- */
const at = e => { const r = $('sheet').getBoundingClientRect(); return [view.x + (e.clientX - r.left) / view.z, view.y + (e.clientY - r.top) / view.z]; }, stop = () => { from = null; $('ghost').innerHTML = ''; $('sheet').classList.remove('wiring'); }, under = e => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-n]')?.dataset.n, ends = n => { const i = n.indexOf(':'); return [+n.slice(0, i), n.slice(i + 1)]; };
const F = new Map(); let gap = 0;
$('sheet').addEventListener('pointerdown', e => {
  F.set(e.pointerId, e); $('sheet').setPointerCapture(e.pointerId); document.activeElement?.blur?.(); if (F.size === 2) { if (drag?.o && drag.moved) { ({ pro, cur } = JSON.parse(undo.pop())); done(); } drag = null; stop(); gap = 0; return; }
  const n = under(e), t = document.elementFromPoint(e.clientX, e.clientY), P = t?.closest?.('[data-p]'), W = t?.closest?.('[data-w]');
  if (n) { const q = ends(n); if (from) { const a = from; stop(); return join(a, q); } from = q; drag = { n: q, x: e.clientX, y: e.clientY }; $('sheet').classList.add('wiring'); return; }
  if (from && W) { const w = sheet().wires.find(w => w.id === +W.dataset.w), a = from; stop(); return join(a, w.a); } if (from) stop();
  if (P) { const o = part(+P.dataset.p), [x, y] = at(e); drag = { o, x: e.clientX, y: e.clientY, dx: o.x - x, dy: o.y - y, before: pack() }; if (o.t === 'BTN') flip(o, 1); }
  else if (W) { sel = { w: +W.dataset.w }; draw(); } else { drag = { v: 1, x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; if (sel) { sel = null; draw(); } }
});
$('sheet').addEventListener('pointermove', e => {
  if (F.has(e.pointerId)) F.set(e.pointerId, e); if (F.size === 2) { const [a, b] = [...F.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), r = $('sheet').getBoundingClientRect(); if (gap) zoom(d / gap, (a.clientX + b.clientX) / 2 - r.left, (a.clientY + b.clientY) / 2 - r.top); gap = d; return; }
  if (from) { const a = pinAt(from); if (!a) return stop(); const [x, y] = at(e); $('ghost').innerHTML = `<polyline points="${elbow(a, { x, y }).map(q => q.join()).join(' ')}" fill="none" stroke="#ff6b00" stroke-width="3" stroke-dasharray="8 6"/>`; } if (!drag) return;
  if (drag.v) { view.x = drag.vx - (e.clientX - drag.x) / view.z; view.y = drag.vy - (e.clientY - drag.y) / view.z; look(); }
  if (drag.o) { if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return; const [x, y] = at(e), o = drag.o, nx = snap(x + drag.dx), ny = snap(y + drag.dy); if (nx === o.x && ny === o.y) return; if (!drag.moved) { undo.push(drag.before); redo = []; drag.moved = 1; sel = { p: o.id }; } o.x = nx; o.y = ny; for (const w of sheet().wires) if (w.a[0] === o.id || w.b[0] === o.id) paths[w.id] = elbow(pinAt(w.a), pinAt(w.b)); draw(); }
});
const lift = e => {
  F.delete(e.pointerId); gap = 0; if (drag?.o) { const o = drag.o; if (o.t === 'BTN') flip(o, 0); if (drag.moved) done(); else if (e.type === 'pointerup') { sel = { p: o.id }; draw(); if (o.t === 'IN' || o.t === 'CLK') flip(o, o.v ? 0 : 1); } }
  if (drag?.n && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 10) { const n = under(e), a = drag.n; stop(); if (n) join(a, ends(n)); else { const W = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-w]'); if (W) join(a, sheet().wires.find(w => w.id === +W.dataset.w).a); } } drag = null;
};
$('sheet').addEventListener('pointerup', lift); $('sheet').addEventListener('pointercancel', lift);
$('sheet').addEventListener('wheel', e => { e.preventDefault(); const r = $('sheet').getBoundingClientRect(); zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0015)), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
$('sheet').addEventListener('dblclick', e => { const p = part(+e.target.closest?.('[data-p]')?.dataset.p); if (p?.t === 'BLOCK') openBlock(p.b); });
addEventListener('keydown', e => { if (page !== 'circuit' || e.target.closest?.('input,textarea,select,dialog')) return; const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(); if (c && k === 'z') { e.preventDefault(); e.shiftKey ? step(redo, undo) : step(undo, redo); } else if (c && k === 'y') { e.preventDefault(); step(redo, undo); } else if (c && k === 'd') { e.preventDefault(); copyPart(); } else if (c) return; else if (k === 'delete' || k === 'backspace') { e.preventDefault(); remove(); } else if (k === 'escape') { stop(); sel = null; draw(); } });
setInterval(() => { if (!running || page !== 'circuit' || document.hidden) return; const c = sheet().parts.filter(p => p.t === 'CLK'); if (!c.length) return; tick++; let ch = 0; for (const p of c) { const ev = Math.max(1, Math.round(10 / (p.hz || 1))); if (tick % ev === 0) { sim.set(p, p.v ? 0 : 1); ch = 1; } } if (ch) { sim.settle(); paint(); } }, 50);

/* ---------- Left: parts ---------- */
const CATS = [['Inputs and lights', ['IN', 'BTN', 'CLK', 'OUT', 'HEX', 'SEG7', 'HI', 'LO']], ['Gates', ['AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR', 'XNOR', 'BUF']], ['Memory and more', ['SR', 'DFF', 'JK', 'TFF', 'CNT', 'REG', 'MUX']]];
const thumb = p => { const s = shape(p), d = Math.max(s.w + 44, s.h + 10); return `<svg viewBox="${(s.w - d) / 2} ${(s.h - d) / 2} ${d} ${d}" aria-hidden="true">${art({ ...p, label: '' }).replace(/<text[^>]*y="-11"[^]*?<\/text>/, '')}</svg>`; };
function home() { $('list').innerHTML = CATS.map(c => `<h3>${c[0]}</h3><div class="grid">${c[1].map(t => `<button data-t="${t}">${thumb({ t, n: 2 })}<span>${NICE[t]}</span></button>`).join('')}</div>`).join(''); }
function blocksList() { const n = Object.keys(pro.blocks); $('blocks').innerHTML = n.length ? n.map(b => `<div class="blk"><button data-b="${esc(b)}"><b>${esc(b)}</b></button><button data-o="${esc(b)}">Open</button></div>`).join('') : '<p class="hint">Save your circuit as a block, then use it inside a bigger circuit.</p>'; }
const grab = (root, get) => {
  root.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.dragged) return; get(b, null); });
  root.addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (!b || e.pointerType !== 'mouse' || b.dataset.o) return; b.dragged = false; const mv = m => { if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > 8) b.dragged = true; }, u = m => { removeEventListener('pointermove', mv); removeEventListener('pointerup', u); if (b.dragged) { const r = $('sheet').getBoundingClientRect(); if (m.clientX > r.left && m.clientX < r.right && m.clientY > r.top && m.clientY < r.bottom) get(b, at(m)); setTimeout(() => { b.dragged = false; }, 0); } }; addEventListener('pointermove', mv); addEventListener('pointerup', u); });
};
grab($('list'), (b, p) => add(b.dataset.t, p)); grab($('blocks'), (b, p) => b.dataset.o ? openBlock(b.dataset.o) : add('BLOCK', p, b.dataset.b));
function openBlock(b) { cur = b; sel = null; stop(); done(1); fit(); if (innerWidth < 900) tab('sheet'); }

/* ---------- Right: selected part, table, test ---------- */
function side() {
  const p = part(sel?.p); $('props').hidden = !sel; if (!sel) return; $('ptitle').textContent = p ? (p.t === 'BLOCK' ? 'Block: ' + p.b : NICE[p.t]) : 'Wire'; $('bCopy').hidden = !p; $('fName').hidden = !p?.label; $('fN').hidden = !L.P[p?.t]?.g; $('fHz').hidden = p?.t !== 'CLK'; $('bIn').hidden = p?.t !== 'BLOCK';
  if (p?.label && document.activeElement !== $('vName')) $('vName').value = p.label; if (L.P[p?.t]?.g) $('vN').value = p.n || 2; if (p?.t === 'CLK') $('vHz').value = p.hz || 1;
}
$('vName').addEventListener('change', () => { const p = part(sel?.p), v = $('vName').value.trim().replace(/[\s|#,]+/g, '_').slice(0, 16); if (!p || !v || v === p.label) return side(); if (sheet().parts.some(o => o !== p && o.label === v)) { say('This name is already used.'); return side(); } keep(); p.label = v; done(); });
$('vN').addEventListener('change', () => { const p = part(sel?.p); if (!p) return; keep(); p.n = +$('vN').value; done(); }); $('vHz').addEventListener('change', () => { const p = part(sel?.p); if (!p) return; keep(); p.hz = +$('vHz').value; done(); });
let tab1 = null;
function panel() {
  tab1 = null; const c = sheet(), s = L.ports(c), out = $('table'); if (sim.mem) { out.innerHTML = '<p class="hint">This circuit has a memory (it remembers). The answer also depends on what was before, so there is no simple table. Use the automatic test in Pro mode.</p>'; return; } if (!s.i.length || !s.o.length) { out.innerHTML = '<p class="hint">Add a switch and a light. Then the table shows here by itself.</p>'; return; }
  if (s.i.length > 6) { out.innerHTML = '<p class="hint">The table shows up to 6 inputs. For more, use the automatic test in Pro mode.</p>'; return; } const t = L.table(c, pro, 6); if (!t || t.mem) return;
  tab1 = t; out.innerHTML = `<table><thead><tr>${t.i.map(x => `<th>${esc(x)}</th>`).join('')}${t.o.map((x, j) => `<th class="o${j ? '' : ' f'}">${esc(x)}</th>`).join('')}</tr></thead><tbody>${t.rows.map((r, k) => `<tr data-r="${k}">${r[0].map(v => `<td>${v}</td>`).join('')}${r[1].map((v, j) => `<td class="o${j ? '' : ' f'}${v === 1 ? ' one' : ''}">${v === 2 ? '?' : v}</td>`).join('')}</tr>`).join('')}</tbody></table>`; hot();
}
function hot() { if (!tab1) return; const k = L.ports(sheet()).i.reduce((a, p) => a * 2 + (p.v ? 1 : 0), 0); $('table').querySelectorAll('tr.now').forEach(r => r.classList.remove('now')); $('table').querySelector(`[data-r="${k}"]`)?.classList.add('now'); }
$('table').addEventListener('click', e => { const r = e.target.closest('[data-r]'); if (!r || !tab1) return; const a = tab1.rows[+r.dataset.r][0]; L.ports(sheet()).i.forEach((p, j) => sim.set(p, a[j])); sim.settle(); paint(); });
function runTest() {
  const r = L.test(sheet(), pro, $('tests').value), o = $('tres'); if (r.err) { o.innerHTML = `<p class="bad">${esc(r.err)}</p>`; return; } const n = r.rows.length, all = r.pass === n;
  o.innerHTML = `<p class="${all ? 'good' : 'bad'}">${all ? `Pass: all ${n} tests are right.` : `${n - r.pass} of ${n} tests are wrong.`}</p>` + (all ? '' : `<table><thead><tr>${r.i.map(x => `<th>${esc(x)}</th>`).join('')}<th class="o f">Expected</th><th class="o">Got</th></tr></thead><tbody>${r.rows.filter(x => !x.ok).slice(0, 20).map(x => `<tr>${x.i.map(v => `<td>${esc(v)}</td>`).join('')}<td class="o f">${esc(x.e.join(' '))}</td><td class="o no">${x.g.map(v => v === 2 ? '?' : v).join(' ')}</td></tr>`).join('')}</tbody></table><p class="hint">Inputs: ${esc(r.i.join(' '))}. Answers: ${esc(r.o.join(' '))}.</p>${r.rows.some(x => !x.ok && x.many) ? '<p class="hint">In a wrong line, two inputs change at the same moment. In a circuit with memory the answer can then depend on which is first. Put one more line between them.</p>' : ''}`);
}
function fillTest() { const c = sheet(), s = L.ports(c); if (!s.i.length || !s.o.length) return say('Add a switch and a light first.'); const head = s.i.map(p => p.label).join(' ') + ' | ' + s.o.map(p => p.label).join(' '), t = L.table(c, pro, 8); if (t && !t.mem) $('tests').value = head + '\n' + t.rows.map(r => r[0].join(' ') + ' | ' + r[1].map(v => v === 2 ? 'x' : v).join(' ')).join('\n'); else $('tests').value = head + '\n' + s.i.map(p => p.t === 'CLK' ? 'C' : '0').join(' ') + ' | ' + s.o.map(() => 'x').join(' '); pro.tests = $('tests').value; $('tres').innerHTML = `<p class="hint">${t && !t.mem ? 'These are the answers of your circuit now. Change them to the answers that you want.' : 'Write one line for every step. C = one clock pulse, x = does not matter.'}</p>`; }

/* ---------- Circuits made by code ---------- */
function make(list, wires) { const m = {}, c = { parts: [], wires: [] }; let id = 1; for (const [n, t, x, y, o] of list) { const p = { id: id++, t, x, y, ...(L.P[t]?.g ? { n: 2 } : {}), ...(['IN', 'BTN', 'CLK'].includes(t) ? { v: 0 } : {}), ...(['IN', 'BTN', 'CLK', 'OUT'].includes(t) ? { label: n } : {}), ...o }; c.parts.push(p); m[n] = p; } for (const w of wires) { const [a, b] = w.split('>').map(s => { const [n, k] = s.split('.'), p = m[n]; return [p.id, p.t === 'BLOCK' ? 'p' + pro.blocks[p.b].parts.find(q => q.label === k).id : k || (L.P[p.t].sink ? 'i0' : 'o0')]; }); c.wires.push({ id: id++, a, b }); } return c; }
const FA = () => make([['A', 'IN', 0, 0], ['B', 'IN', 0, 80], ['Cin', 'IN', 0, 200], ['x1', 'XOR', 180, 20], ['x2', 'XOR', 360, 50], ['a1', 'AND', 360, 130], ['a2', 'AND', 360, 210], ['o1', 'OR', 520, 160], ['Sum', 'OUT', 660, 50], ['Cout', 'OUT', 660, 160]], ['A>x1.i0', 'B>x1.i1', 'x1>x2.i0', 'Cin>x2.i1', 'x1>a1.i0', 'Cin>a1.i1', 'A>a2.i0', 'B>a2.i1', 'a1>o1.i0', 'a2>o1.i1', 'x2>Sum', 'o1>Cout']);
const READY = {
  'Motor safety': () => ({ main: make([['Door', 'IN', 0, 0, { v: 1 }], ['Start', 'BTN', 0, 90], ['Stop', 'BTN', 0, 210], ['o', 'OR', 180, 100], ['n', 'NOT', 180, 210], ['a', 'AND', 340, 80, { n: 3 }], ['Motor', 'OUT', 520, 90]], ['Start>o.i0', 'a>o.i1', 'Stop>n.i0', 'Door>a.i0', 'o>a.i1', 'n>a.i2', 'a>Motor']), tests: '# The motor starts only with the door closed. Stop always stops it.\nDoor Start Stop | Motor\n0 0 0 | 0\n0 1 0 | 0\n0 0 0 | 0\n1 0 0 | 0\n1 1 0 | 1\n1 0 0 | 1\n1 0 1 | 0\n1 0 0 | 0\n1 1 1 | 0\n1 0 1 | 0\n1 0 0 | 0\n1 1 0 | 1\n0 0 0 | 0' }),
  'Half adder': () => ({ main: make([['A', 'IN', 0, 0, { v: 1 }], ['B', 'IN', 0, 90], ['x', 'XOR', 180, 20], ['a', 'AND', 180, 110], ['Sum', 'OUT', 340, 20], ['Carry', 'OUT', 340, 110]], ['A>x.i0', 'B>x.i1', 'A>a.i0', 'B>a.i1', 'x>Sum', 'a>Carry']) }),
  'Full adder': () => ({ main: FA() }),
  '4-bit adder (own blocks)': () => { const fa = FA(); let B = 'Full adder'; for (let i = 2; pro.blocks[B] && JSON.stringify(pro.blocks[B]) !== JSON.stringify(fa); i++) B = 'Full adder ' + i; pro.blocks[B] = fa; const P = [], W = []; for (let i = 0; i < 4; i++) { P.push(['A' + i, 'IN', 0, i * 130, { v: +(i === 0 || i === 2) }], ['B' + i, 'IN', 0, i * 130 + 60, { v: +(i < 2) }], ['f' + i, 'BLOCK', 200, i * 130, { b: B }], ['S' + i, 'OUT', 560, i * 130 + 10]); W.push(`A${i}>f${i}.A`, `B${i}>f${i}.B`, `f${i}.Sum>S${i}`); if (i) W.push(`f${i - 1}.Cout>f${i}.Cin`); } P.push(['z', 'LO', 100, -80], ['S4', 'OUT', 560, 530], ['hex', 'HEX', 720, 130]); W.push('z>f0.Cin', 'f3.Cout>S4', 'f3.Sum>hex.i8', 'f2.Sum>hex.i4', 'f1.Sum>hex.i2', 'f0.Sum>hex.i1'); return { main: make(P, W) }; },
  '2 to 4 decoder': () => ({ main: make([['A', 'IN', 0, 0, { v: 1 }], ['B', 'IN', 0, 180], ['na', 'NOT', 140, 50], ['nb', 'NOT', 140, 230], ...[0, 1, 2, 3].map(i => ['a' + i, 'AND', 340, i * 80]), ...[0, 1, 2, 3].map(i => ['Y' + i, 'OUT', 500, i * 80])], ['A>na.i0', 'B>nb.i0', 'na>a0.i0', 'nb>a0.i1', 'na>a1.i0', 'B>a1.i1', 'A>a2.i0', 'nb>a2.i1', 'A>a3.i0', 'B>a3.i1', 'a0>Y0', 'a1>Y1', 'a2>Y2', 'a3>Y3']) }),
  'Counter 0 to F': () => ({ main: make([['CLK', 'CLK', 0, 20, { hz: 2 }], ['Reset', 'BTN', 0, 110], ['c', 'CNT', 180, 20], ['h', 'HEX', 360, 20]], ['CLK>c.iCLK', 'Reset>c.iR', 'c.o8>h.i8', 'c.o4>h.i4', 'c.o2>h.i2', 'c.o1>h.i1']) }),
  'Running light': () => ({ main: make([['CLK', 'CLK', 0, 200, { hz: 2 }], ['n', 'NOR', 20, 0, { n: 3 }], ...[0, 1, 2, 3].map(i => ['d' + i, 'DFF', 180 + i * 190, 20]), ...[0, 1, 2, 3].map(i => ['L' + (i + 1), 'OUT', 230 + i * 190, 210])], ['n>d0.iD', 'd0.oQ>d1.iD', 'd1.oQ>d2.iD', 'd2.oQ>d3.iD', 'd0.oQ>n.i0', 'd1.oQ>n.i1', 'd2.oQ>n.i2', ...[0, 1, 2, 3].flatMap(i => [`CLK>d${i}.iCLK`, `d${i}.oQ>L${i + 1}`])]) })
};
function load(n) { keep(); cur = ''; pro = { ...empty(), name: n, blocks: pro.blocks }; const r = READY[n](); pro.main = r.main; pro.tests = r.tests || ''; $('tests').value = pro.tests; $('tres').innerHTML = ''; sel = null; stop(); done(1); blocksList(); fit(); if (innerWidth < 900) tab('sheet'); }
/* From the K-map to gates */
function fromGroups(gs, names, pos, name) {
  const P = [], W = [], used = new Set(gs.flatMap(g => L.term(g, names, pos).map(l => l[0]))), neg = new Set(gs.flatMap(g => L.term(g, names, pos).filter(l => !l[1]).map(l => l[0]))), t = gs.map(g => L.term(g, names, pos)), in1 = pos ? 'OR' : 'AND', out = pos ? 'AND' : 'OR', hs = t.map(x => x.length > 1 ? x.length * 20 + 34 : 40), H = Math.max(hs.reduce((a, b) => a + b, 0), names.length * 90); let y = (H - hs.reduce((a, b) => a + b, 0)) / 2;
  names.forEach((n, i) => { const q = snap(i * H / names.length); P.push([n, 'IN', 0, q]); if (neg.has(n)) { P.push(['n' + n, 'NOT', 130, q + 40]); W.push(`${n}>n${n}.i0`); } }); const src = l => l[1] ? l[0] : 'n' + l[0]; const ins = [];
  t.forEach((x, i) => { if (!x.length) return; if (x.length > 1) { P.push(['t' + i, in1, 360, snap(y), { n: x.length }]); x.forEach((l, j) => W.push(`${src(l)}>t${i}.i${j}`)); ins.push('t' + i); } else ins.push(src(x[0])); y += hs[i]; });
  const mid = snap(H / 2 - 20); if (!gs.length || t.some(x => !x.length)) { P.push(['k', (!gs.length) === !!pos ? 'HI' : 'LO', 360, mid], [name, 'OUT', 560, mid]); W.push('k>' + name); } else if (ins.length > 1) { const h = Math.max(40, ins.length * 20); P.push(['z', out, 540, snap(H / 2 - h / 2), { n: ins.length }], [name, 'OUT', 690, snap(H / 2 - h / 2) + snap(h / 2) - 20]); ins.forEach((s, j) => W.push(`${s}>z.i${j}`)); W.push('z>' + name); } else { P.push([name, 'OUT', 540, mid]); W.push(ins[0] + '>' + name); }
  return make(P, W);
}

/* ---------- K-map page ---------- */
const GR = [0, 1, 3, 2], GC = ['#ff6b00', '#1f6fe0', '#189a57', '#a63bc4', '#d6246e', '#0e9aa7', '#9a6a00', '#5b5bd6']; let K = { n: 4, f: Array(16).fill(0), pos: 0 }; const names = () => ['A', 'B', 'C', 'D'].slice(0, K.n);
const dim = () => K.n === 2 ? [1, 1] : K.n === 3 ? [1, 2] : [2, 2];
function kmap() {
  const [rb, cb] = dim(), R = 1 << rb, C = 1 << cb, ro = GR.slice(0, R), co = GR.slice(0, C), N = names(), s = 76, ox = 74, oy = 62, cell = (r, c) => ro[r] << cb | co[c], r = L.minimize(K.f, K.n, K.pos ? 0 : 1), gs = r.groups; let h = '';
  h += T(ox - 40, oy - 16, 16, N.slice(0, rb).join(''), 'middle', INK, 1) + T(ox - 12, oy - 42, 16, N.slice(rb).join(''), 'middle', INK, 1) + `<path d="M${ox - 52} ${oy - 52}L${ox} ${oy}" stroke="#aab5c3" stroke-width="1.5"/>`;
  co.forEach((v, c) => { h += T(ox + c * s + s / 2, oy - 16, 16, v.toString(2).padStart(cb, '0')); }); ro.forEach((v, q) => { h += T(ox - 22, oy + q * s + s / 2, 16, v.toString(2).padStart(rb, '0')); });
  for (let q = 0; q < R; q++) for (let c = 0; c < C; c++) { const m = cell(q, c), v = K.f[m]; h += `<g data-m="${m}" role="button" tabindex="0" aria-label="${N.map((n, j) => n + '=' + (m >> (K.n - 1 - j) & 1)).join(' ')}: ${v === 2 ? 'does not matter' : v}"><rect x="${ox + c * s}" y="${oy + q * s}" width="${s}" height="${s}" fill="#fff" stroke="#aab5c3" stroke-width="1.5"/>${T(ox + c * s + 20, oy + q * s + 19, 11, m, 'middle', '#53617a')}${T(ox + c * s + s / 2, oy + q * s + s / 2 + 3, 27, v === 2 ? 'X' : v, 'middle', v === (K.pos ? 0 : 1) ? INK : '#8a96a8', 1)}</g>`; }
  const runs = a => { const o = []; for (const v of a) { const l = o.at(-1); if (l && l[1] === v - 1) l[1] = v; else o.push([v, v]); } return o; };
  gs.forEach((g, i) => { const S = new Set(g.c), rs = ro.map((_, q) => q).filter(q => co.some((_, c) => S.has(cell(q, c)))), cs = co.map((_, c) => c).filter(c => ro.some((_, q) => S.has(cell(q, c)))), d = 6 + i % 4 * 4, rr = runs(rs), cr = runs(cs); for (const [a, b] of rr) for (const [e, f] of cr) { const up = rr.length > 1 && a === 0, dn = rr.length > 1 && b === R - 1, lf = cr.length > 1 && e === 0, rt = cr.length > 1 && f === C - 1, x0 = ox + e * s + (lf ? -9 : d), x1 = ox + (f + 1) * s + (rt ? 9 : -d), y0 = oy + a * s + (up ? -7 : d), y1 = oy + (b + 1) * s + (dn ? 9 : -d), k = 14; let p = ''; const go = (x, y) => { p += (p ? 'L' : 'M') + x + ' ' + y; };
      p = `M${x0 + (lf || up ? 0 : k)} ${y0}` + (up ? `M${x1} ${y0}` : `H${x1 - (rt ? 0 : k)}` + (rt ? '' : `Q${x1} ${y0} ${x1} ${y0 + k}`)) + (rt ? `M${x1} ${y1}` : `V${y1 - (dn ? 0 : k)}` + (dn ? '' : `Q${x1} ${y1} ${x1 - k} ${y1}`)) + (dn ? `M${x0} ${y1}` : `H${x0 + (lf ? 0 : k)}` + (lf ? '' : `Q${x0} ${y1} ${x0} ${y1 - k}`)) + (lf ? '' : `V${y0 + (up ? 0 : k)}` + (up ? '' : `Q${x0} ${y0} ${x0 + k} ${y0}`));
      h += `<path d="${p}" fill="none" stroke="${GC[i % 8]}" stroke-width="4" stroke-linecap="round" pointer-events="none"/><rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="14" fill="${GC[i % 8]}" opacity=".1" pointer-events="none"/>`; } });
  $('map').setAttribute('viewBox', `0 0 ${ox + C * s + 14} ${oy + R * s + 14}`); $('map').style.maxWidth = (ox + C * s + 14) * 1.15 + 'px'; $('map').innerHTML = h;
  const f = L.show(gs, N, K.pos); $('ans').textContent = 'Y = ' + f;
  $('ktab').innerHTML = `<table><thead><tr>${N.map(n => `<th>${n}</th>`).join('')}<th class="o f">Y</th></tr></thead><tbody>${K.f.map((v, m) => `<tr data-m="${m}">${N.map((_, j) => `<td>${m >> (K.n - 1 - j) & 1}</td>`).join('')}<td class="o f${v === 1 ? ' one' : ''}">${v === 2 ? 'X' : v}</td></tr>`).join('')}</tbody></table>`;
  const w = K.pos ? '0' : '1', li = []; if (!r.on.length) li.push(`<li>There is no ${w} in the map, so Y is always ${K.pos ? 1 : 0}.</li>`); else {
    li.push(`<li>Find every <b>${w}</b> in the map: cells ${r.on.join(', ')}.</li>`, `<li>Make the biggest groups of 1, 2, 4, 8 or 16. ${K.f.includes(2) ? 'An X can help to make a group bigger. ' : ''}The map edges are joined.</li>`);
    gs.forEach((g, i) => { const t = L.term(g, N, K.pos), gone = N.filter((_, j) => g.m & 1 << (K.n - 1 - j)), txt = L.show([g], N, K.pos).replace(/^\((.*)\)$/, '$1'); li.push(`<li><i style="background:${GC[i % 8]}"></i>Group of ${g.c.length} (cells ${g.c.join(', ')}). ${gone.length ? `${gone.join(' and ')} change${gone.length > 1 ? '' : 's'}, so ${gone.length > 1 ? 'they go' : 'it goes'} away. ` : ''}${t.length ? `${t.map(l => l[0]).join(', ')} stay${t.length > 1 ? '' : 's'} the same: <b>${esc(txt)}</b>` : 'Nothing stays.'}${g.must ? ` <small>Needed: only this group has cell${g.only.length > 1 ? 's' : ''} ${g.only.join(', ')}.</small>` : ''}</li>`); });
    li.push(`<li>Join the groups with <b>${K.pos ? 'AND' : 'OR'}</b>: <b>Y = ${esc(f)}</b></li>`);
  } $('steps').innerHTML = li.join(''); K.gs = gs; document.querySelectorAll('#kn button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.n === K.n)); document.querySelectorAll('#kf button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.f === K.pos));
}
const cyc = e => { const g = e.target.closest('[data-m]'); if (!g) return; const m = +g.dataset.m; K.f[m] = (K.f[m] + 1) % 3; $('kerr').textContent = ''; kmap(); $('map').querySelector(`[data-m="${m}"]`)?.focus?.({ preventScroll: true }); };
$('map').addEventListener('click', cyc); $('map').addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); cyc(e); } }); $('ktab').addEventListener('click', e => { const g = e.target.closest('[data-m]'); if (!g) return; const m = +g.dataset.m; K.f[m] = (K.f[m] + 1) % 3; kmap(); });
$('kn').addEventListener('click', e => { const n = +e.target.dataset.n; if (!n) return; K.n = n; K.f = Array(1 << n).fill(0); kmap(); }); $('kf').addEventListener('click', e => { if (e.target.dataset.f === undefined) return; K.pos = +e.target.dataset.f; kmap(); });
$('kform').addEventListener('submit', e => { e.preventDefault(); try { const p = L.parse($('formula').value), n = p.names.length; if (n > 4) throw new Error('Please use up to 4 letters.'); const N = ['A', 'B', 'C', 'D'], own = p.names.every(x => N.includes(x)); K.n = Math.max(2, own ? N.indexOf(p.names.at(-1) || 'A') + 1 : n); K.f = Array.from({ length: 1 << K.n }, (_, m) => p.f(Object.fromEntries((own ? N.slice(0, K.n) : p.names).map((x, j) => [x, m >> (K.n - 1 - j) & 1])))); $('kerr').textContent = own ? '' : 'Your letters are now ' + p.names.map((x, j) => `${x} = ${N[j]}`).join(', '); kmap(); } catch (x) { $('kerr').textContent = x.message; } });
$('bGates').addEventListener('click', () => { const c = fromGroups(K.gs, names(), K.pos, 'Y'); keep(); cur = ''; pro.main = c; pro.name = 'From K-map'; pro.tests = ''; sel = null; go('circuit'); done(1); fit(); say('Your gate circuit is ready. Press the switches.'); });
$('bFrom').addEventListener('click', () => { const t = L.table(sheet(), pro, 4); if (!t || t.mem || t.i.length < 2) return say('This needs 2 to 4 switches, one light and no memory.'); K.n = t.i.length; K.f = t.rows.map(r => r[1][0]); go('kmap'); $('kerr').textContent = `From your circuit: ${t.i.map((x, j) => `${'ABCD'[j]} = ${x}`).join(', ')}, Y = ${t.o[0]}`; kmap(); });

/* ---------- Files, windows, buttons ---------- */
function valid(d) {
  if (!d || typeof d !== 'object' || !d.main) return null; const num = Number.isFinite, blocks = {}; const fix = c => ({ parts: (Array.isArray(c?.parts) ? c.parts : []).filter(p => p && Number.isInteger(p.id) && num(p.x) && num(p.y) && (p.t === 'BLOCK' ? typeof p.b === 'string' : L.P[p.t])).slice(0, 5000).map(p => ({ id: p.id, t: p.t, x: snap(p.x), y: snap(p.y), ...(p.b ? { b: String(p.b).slice(0, 24) } : {}), ...(L.P[p.t]?.g ? { n: Math.min(8, Math.max(2, p.n | 0)) } : {}), ...(typeof p.label === 'string' ? { label: p.label.slice(0, 16) } : ['IN', 'BTN', 'CLK', 'OUT'].includes(p.t) ? { label: 'N' + p.id } : {}), ...('v' in p ? { v: p.v ? 1 : 0 } : {}), ...(num(p.hz) ? { hz: p.hz } : {}) })), wires: (Array.isArray(c?.wires) ? c.wires : []).filter(w => w && Number.isInteger(w.id) && Array.isArray(w.a) && Array.isArray(w.b)).map(w => ({ id: w.id, a: [+w.a[0], String(w.a[1])], b: [+w.b[0], String(w.b[1])] })) });
  for (const b in d.blocks || {}) blocks[b.slice(0, 24)] = fix(d.blocks[b]); const r = { name: String(d.name || 'My logic').slice(0, 60), main: fix(d.main), blocks, tests: String(d.tests || '').slice(0, 20000) };
  for (const b in blocks) if (blocks[b].parts.some(p => p.t === 'BLOCK' && L.uses(r, p.b, b))) return null; for (const c of [r.main, ...Object.values(blocks)]) c.parts = c.parts.filter(p => p.t !== 'BLOCK' || blocks[p.b]); return r;
}
const give = (b, n) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); }, fname = () => pro.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'logic';
const saveFile = () => give(new Blob([JSON.stringify({ app: 'destch-logic', ...pro })], { type: 'application/json' }), fname() + '.json');
async function picture() {
  if (!sheet().parts.length) return say('The sheet is empty.'); const [a, b, c, d] = box(), m = 30, w = c - a + 2 * m, h = d - b + 2 * m + 20, was = sel; sel = null; draw(); const s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${a - m} ${b - m} ${w} ${h}" width="${w}" height="${h}" font-family="Arial,sans-serif"><rect x="${a - m}" y="${b - m}" width="${w}" height="${h}" fill="#fff"/>${$('wires').innerHTML}${$('parts').innerHTML}${window.destchMarkSvg?.(a - m, b - m, w, h) || ''}<text x="${c + m - 10}" y="${d + m + 8}" font-size="12" text-anchor="end" fill="#53617a">Made with DESTCH Logic Simulator, destch.com</text></svg>`; sel = was; draw();
  const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); await im.decode(); const k = Math.min(3, 4000 / Math.max(w, h)), cv = document.createElement('canvas'); cv.width = w * k; cv.height = h * k; cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); cv.toBlob(x => give(x, fname() + '.png'));
}
function say(t) { const m = $('msg'); m.textContent = t; m.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => m.classList.remove('on'), 3000); }
function tab(t) { document.body.dataset.tab = t; document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === t)); look(); }
function go(p) { page = p; document.body.dataset.page = p; $('pgC').setAttribute('aria-pressed', p === 'circuit'); $('pgK').setAttribute('aria-pressed', p === 'kmap'); if (p === 'circuit') look(); else kmap(); }
function mode(m) { document.body.dataset.mode = m; $('mS').setAttribute('aria-pressed', m === 'student'); $('mP').setAttribute('aria-pressed', m === 'pro'); try { localStorage.setItem('destchLogicMode', m); } catch {} }
const on = (i, f) => $(i).addEventListener('click', f);
on('pgC', () => go('circuit')); on('pgK', () => go('kmap')); on('mS', () => mode('student')); on('mP', () => mode('pro')); on('bUndo', () => step(undo, redo)); on('bRedo', () => step(redo, undo)); on('bOut', () => zoom(.8)); on('bZin', () => zoom(1.25)); on('bFit', fit); on('bDel', remove); on('bCopy', copyPart); on('bIn', () => openBlock(part(sel.p).b)); on('bBack', () => { cur = ''; sel = null; done(1); fit(); });
on('bKill', () => { const b = cur; if ([pro.main, ...Object.values(pro.blocks)].some(c => c.parts.some(p => p.t === 'BLOCK' && p.b === b))) return say('This block is used in a circuit. Remove it there first.'); keep(); cur = ''; delete pro.blocks[b]; sel = null; done(1); blocksList(); fit(); say('Block deleted. Press Undo to get it back.'); });
on('bRun', () => { running = !running; $('bRun').textContent = running ? 'Pause clock' : 'Run clock'; }); on('bStep', () => { running = false; $('bRun').textContent = 'Run clock'; const c = sheet().parts.filter(p => p.t === 'CLK'); if (!c.length) return say('There is no clock in this circuit.'); const v = c[0].v ? 0 : 1; c.forEach(p => sim.set(p, v)); sim.settle(); paint(); }); on('bReset', () => { sheet().parts.forEach(p => { if ('v' in p) p.v = 0; }); build(1); paint(); say('All memory is 0 now.'); });
on('bTest', runTest); on('bFill', fillTest); $('tests').addEventListener('change', () => { pro.tests = $('tests').value; done(); });
on('bNew', () => { keep(); pro = { ...empty(), blocks: pro.blocks }; cur = ''; sel = null; $('tests').value = ''; $('tres').innerHTML = ''; done(1); blocksList(); go('circuit'); say(Object.keys(pro.blocks).length ? 'New sheet. Your blocks are still here.' : 'New sheet. Press Undo to go back.'); }); on('bSave', () => { $('dlg').showModal(); }); on('dx', () => $('dlg').close()); on('dJson', () => { $('dlg').close(); saveFile(); }); on('dPng', () => { $('dlg').close(); go('circuit'); picture(); });
on('bOpen', () => $('file').click()); $('file').addEventListener('change', async () => { const f = $('file').files[0]; $('file').value = ''; if (!f) return; let d = null; try { d = valid(JSON.parse(await f.text())); } catch {} if (!d) return say('This is not a logic project file.'); keep(); pro = d; cur = ''; sel = null; $('tests').value = d.tests; done(1); blocksList(); go('circuit'); fit(); });
on('bBlock', () => { const s = L.ports(sheet()); if (!s.i.length || !s.o.length) return say('A block needs at least one switch and one light.'); $('bname').value = cur || (pro.name === 'My logic' ? 'My block' : pro.name); $('berr').textContent = ''; $('bdlg').showModal(); }); on('bx', () => $('bdlg').close());
$('bform').addEventListener('submit', e => { e.preventDefault(); const n = $('bname').value.trim().slice(0, 24); if (!n) { $('berr').textContent = 'Please write a name.'; return; } if (sheet().parts.some(p => p.t === 'BLOCK' && L.uses(pro, p.b, n))) { $('berr').textContent = 'This circuit already uses a block with this name.'; return; } keep(); const c = L.copy(sheet()); c.parts.forEach(p => { if ('v' in p) p.v = 0; }); pro.blocks[n] = c; $('bdlg').close(); done(); blocksList(); say('Saved. Find it in "My blocks".'); if (innerWidth < 900) tab('parts'); });
$('pname').addEventListener('change', () => { keep(); pro.name = $('pname').value.trim().slice(0, 60) || 'My logic'; done(); }); document.querySelector('.tabs').addEventListener('click', e => { const t = e.target.closest('[data-t]')?.dataset.t; if (t) tab(t); });
$('ready').innerHTML = Object.keys(READY).map(n => `<button data-n="${esc(n)}">${esc(n)}</button>`).join(''); $('ready').addEventListener('click', e => { const n = e.target.dataset.n; if (n) load(n); });
new ResizeObserver(() => { const r = $('sheet').getBoundingClientRect(); if (r.width && !look.ok) { look.ok = 1; fit(); } else look(); }).observe($('sheet'));
window.sendInfo = () => { const c = sheet(); if (!c.parts.length) { say('The sheet is empty. Add a part first.'); return null; } const m = {}; for (const p of c.parts) { const n = p.t === 'BLOCK' ? 'Block ' + p.b : NICE[p.t]; m[n] = (m[n] || 0) + 1; } return { tool: 'Logic', title: pro.name, needs: ['Build it', 'FPGA or PCB', 'Check my logic', 'Other'], lines: ['Project: ' + pro.name, ...Object.keys(m).map(k => `${m[k]} x ${k}`)], hint: 'My logic project file is attached.', how: 'Your project file downloads now. Please add it to the email, then press Send.', file: saveFile }; };
window.logicTest = { get pro() { return pro; }, get sim() { return sim; }, get paths() { return paths; }, load, READY, valid, fromGroups, kmap, K: () => K, setK: k => { K = k; kmap(); }, add, join, pinAt, done, view: () => view };
home(); blocksList(); tab('sheet'); let m0 = 'student'; try { m0 = localStorage.getItem('destchLogicMode') || m0; } catch {} mode(m0);
try { const s = JSON.parse(localStorage.getItem('destchLogic')), d = s && valid(s.pro); if (d) { pro = d; cur = d.blocks[s.cur] ? s.cur : ''; } } catch {} $('tests').value = pro.tests || ''; K.f = [0, 0, 0, 0, 0, 1, 0, 1, 1, 1, 1, 1, 0, 1, 0, 1]; done(1); blocksList(); fit();
}
