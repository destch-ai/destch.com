/* DESTCH Logic Simulator: the calculating part. Signals: 0, 1, 2 = not known. */
const LogicCore = (() => {
  const X = 2, not = a => a === X ? X : 1 - a;
  const and = a => { let r = 1; for (const v of a) { if (v === 0) return 0; if (v === X) r = X; } return r; };
  const or = a => { let r = 0; for (const v of a) { if (v === 1) return 1; if (v === X) r = X; } return r; };
  const xor = a => { let r = 0; for (const v of a) { if (v === X) return X; r ^= v; } return r; };
  const up = (s, c) => { const e = s.c === 0 && c === 1; s.c = c; return e; };
  const q = v => [v, not(v)];
  /* name, inputs, outputs, calculation (i = inputs, s = memory) */
  const P = {
    AND: { g: 1, f: i => [and(i)] }, OR: { g: 1, f: i => [or(i)] }, XOR: { g: 1, f: i => [xor(i)] }, NAND: { g: 1, f: i => [not(and(i))] }, NOR: { g: 1, f: i => [not(or(i))] }, XNOR: { g: 1, f: i => [not(xor(i))] },
    NOT: { one: 1, f: i => [not(i[0])] }, BUF: { one: 1, f: i => [i[0]] },
    HI: { src: 1, f: () => [1] }, LO: { src: 1, f: () => [0] }, IN: { src: 1 }, BTN: { src: 1 }, CLK: { src: 1 }, OUT: { sink: 1, i: ['i0'] }, HEX: { sink: 1, i: ['8', '4', '2', '1'] }, SEG7: { sink: 1, i: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] },
    SR: { i: ['S', 'R'], o: ['Q', 'Q̅'], mem: 1, init: () => ({ v: 0 }), f: (i, s) => { if (i[0] === 1 && i[1] === 1) s.v = X; else if (i[0] === 1) s.v = 1; else if (i[1] === 1) s.v = 0; else if (i[0] === X || i[1] === X) s.v = X; return q(s.v); } },
    DFF: { i: ['D', 'CLK', 'R'], o: ['Q', 'Q̅'], def: { R: 0 }, mem: 1, init: () => ({ v: 0, c: X }), f: (i, s) => { if (up(s, i[1])) s.v = i[0]; if (i[2] === 1) s.v = 0; return q(s.v); } },
    TFF: { i: ['T', 'CLK', 'R'], o: ['Q', 'Q̅'], def: { R: 0, T: 1 }, mem: 1, init: () => ({ v: 0, c: X }), f: (i, s) => { if (up(s, i[1])) s.v = xor([s.v, i[0]]); if (i[2] === 1) s.v = 0; return q(s.v); } },
    JK: { i: ['J', 'CLK', 'K', 'R'], o: ['Q', 'Q̅'], def: { R: 0 }, mem: 1, init: () => ({ v: 0, c: X }), f: (i, s) => { if (up(s, i[1])) s.v = or([and([i[0], not(s.v)]), and([not(i[2]), s.v])]); if (i[3] === 1) s.v = 0; return q(s.v); } },
    MUX: { i: ['A', 'B', 'S'], o: ['Y'], f: i => [i[2] === X ? (i[0] === i[1] ? i[0] : X) : i[2] ? i[1] : i[0]] },
    CNT: { i: ['CLK', 'EN', 'R'], o: ['8', '4', '2', '1'], def: { R: 0, EN: 1 }, mem: 1, init: () => ({ v: 0, c: X }), f: (i, s) => { if (up(s, i[0]) && i[1] === 1) s.v = (s.v + 1) & 15; if (i[2] === 1) s.v = 0; return [8, 4, 2, 1].map(b => s.v & b ? 1 : 0); } },
    REG: { i: ['D8', 'D4', 'D2', 'D1', 'CLK', 'LD', 'R'], o: ['8', '4', '2', '1'], def: { LD: 1, R: 0 }, mem: 1, init: () => ({ v: [0, 0, 0, 0], c: X }), f: (i, s) => { if (up(s, i[4]) && i[5] === 1) s.v = i.slice(0, 4); if (i[6] === 1) s.v = [0, 0, 0, 0]; return s.v; } }
  };
  const byPlace = (a, b) => a.y - b.y || a.x - b.x || a.id - b.id;
  const ports = c => ({ i: c.parts.filter(p => p.t === 'IN' || p.t === 'BTN' || p.t === 'CLK').sort(byPlace), o: c.parts.filter(p => p.t === 'OUT').sort(byPlace) });
  /* The pins of a part: [{k: key, n: name, o: is an output}] */
  function pins(p, pro) {
    if (p.t === 'BLOCK') { const b = pro.blocks[p.b]; if (!b) return []; const s = ports(b); return [...s.i.map(x => ({ k: 'p' + x.id, n: x.label })), ...s.o.map(x => ({ k: 'p' + x.id, n: x.label, o: 1 }))]; }
    const d = P[p.t]; if (!d) return [];
    if (d.src) return [{ k: 'o0', n: '', o: 1 }]; if (d.one) return [{ k: 'i0', n: '' }, { k: 'o0', n: '', o: 1 }];
    if (d.g) return [...Array.from({ length: p.n || 2 }, (_, i) => ({ k: 'i' + i, n: '' })), { k: 'o0', n: '', o: 1 }];
    return [...d.i.map(n => ({ k: d.sink && p.t === 'OUT' ? 'i0' : 'i' + n, n: p.t === 'OUT' ? '' : n })), ...(d.o || []).map(n => ({ k: 'o' + n, n, o: 1 }))];
  }
  const uses = (pro, name, want, seen = new Set()) => { if (name === want) return true; if (seen.has(name)) return false; seen.add(name); return (pro.blocks[name]?.parts || []).some(p => p.t === 'BLOCK' && uses(pro, p.b, want, seen)); };

  class Sim {
    /* root: a circuit. Blocks inside blocks are opened until only basic parts are left. */
    constructor(root, pro, old) {
      const par = [], id = new Map(), nodes = [], find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
      const net = k => { let n = id.get(k); if (n === undefined) { n = par.length; par.push(n); id.set(k, n); } return n; };
      const walk = (c, path, depth, top) => {
        if (depth > 40 || nodes.length > 200000) throw new Error('too deep');
        for (const p of c.parts) {
          const ps = pins(p, pro), at = path + p.id + ':';
          for (const s of ps) net(at + s.k);
          if (p.t === 'BLOCK') { const b = pro.blocks[p.b]; if (!b) continue; const s = ports(b); walk(b, path + p.id + '/', depth + 1, 0); for (const x of s.i) par[find(net(at + 'p' + x.id))] = find(net(path + p.id + '/' + x.id + ':o0')); for (const x of s.o) par[find(net(at + 'p' + x.id))] = find(net(path + p.id + '/' + x.id + ':i0')); continue; }
          const d = P[p.t]; if (!d || d.sink) continue; if (!top && (p.t === 'IN' || p.t === 'BTN' || p.t === 'CLK')) continue;
          nodes.push({ t: p.t, d, path: path + p.id, part: top ? p : null, ik: ps.filter(s => !s.o), ok: ps.filter(s => s.o), at });
        }
        for (const w of c.wires) par[find(net(path + w.a[0] + ':' + w.a[1]))] = find(net(path + w.b[0] + ':' + w.b[1]));
      };
      walk(root, '', 0, 1);
      const num = new Map(); this.netOf = k => { const n = id.get(k); if (n === undefined) return -1; const r = find(n); if (!num.has(r)) num.set(r, num.size); return num.get(r); };
      this.driver = new Map(); this.clash = new Set(); this.nodes = nodes; this.byPart = new Map();
      for (const n of nodes) {
        n.i = n.ik.map(s => this.netOf(n.at + s.k)); n.o = n.ok.map(s => this.netOf(n.at + s.k)); n.s = old?.get(n.path + n.t) || n.d.init?.() || {};
        for (const o of n.o) { if (this.driver.has(o)) this.clash.add(o); this.driver.set(o, n); } if (n.part) this.byPart.set(n.part.id, n);
      }
      for (const n of nodes) n.def = n.ik.map((s, j) => n.d.def && s.n in n.d.def && !this.driver.has(n.i[j]) ? n.d.def[s.n] : -1);
      for (const k of id.keys()) this.netOf(k);
      this.val = new Uint8Array(num.size).fill(X); this.fan = Array.from({ length: num.size }, () => []); nodes.forEach((n, j) => { for (const i of n.i) this.fan[i].push(j); });
      this.dirty = new Set(nodes.keys()); const lp = this.loop(); this.mem = nodes.some(n => n.d.mem) || lp; this.stable = true;
    }
    /* Power on: a wire loop starts at 0, like a real relay or latch that was off */
    start() {
      this.settle(); if (!this.loops) return this.stable; let did = 0;
      for (const j of this.loops) for (const o of this.nodes[j].o) if (this.val[o] === X && !this.clash.has(o)) { this.val[o] = 0; for (const f of this.fan[o]) this.dirty.add(f); did = 1; if (!this.settle()) return false; }
      if (did) { this.dirty = new Set(this.nodes.keys()); this.settle(); } return this.stable;
    }
    memory() { const m = new Map(); for (const n of this.nodes) if (n.d.mem) m.set(n.path + n.t, n.s); return m; }
    loop() {   // wires that go back to the start also make a memory
      const deg = this.nodes.map(n => n.i.filter(i => this.driver.has(i)).length), ind = new Map(this.nodes.map((n, j) => [n, j])), st = []; deg.forEach((d, j) => { if (!d) st.push(j); }); let seen = 0;
      while (st.length) { const j = st.pop(); seen++; for (const o of this.nodes[j].o) for (const f of this.fan[o]) if (this.driver.get(o) === this.nodes[j] && --deg[f] === 0) st.push(f); } if (seen === this.nodes.length) return false; this.loops = []; deg.forEach((d, j) => { if (d > 0) this.loops.push(j); }); return true;
    }
    settle() {
      const lim = this.nodes.length * 2 + 200; let r = 0;
      while (this.dirty.size && r++ < lim) {
        const now = this.dirty, ch = []; this.dirty = new Set();
        for (const j of now) { const n = this.nodes[j], out = n.part && !n.d.f ? [n.part.v ? 1 : 0] : n.d.f(n.i.map((i, k) => n.def[k] >= 0 ? n.def[k] : this.val[i]), n.s); for (let k = 0; k < n.o.length; k++) ch.push(n.o[k], this.clash.has(n.o[k]) ? X : out[k]); }
        for (let k = 0; k < ch.length; k += 2) if (this.val[ch[k]] !== ch[k + 1]) { this.val[ch[k]] = ch[k + 1]; for (const f of this.fan[ch[k]]) this.dirty.add(f); }
      }
      this.stable = !this.dirty.size; this.rounds = r; return this.stable;
    }
    set(part, v) { part.v = v; const j = this.nodes.indexOf(this.byPart.get(part.id)); if (j >= 0) this.dirty.add(j); }
    read(id, k) { const n = this.netOf(id + ':' + k); return n < 0 ? X : this.val[n]; }
  }
  const copy = o => JSON.parse(JSON.stringify(o));
  /* All input combinations of a circuit without memory */
  function table(c, pro, max = 10) {
    c = copy(c); const s = ports(c), n = s.i.length; if (!n || !s.o.length || n > max) return null; for (const p of s.i) p.v = 0; const sim = new Sim(c, pro); if (sim.mem) return { mem: 1 }; const rows = [];
    for (let m = 0; m < 1 << n; m++) { const a = s.i.map((_, j) => m >> (n - 1 - j) & 1); s.i.forEach((p, j) => { if (p.v !== a[j] || !m) sim.set(p, a[j]); }); sim.settle(); rows.push([a, s.o.map(p => sim.read(p.id, 'i0'))]); }
    return { i: s.i.map(p => p.label), o: s.o.map(p => p.label), rows };
  }
  /* Automatic test. First line: names with | between inputs and outputs. C = one clock pulse, x = does not matter */
  function test(c, pro, text) {
    c = copy(c); const L = text.split('\n').map(l => l.replace(/#.*/, '').trim()).filter(Boolean); if (L.length < 2) return { err: 'Write the names in the first line, then one line for every test.' };
    const cut = l => { const h = l.split('|'); return h.length === 2 ? h.map(x => x.trim().split(/[\s,]+/).filter(Boolean)) : null; }, H = cut(L[0]); if (!H) return { err: 'The first line needs a | between inputs and outputs, like: A B | Y' };
    const s = ports(c), find = (a, n) => a.find(p => p.label.toLowerCase() === n.toLowerCase()), I = H[0].map(n => find(s.i, n)), O = H[1].map(n => find(s.o, n)); const bad = [...H[0].filter((_, j) => !I[j]), ...H[1].filter((_, j) => !O[j])]; if (bad.length) return { err: 'This name is not in the circuit: ' + bad.join(', ') };
    for (const p of s.i) p.v = 0; const sim = new Sim(c, pro); sim.start(); const rows = []; let last = null;
    for (let k = 1; k < L.length; k++) {
      let r = cut(L[k]); if (r && r[0].length === 1 && I.length > 1) r[0] = [...r[0][0]]; if (r && r[1].length === 1 && O.length > 1) r[1] = [...r[1][0]];
      if (!r || r[0].length !== I.length || r[1].length !== O.length || ![...r[0], ...r[1]].every(v => /^[01xXcC]$/.test(v)) || r[1].some(v => /c/i.test(v))) return { err: `Line ${k + 1} is not correct: ${L[k]}` };
      const now = r[0].join(''), many = last && [...now].filter((v, j) => v !== last[j] && !/[xc]/i.test(v + last[j])).length > 1; last = now; const clk = []; r[0].forEach((v, j) => { if (/c/i.test(v)) { clk.push(I[j]); sim.set(I[j], 0); } else if (!/x/i.test(v)) sim.set(I[j], +v); }); let ok = sim.settle();
      if (clk.length) { clk.forEach(p => sim.set(p, 1)); ok = sim.settle() && ok; clk.forEach(p => sim.set(p, 0)); ok = sim.settle() && ok; }
      const got = O.map(p => sim.read(p.id, 'i0')); rows.push({ many: sim.mem && many, i: r[0], e: r[1], g: got, ok: ok && r[1].every((v, j) => /x/i.test(v) || +v === got[j]) });
    }
    return { i: H[0], o: H[1], rows, pass: rows.filter(r => r.ok).length };
  }

  /* ---------- K-map: the shortest formula ---------- */
  const bits = n => { let c = 0; while (n) { n &= n - 1; c++; } return c; };
  /* f: array of 0, 1, 2 (2 = does not matter). Returns groups {v: value, m: free inputs, c: covered cells} */
  function minimize(f, n, want = 1) {
    const on = [], all = []; f.forEach((v, i) => { if (v === want) on.push(i); if (v === want || v === 2) all.push(i); }); if (!on.length) return { groups: [], primes: [], on };
    let cur = new Map(all.map(i => [i + ',0', { v: i, m: 0 }])); const primes = [];
    while (cur.size) { const nx = new Map(), used = new Set(), a = [...cur.values()]; for (const t of a) for (let b = 1; b < 1 << n; b <<= 1) if (!(t.m & b)) { const o = { v: t.v ^ b, m: t.m }; if (cur.has(o.v + ',' + o.m)) { used.add(t.v + ',' + t.m); const r = { v: t.v & ~b, m: t.m | b }; nx.set(r.v + ',' + r.m, r); } } for (const [k, t] of cur) if (!used.has(k)) primes.push(t); cur = nx; }
    for (const p of primes) { p.c = []; for (let i = 0; i < 1 << n; i++) if ((i & ~p.m) === p.v) p.c.push(i); p.lit = n - bits(p.m); }
    const P2 = primes.filter(p => p.c.some(i => f[i] === want)).sort((a, b) => a.lit - b.lit || a.v - b.v);
    for (const i of on) { const h = P2.filter(p => p.c.includes(i)); if (h.length === 1) { h[0].must = 1; (h[0].only ??= []).push(i); } }
    // Find the smallest set exactly: fewest groups, then fewest letters
    const start = P2.filter(p => p.must), cov = new Set(start.flatMap(p => p.c)); let best = null, bc = [1e9, 1e9]; const cost = a => [a.length, a.reduce((s, p) => s + p.lit, 0)], less = (a, b) => a[0] < b[0] || a[0] === b[0] && a[1] < b[1];
    (function go(a, done) { const c = cost(a); if (!less(c, bc)) return; const left = on.filter(i => !done.has(i)); if (!left.length) { best = a; bc = c; return; } let pick = null; for (const i of left) { const h = P2.filter(p => p.c.includes(i)); if (!pick || h.length < pick.length) pick = h; } for (const p of pick) go([...a, p], new Set([...done, ...p.c])); })(start, cov);
    return { groups: best, primes: P2, on };
  }
  const term = (g, names, pos) => { const n = names.length, a = []; for (let j = 0; j < n; j++) { const b = 1 << (n - 1 - j); if (!(g.m & b)) a.push([names[j], !!(g.v & b) === !pos]); } return a; };   // [name, is it direct]
  const show = (gs, names, pos) => { if (!gs.length) return pos ? '1' : '0'; const t = gs.map(g => term(g, names, pos)); if (t.some(x => !x.length)) return pos ? '0' : '1'; const l = x => x[0] + (x[1] ? '' : "'"); return pos ? (t.map(x => x.length > 1 ? '(' + x.map(l).join(' + ') + ')' : t.length > 1 ? '(' + l(x[0]) + ')' : l(x[0])).join('')) : t.map(x => x.map(l).join('')).join(' + '); };
  /* Read a formula: A'B + C, A & !B, (A+B)(C+D), A xor B */
  function parse(txt) {
    const s = txt.replace(/^[^=]*=/, m => /^\s*[A-Za-z]\w*\s*=$/.test(m) ? '' : m).replace(/\bxnor\b/gi, '⊙').replace(/\bxor\b/gi, '^').replace(/\bnot\b/gi, '!').replace(/\band\b/gi, '&').replace(/\bor\b/gi, '+').replace(/⊕/g, '^').replace(/[·.*]/g, '&').replace(/\|\|?/g, '+').replace(/&&/g, '&').replace(/[~¬]/g, '!').replace(/[’`]/g, "'"); let i = 0; const names = new Set();
    const sp = () => { while (/\s/.test(s[i] || '')) i++; }, fail = m => { throw new Error(m); };
    const atom = () => { sp(); const c = s[i]; if (c === undefined) fail('The formula stops too early.'); if (c === '!') { i++; const a = atom(); return v => 1 - a(v); } let r; if (c === '(') { i++; r = sum(); sp(); if (s[i++] !== ')') fail('A ) is missing.'); } else if (c === '0' || c === '1') { i++; r = () => +c; } else if (/[A-Za-z]/.test(c)) { i++; const n = c.toUpperCase(); names.add(n); r = v => v[n]; } else fail('I do not understand "' + c + '".'); for (sp(); s[i] === "'"; sp()) { i++; const a = r; r = v => 1 - a(v); } return r; };
    const prod = () => { let a = atom(); for (;;) { sp(); if (s[i] === '&') i++; else if (!/[A-Za-z0-1(!]/.test(s[i] || '')) return a; const x = a, y = atom(); a = v => x(v) & y(v); } };
    const ex = () => { let a = prod(); for (;;) { sp(); const c = s[i]; if (c !== '^' && c !== '⊙') return a; i++; const x = a, y = prod(); a = c === '^' ? v => x(v) ^ y(v) : v => 1 - (x(v) ^ y(v)); } };
    const sum = () => { let a = ex(); for (;;) { sp(); if (s[i] !== '+') return a; i++; const x = a, y = ex(); a = v => x(v) | y(v); } };
    if (!s.trim()) fail('Write a formula first.'); const f = sum(); sp(); if (i < s.length) fail('I do not understand "' + s.slice(i, i + 5) + '".'); return { names: [...names].sort(), f };
  }
  return { P, X, pins, ports, uses, Sim, table, test, minimize, term, show, parse, copy };
})();
if (typeof module !== 'undefined') module.exports = LogicCore;
