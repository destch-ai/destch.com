/* DESTCH Circuit Simulator: the calculating part. Same method as SPICE: node voltages, Newton steps, trapezoidal time steps. Node 0 is ground. */
const SimCore = (() => {
  const KQ = 8.617333e-5, T0 = 300.15, exp = x => x > 80 ? Math.exp(80) * (x - 79) : Math.exp(x);
  const wave = (s, t) => {   // s: number or {shape, a: amplitude, o: offset, f: Hz, d: duty, td: delay}
    if (typeof s === 'number') return s; const ph = (t - (s.td || 0)) * s.f; if (ph < 0) return s.shape === 'sine' ? s.o : s.o - s.a; const p = ph - Math.floor(ph), e = Math.min(.002, (s.d || .5) / 4);
    if (s.shape === 'sine') return s.o + s.a * Math.sin(2 * Math.PI * ph); if (s.shape === 'triangle') return s.o + s.a * (p < .5 ? 4 * p - 1 : 3 - 4 * p); const d = s.d || .5;
    return s.o + s.a * (p < e ? 2 * p / e - 1 : p < d ? 1 : p < d + e ? 1 - 2 * (p - d) / e : -1);
  };
  const edges = s => typeof s === 'number' ? [] : s.shape === 'square' ? [0, Math.min(.002, (s.d || .5) / 4), s.d || .5, (s.d || .5) + Math.min(.002, (s.d || .5) / 4)] : s.shape === 'triangle' ? [0, .5] : [];
  const pnj = (v, old, vt, vc) => { if (v > vc && Math.abs(v - old) > 2 * vt) { if (old > 0) { const a = 1 + (v - old) / vt; return a > 0 ? old + vt * Math.log(a) : vc; } return v > 0 ? vt * Math.log(v / vt) : v; } return v; };
  /* Solve A x = z (dense, skips zeros). Complex: pass Ai, zi too */
  function lu(A, z, n) {
    for (let k = 0; k < n; k++) {
      let p = k, m = Math.abs(A[k][k]); for (let i = k + 1; i < n; i++) { const v = Math.abs(A[i][k]); if (v > m) { m = v; p = i; } } if (!(m > 1e-30)) return false;
      if (p !== k) { const r = A[p]; A[p] = A[k]; A[k] = r; const q = z[p]; z[p] = z[k]; z[k] = q; } const R = A[k], nz = []; for (let j = k + 1; j < n; j++) if (R[j] !== 0) nz.push(j);
      for (let i = k + 1; i < n; i++) { const Q = A[i]; if (Q[k] === 0) continue; const f = Q[k] / R[k]; for (let u = 0; u < nz.length; u++) Q[nz[u]] -= f * R[nz[u]]; z[i] -= f * z[k]; }
    }
    for (let i = n - 1; i >= 0; i--) { let s = z[i]; const R = A[i]; for (let j = i + 1; j < n; j++) if (R[j] !== 0) s -= R[j] * z[j]; z[i] = s / R[i]; } return true;
  }
  class Sim {
    constructor(els, nodes, opt = {}) {
      this.e = els; this.nn = nodes; let n = nodes; for (const e of els) if (e.t === 'V' || e.t === 'L') e.j = n++; this.n = n; this.T = (opt.temp ?? 27) + 273.15; this.opt = opt;
      this.A = Array.from({ length: n }, () => new Float64Array(n)); this.z = new Float64Array(n); this.x = new Float64Array(n); this.gmin = 1e-12; this.scale = 1;
      const t = this.T / T0, vt = this.vt = KQ * this.T;
      for (const e of els) {
        if (e.t === 'D' || e.t === 'Q') { const nn = e.n || 1, eg = e.eg || 1.11, xti = e.xti ?? 3; e.isT = e.is * Math.exp((t - 1) * eg / (nn * vt) + xti / nn * Math.log(t)); e.nvt = nn * vt; e.vc = e.nvt * Math.log(e.nvt / (Math.SQRT2 * e.isT)); if (e.t === 'Q') { const b = t ** (e.xtb || 0); e.bfT = e.bf * b; e.brT = (e.br || 1) * b; } }
        e.v = 0; e.v2 = 0; e.q ??= 0; e.i = 0; e.vo = 0;
      }
    }
    V(x, k) { return k ? x[k - 1] : 0; }
    G(a, b, g) { const A = this.A; if (a) { A[a - 1][a - 1] += g; if (b) { A[a - 1][b - 1] -= g; A[b - 1][a - 1] -= g; } } if (b) A[b - 1][b - 1] += g; }
    GM(a, b, c, d, g) { const A = this.A; if (a) { if (c) A[a - 1][c - 1] += g; if (d) A[a - 1][d - 1] -= g; } if (b) { if (c) A[b - 1][c - 1] -= g; if (d) A[b - 1][d - 1] += g; } }
    I(a, b, i) { if (a) this.z[a - 1] -= i; if (b) this.z[b - 1] += i; }
    br(a, b, j) { const A = this.A; if (a) { A[a - 1][j] += 1; A[j][a - 1] += 1; } if (b) { A[b - 1][j] -= 1; A[j][b - 1] -= 1; } }
    /* One linearised system around x. h = 0: steady state. ac: only small-signal slopes */
    load(x, t, h, trap) {
      for (const r of this.A) r.fill(0); this.z.fill(0); let lim = false; const V = k => this.V(x, k), S = this.scale; for (let i = 0; i < this.nn; i++) this.A[i][i] += this.gmin;
      for (const e of this.e) {
        switch (e.t) {
          case 'R': this.G(e.a, e.b, 1 / e.r); break;
          case 'C': if (h) { const g = (trap ? 2 : 1) * e.c / h; this.G(e.a, e.b, g); this.I(e.a, e.b, -(g * e.vo + (trap ? e.i : 0))); } break;
          case 'L': { this.br(e.a, e.b, e.j); this.A[e.j][e.j] -= 1e-6; if (h) { const k = (trap ? 2 : 1) * e.l / h; this.A[e.j][e.j] -= k; this.z[e.j] = -k * e.i - (trap ? e.vo : 0); } break; }
          case 'V': this.br(e.a, e.b, e.j); this.A[e.j][e.j] -= e.r || 0; this.z[e.j] += S * (h || this.tran ? wave(e.s, t) : typeof e.s === 'number' ? e.s : e.s.shape === 'sine' || !this.opt.start0 ? e.s.o : e.s.o); break;
          case 'D': {
            let v = V(e.a) - V(e.b); const w = v; if (e.bv && v < Math.min(0, -e.bv + 10 * e.nvt)) { const u = pnj(-(v + e.bv), -(e.v + e.bv), e.nvt, e.vc); v = -(u + e.bv); } else v = pnj(v, e.v, e.nvt, e.vc); if (Math.abs(v - w) > 1e-9 + 1e-6 * Math.abs(w)) lim = true; e.v = v;
            const a = e.isT * exp(v / e.nvt); let i = a - e.isT, g = a / e.nvt; if (e.bv) { const q = (e.ibv || .005) * exp(-(v + e.bv) / e.nvt); i -= q; g += q / e.nvt; } g += 1e-12; i += 1e-12 * v; this.G(e.a, e.b, g); this.I(e.a, e.b, i - g * v); e.id = i; break; }
          case 'Q': {
            const s = e.pnp ? -1 : 1, be = s * (V(e.b) - V(e.e)), bc = s * (V(e.b) - V(e.c)), vbe = pnj(be, e.v, e.nvt, e.vc), vbc = pnj(bc, e.v2, e.nvt, e.vc); if (Math.abs(vbe - be) + Math.abs(vbc - bc) > 1e-9 + 1e-6 * (Math.abs(be) + Math.abs(bc))) lim = true; e.v = vbe; e.v2 = vbc;
            const ef = e.isT * exp(vbe / e.nvt), er = e.isT * exp(vbc / e.nvt), f = ef - e.isT, r = er - e.isT, gf = ef / e.nvt + 1e-12, gr = er / e.nvt + 1e-12, k = e.vaf ? 1 - vbc / e.vaf : 1, kd = e.vaf ? -1 / e.vaf : 0, it = (f - r) * k;
            const ic = it - r / e.brT, ib = f / e.bfT + r / e.brT, gm = gf * k, go = -gr * k + (f - r) * kd - gr / e.brT, gpi = gf / e.bfT, gmu = gr / e.brT;
            this.GM(e.c, e.e, e.b, e.e, gm); this.GM(e.c, e.e, e.b, e.c, go); this.GM(e.b, e.e, e.b, e.e, gpi); this.GM(e.b, e.e, e.b, e.c, gmu); this.I(e.c, e.e, s * (ic - gm * vbe - go * vbc)); this.I(e.b, e.e, s * (ib - gpi * vbe - gmu * vbc)); e.ic = s * ic; e.ib = s * ib; break; }
          case 'M': {
            const s = e.p ? -1 : 1; let d = e.d, c = e.s; if (s * (V(d) - V(c)) < 0) { d = e.s; c = e.d; } let vgs = s * (V(e.g) - V(c)); const vds = s * (V(d) - V(c)), w = vgs, D = 1.5; if (d === e.d ? e.sw : !e.sw) { e.sw = d !== e.d; e.v = vgs; } if (vgs > e.v + D) vgs = e.v + D; if (vgs < e.v - D) vgs = e.v - D; if (Math.abs(w - vgs) > 1e-6) lim = true; e.v = vgs;
            const o = vgs - e.vto, l = 1 + (e.la || 0) * vds; let i = 0, gm = 0, gd = 0; if (o > 0) { if (vds < o) { i = e.k * (o - vds / 2) * vds * l; gm = e.k * vds * l; gd = e.k * (o - vds) * l + e.k * (o - vds / 2) * vds * (e.la || 0); } else { i = e.k / 2 * o * o * l; gm = e.k * o * l; gd = e.k / 2 * o * o * (e.la || 0); } }
            gd += 1e-12; this.G(d, c, gd); this.GM(d, c, e.g, c, gm); this.I(d, c, s * (i - gm * vgs - gd * vds)); e.id = (d === e.d ? 1 : -1) * s * i; break; }
          case 'OP': {
            const vd = V(e.p) - V(e.m), u = e.gm * vd / e.im, th = Math.tanh(u), g = e.gm * (1 - th * th) + e.gm * 1e-5, i = e.im * th + e.gm * 1e-5 * vd; this.GM(0, e.x, e.p, e.m, g); this.I(0, e.x, i - g * vd); this.G(e.x, 0, 1 / e.rx);
            const hi = V(e.vp) - e.dh, lo = V(e.vn) + e.dl, X = V(e.x), gc = .1; if (hi <= lo) this.G(e.x, 0, gc); else if (X > hi) { this.GM(e.x, 0, e.x, e.vp, gc); this.I(e.x, 0, gc * e.dh); } else if (X < lo) { this.GM(e.x, 0, e.x, e.vn, gc); this.I(e.x, 0, -gc * e.dl); }
            const go = 1 / 50, io = (X - V(e.o)) * go; this.GM(io > 0 ? e.vp : e.vn, e.o, e.x, e.o, go); this.G(e.vp, e.vn, 1 / 2e4); e.io = io; break; }
          case 'T': { if (e.q) { this.GM(e.vcc, e.o, e.vcc, e.o, .05); this.I(e.vcc, e.o, -.05 * 1.3); } else this.G(e.o, e.g, .1); this.G(e.dis, e.g, e.q ? 1e-9 : 1 / 12); this.G(e.vcc, e.g, 1 / 3e3); break; }
          case 'REG': { const vi = V(e.in) - V(e.g), vo = V(e.o) - V(e.g), drop = vi - e.dr < e.vs, g = 20; let i = g * ((drop ? vi - e.dr : e.vs) - vo); if (i < 0) { this.G(e.o, e.g, 1e-6); i = 0; } else if (i > e.il) { this.I(e.in, e.o, e.il); this.GM(e.in, e.o, e.in, e.o, 1e-3); i = e.il; } else if (drop) { this.GM(e.in, e.o, e.in, e.o, g); this.I(e.in, e.o, -g * e.dr); } else { this.GM(e.in, e.o, e.g, e.o, g); this.I(e.in, e.o, g * e.vs); } this.G(e.in, e.g, 1 / 2e3); e.io = i; break; }
        }
      }
      return lim;
    }
    newton(x, t, h, trap, max) {
      const n = this.n; for (let k = 0; k < max; k++) {
        const lim = this.load(x, t, h, trap), A = this.A, z = this.z; if (!lu(A, z, n)) return 0; let ok = !lim, big = 0;
        for (let i = 0; i < n; i++) { const d = Math.abs(z[i] - x[i]); if (!(d < 1e12)) return 0; if (d > 1e-4 * Math.max(Math.abs(z[i]), Math.abs(x[i])) + (i < this.nn ? 1e-6 : 1e-9)) ok = false; if (i < this.nn && d > big) big = d; }
        const f = k > 12 && big > 1 ? Math.max(.1, 1 / big) : 1; for (let i = 0; i < n; i++) x[i] += f * (z[i] - x[i]); if (ok && f === 1 && k) return k + 1;
      } return 0;
    }
    flip() { let ch = false; for (const e of this.e) if (e.t === 'T') { const V = k => this.V(this.x, k), g = V(e.g); let q = e.q; if (V(e.tr) < V(e.hf)) q = 1; else if (V(e.th) > V(e.ct)) q = 0; if (e.rs && V(e.rs) - g < .7) q = 0; if (q !== e.q) { e.nq = q; ch = true; } else e.nq = q; } return ch; }
    apply() { for (const e of this.e) if (e.t === 'T') e.q = e.nq; }
    op() {
      this.tran = false; const go = () => { const x = this.x, keep = () => { this.e.forEach(e => { e.v = e.v2 = 0; }); x.fill(0); };
        if (this.newton(x, 0, 0, 0, 120)) return true; keep(); let ok = true; for (let g = 1e-2; g > 1e-13; g /= 10) { this.gmin = g; if (!this.newton(x, 0, 0, 0, 100)) { ok = false; break; } } this.gmin = 1e-12; if (ok && this.newton(x, 0, 0, 0, 100)) return true;
        keep(); ok = true; for (let s = .02; s < 1.0001; s += .02) { this.scale = Math.min(1, s); if (!this.newton(x, 0, 0, 0, 100)) { ok = false; break; } } this.scale = 1; return ok && !!this.newton(x, 0, 0, 0, 100); };
      for (let k = 0; k < 12; k++) { if (!go()) return false; if (!this.flip()) { this.osc = false; this.commit(0); return true; } this.apply(); } this.osc = true; this.commit(0); return true;
    }
    commit(h, trap) { const V = k => this.V(this.x, k); for (const e of this.e) { if (e.t === 'C') { const v = V(e.a) - V(e.b); e.i = h ? trap ? 2 * e.c / h * (v - e.vo) - e.i : e.c / h * (v - e.vo) : 0; e.vo = v; } else if (e.t === 'L') { e.i = this.x[e.j]; e.vo = V(e.a) - V(e.b); } } }
    /* Current through a part, from its first pin to the second */
    cur(e) { const V = k => this.V(this.x, k); return e.t === 'R' ? (V(e.a) - V(e.b)) / e.r : e.t === 'C' ? e.i : e.t === 'L' || e.t === 'V' ? this.x[e.j] : e.t === 'D' ? e.id : e.t === 'Q' ? e.ic : e.t === 'M' ? e.id : 0; }
    /* Graph over time. rec(t) is called at every good step */
    run(end, rec, o = {}) {
      this.tran = true; const n = this.n, hmax = o.hmax || end / 1000, x0 = new Float64Array(n), xp = new Float64Array(n); let t = 0, h = Math.min(hmax / 100, end / 1e5), hp = 0, be = 2, steps = 0, first = true; const t1 = Date.now(), lim = o.ms || 9000, hmin = end * 1e-12;
      if (o.zero) { this.x.fill(0); for (const e of this.e) { e.vo = 0; e.i = 0; e.v = e.v2 = 0; if (e.t === 'T') e.q = 0; } h = end / 1e7; }
      const E = []; for (const e of this.e) if (e.t === 'V' && typeof e.s !== 'number') E.push([e.s, edges(e.s)]); const nextE = t => { let b = end; for (const [s, l] of E) { const p = (t - (s.td || 0)) * s.f, c = Math.floor(p + 1e-9); for (let k = 0; k < 2; k++) for (const q of l) { const u = (c + k + q) / s.f + (s.td || 0); if (u > t + 1e-9 / s.f && u < b) b = u; } } return b; };
      const cs = this.e.filter(e => e.t === 'C' || e.t === 'L'); if (!o.zero) rec(0);
      while (t < end * (1 - 1e-12)) {
        if (++steps % 256 === 0 && Date.now() - t1 > lim) return { t, slow: true, steps }; const b = nextE(t); let hit = false; if (t + h >= b * (1 - 1e-12) || b - t - h < h * .1) { h = b - t; hit = true; }
        x0.set(this.x); const trap = !be, sv = this.e.map(e => [e.v, e.v2]), k = hp ? h / hp : 0; for (let i = 0; i < n; i++) if (hp && !be) this.x[i] += (x0[i] - xp[i]) * k; const pred = Float64Array.from(this.x);
        const it = this.newton(this.x, t + h, h, trap, 40); let bad = !it, err = 0;
        if (!bad && hp && !be) for (const e of cs) { const a = e.t === 'C' ? this.V(this.x, e.a) - this.V(this.x, e.b) : this.x[e.j], p = e.t === 'C' ? this.V(pred, e.a) - this.V(pred, e.b) : pred[e.j]; err = Math.max(err, Math.abs(a - p) / ((e.t === 'C' ? 2e-3 : 1e-5) + .004 * Math.abs(a))); }
        const ch = !bad && this.flip(); if (!bad && (err > 8 && h > hmin * 100 || ch && h > Math.max(end * 2e-7, hmin))) bad = true;
        if (bad) { this.x.set(x0); this.e.forEach((e, i) => { [e.v, e.v2] = sv[i]; }); h /= ch ? 4 : 5; if (h < hmin) return { t, fail: true, steps }; if (!it) be = Math.max(be, 1); continue; }
        this.commit(h, trap); xp.set(x0); hp = h; t = hit ? b : t + h; if (ch) { this.apply(); be = 2; hp = 0; h = Math.min(h, end * 1e-6); rec(t); continue; } if (first && o.zero) { first = false; } rec(t);
        if (be) be--; if (hit && b < end) { be = 2; hp = 0; h = Math.min(hmax / 50, h); continue; } const g = err ? Math.min(2, Math.max(.4, 1.6 / Math.sqrt(err + .2))) : 2; h = Math.min(hmax, h * (it > 15 ? .5 : g));
      } return { t, steps };
    }
    /* Small signal answer at one frequency. src: the V element that gives 1 volt */
    ac(f, src) {
      if (!this.Gac) { this.load(Float64Array.from(this.x), 0, 0, 0); this.load(Float64Array.from(this.x), 0, 0, 0); this.Gac = this.A.map(r => Float64Array.from(r)); } const n = this.n, w = 2 * Math.PI * f, A = Array.from({ length: 2 * n }, (_, i) => { const r = new Float64Array(2 * n), g = this.Gac[i % n]; r.set(g, i < n ? 0 : n); return r; }), z = new Float64Array(2 * n);
      const im = (i, j, v) => { A[i][j + n] -= v; A[i + n][j] += v; }; for (const e of this.e) { if (e.t === 'C') { const y = w * e.c, a = e.a - 1, b = e.b - 1; if (a >= 0) { im(a, a, y); if (b >= 0) { im(a, b, -y); im(b, a, -y); } } if (b >= 0) im(b, b, y); } if (e.t === 'L') im(e.j, e.j, -w * e.l); } z[src.j] = 1;
      if (!lu(A, z, 2 * n)) return null; return { re: k => k ? z[k - 1] : 0, im: k => k ? z[k - 1 + n] : 0 };
    }
  }
  return { Sim, wave, lu };
})();
if (typeof module !== 'undefined') module.exports = SimCore;
