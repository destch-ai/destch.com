/* DESTCH Gerber Viewer: everything runs in the browser, no file is sent anywhere. */
{
const { pcbStackup, wtg, gerberToSvg, unzipSync } = window.GerberLib, $ = id => document.getElementById(id);
const COLORS = { Green: ['#0b6b3a', '#fff'], Blue: ['#1450a8', '#fff'], Red: ['#b3201b', '#fff'], Black: ['#1b1e22', '#fff'], White: ['#f3f5f7', '#1b1e22'], Purple: ['#5b2a8c', '#fff'], Yellow: ['#d9a90f', '#1b1e22'] };
const NAME = { copper: 'copper', soldermask: 'solder mask', silkscreen: 'text (silkscreen)', solderpaste: 'solder paste', drill: 'Drill holes', outline: 'Board edge', drawing: 'Drawing' }, SIDE = { top: 'Front ', bottom: 'Back ', inner: 'Inner ', all: '' };
const LC = { 'top copper': '#e0452f', 'bottom copper': '#3f7be0', 'inner copper': '#d9a62e', 'top soldermask': '#b24fd0', 'bottom soldermask': '#1fb5c4', 'top silkscreen': '#f2f4f7', 'bottom silkscreen': '#f0e68c', 'top solderpaste': '#9aa4b2', 'bottom solderpaste': '#6d7a8c', 'all drill': '#ffb347', 'all outline': '#ffe14a' };
let files = [], stack = null, colour = 'Green', mode = 'top', box = false, name = '', pos = { x: 0, y: 0, z: 1 }, base = [1, 1], busy = 0;
const say = t => { const m = $('msg'); m.textContent = t; m.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => m.classList.remove('on'), 4000); };
const num = (v, d = 2) => v.toLocaleString('en', { maximumFractionDigits: d });

async function take(list) {
  const got = []; let big = 0;
  for (const f of list) {
    if (f.size > 6e7) { say('This file is too big.'); return; }
    const b = new Uint8Array(await f.arrayBuffer());
    if (b[0] === 0x50 && b[1] === 0x4b) { try { const z = unzipSync(b, { filter: e => { big += e.originalSize; return big < 2e8 && !/(^|\/)(__MACOSX|\.)/.test(e.name) && !e.name.endsWith('/'); } }); for (const k in z) got.push([k.split('/').pop(), z[k]]); } catch { say('The zip file could not open.'); return; } }
    else got.push([f.name, b]);
  }
  const text = got.filter(g => g[1].length && g[1].length < 6e7).map(g => [g[0], new TextDecoder().decode(g[1])]).filter(g => !g[1].slice(0, 2000).includes('\0') && (/%FS|%MO(MM|IN)|%ADD|G04|D0?[123]\*/.test(g[1].slice(0, 20000)) || /(^|\n)\s*(M48|%)\s*[\r\n]/.test(g[1].slice(0, 5000)) && /(^|\n)T\d/.test(g[1])));
  if (!text.length) return say('No Gerber files found. Please choose the Gerber zip.');
  await open(text, list.length === 1 ? list[0].name : text.length + ' files');
}
function kinds(list) {      // which file is which layer: from the file's own label first, then from its name
  const w = wtg(list.map(f => f[0]));
  return list.map(([filename, gerber]) => {
    let { type, side } = w[filename] || {}; const a = gerber.slice(0, 6000).match(/TF\.FileFunction,([^*]+)\*/);
    if (a) { const p = a[1].split(','), s = /Top/i.test(a[1]) ? 'top' : /Bot/i.test(a[1]) ? 'bottom' : /Inr/i.test(a[1]) ? 'inner' : 'all'; const t = { Copper: 'copper', Soldermask: 'soldermask', Legend: 'silkscreen', Paste: 'solderpaste', Profile: 'outline', Plated: 'drill', NonPlated: 'drill' }[p[0]]; if (t) { type = t; side = t === 'outline' || t === 'drill' ? 'all' : s; } }
    if (!type && /(^|\n)\s*M48/.test(gerber.slice(0, 3000))) { type = 'drill'; side = 'all'; }
    return { filename, gerber, type: type || null, side: side || null };
  });
}
async function open(list, title) {
  if (busy) return; busy = 1; say('Opening…'); await new Promise(r => setTimeout(r, 30));
  try {
    const all = kinds(list), good = []; let bad = 0;
    for (const f of all) { const ok = await new Promise(r => { let done = 0; const end = v => { if (!done) { done = 1; r(v); } }; try { const c = gerberToSvg(f.gerber, { id: 'x' }, e => end(!e)); c.on?.('error', () => end(false)); } catch { end(false); } setTimeout(() => end(false), 20000); }); ok ? good.push(f) : bad++; }
    if (!good.length) throw new Error('none');
    files = good; name = title; box = false; $('bBox').setAttribute('aria-pressed', false); await make(); $('drop').hidden = true; for (const i of ['bar', 'col', 'lay']) $(i).hidden = false; $('bShot').disabled = false;
    mode = good.some(f => f.type === 'copper' || f.type === 'soldermask') ? (good.some(f => f.side === 'top') ? 'top' : 'bottom') : 'layers'; info(); list = null; layers(); draw(1);
    say(bad ? bad + ' file(s) could not be read.' : 'Ready.');
  } catch (e) { console.warn(e); say('These files could not open. Please check that they are Gerber files.'); } finally { busy = 0; }
}
async function make() {
  const c = COLORS[colour]; stack = await pcbStackup(files.map(f => ({ filename: f.filename, gerber: f.gerber, type: f.type, side: f.side })), { id: 'pcb', outlineGapFill: 0.02, useOutline: !box, color: { fr4: '#8a7a4a', cu: '#c9a24a', cf: '#e3c26a', sm: c[0] + 'd9', ss: c[1], sp: '#aab2bb', out: '#000' } });
}
const mm = (v, u) => u === 'in' ? v * 25.4 : v, unitOf = () => stack.top.units || stack.bottom.units || 'mm';
function info() {
  const t = stack.top.width ? stack.top : stack.bottom, w = mm(t.width, t.units), h = mm(t.height, t.units); $('name').textContent = name;
  const cu = files.filter(f => f.type === 'copper').length, has = k => files.some(f => f.type === k), miss = [['copper', 'copper'], ['outline', 'board edge'], ['drill', 'drill holes'], ['soldermask', 'solder mask']].filter(k => !has(k[0])).map(k => k[1]);
  const rows = [['Board width', num(w) + ' mm'], ['Board height', num(h) + ' mm'], ['Area', num(w * h / 100) + ' cm²'], ['Copper layers', cu], ['Files', files.length], ['Missing', miss.length ? miss.join(', ') : 'Nothing']];
  $('info').replaceChildren(...rows.flatMap(r => { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = r[0]; b.textContent = r[1]; if (r[0] === 'Missing' && miss.length) b.style.color = '#b3261e'; return [a, b]; }));
}
const colOf = f => LC[f.side + ' ' + f.type] || '#8b96a5', label = f => f.type ? (SIDE[f.side] ?? '') + NAME[f.type] : 'Other';
function layers() {
  const o = ['silkscreen', 'solderpaste', 'soldermask', 'copper', 'drill', 'outline']; const on = f => f.show ??= ['copper', 'outline', 'drill'].includes(f.type) && f.side !== 'inner' || f.type === 'silkscreen' && f.side === 'top';
  const ord = files.map((f, i) => [f, i]).sort((a, b) => (o.indexOf(a[0].type) + 9) % 9 - (o.indexOf(b[0].type) + 9) % 9 || (a[0].side < b[0].side ? 1 : -1));
  $('layers').replaceChildren(...ord.map(([f, i]) => { const l = document.createElement('label'), c = document.createElement('input'), k = document.createElement('i'), t = document.createElement('span'), s = document.createElement('small'); c.type = 'checkbox'; c.checked = on(f); c.addEventListener('change', () => { f.show = c.checked; mode = 'layers'; draw(); }); k.style.background = colOf(f); if (colOf(f) === '#f2f4f7') k.style.border = '1px solid #8b96a5'; t.textContent = label(f); s.textContent = f.filename; t.append(s); l.append(c, k, t); return l; }));
}
function draw(reset) {
  document.querySelectorAll('#bar [data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === mode)); document.body.classList.toggle('dark', mode === 'layers');
  if (mode !== 'layers') $('board').innerHTML = stack[mode].svg;
  else {   // every layer in its own colour, all on the same place
    let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18, d = '', g = ''; const z = ['bottom solderpaste', 'bottom soldermask', 'bottom silkscreen', 'bottom copper', 'inner copper', 'top copper', 'top soldermask', 'top solderpaste', 'top silkscreen', 'all drill', 'all outline'], L = stack.layers.map((l, i) => [l, files[i]]).sort((a, b) => z.indexOf(a[1].side + ' ' + a[1].type) - z.indexOf(b[1].side + ' ' + b[1].type));
    for (const [l, f] of L) { const c = l.converter, k = (c.units === 'in' ? 25.4 : 1), v = c.viewBox; if (!v || !v[2]) continue; x0 = Math.min(x0, v[0] * k); y0 = Math.min(y0, v[1] * k); x1 = Math.max(x1, (v[0] + v[2]) * k); y1 = Math.max(y1, (v[1] + v[3]) * k); d += c.defs.join(''); if (f.show) g += `<g transform="scale(${k})" fill="currentColor" stroke="currentColor" style="color:${colOf(f)}" opacity="${f.type === 'soldermask' ? .45 : .85}">${c.layer.join('')}</g>`; }
    if (x1 < x0) { x0 = y0 = 0; x1 = y1 = 1; } $('board').innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" stroke-linecap="round" stroke-linejoin="round" stroke-width="0" fill-rule="evenodd"><defs>${d}</defs><g transform="translate(0 ${y0 + y1}) scale(1 -1)">${g}</g></svg>`;
  }
  const s = $('board').firstElementChild; if (!s) return say('Nothing to show on this side.'); const v = s.viewBox.baseVal; base = [v.width || 1, v.height || 1]; s.removeAttribute('width'); s.removeAttribute('height'); if (reset || draw.m !== mode) fit(); else move(); draw.m = mode;
}
function move() { const s = $('board').firstElementChild; if (!s) return; s.style.width = base[0] * pos.z + 'px'; s.style.height = base[1] * pos.z + 'px'; s.style.left = pos.x + 'px'; s.style.top = pos.y + 'px'; }
function fit() { const r = $('stage').getBoundingClientRect(), p = 40; pos.z = Math.min((r.width - 2 * p) / base[0], (r.height - 2 * p - 50) / base[1]); pos.x = (r.width - base[0] * pos.z) / 2; pos.y = (r.height - 50 - base[1] * pos.z) / 2; fit.z = pos.z; move(); }
function zoom(k, x, y) { const r = $('stage').getBoundingClientRect(); x ??= r.width / 2; y ??= r.height / 2; const z = Math.min(fit.z * 30, Math.max(fit.z * .3, pos.z * k)); pos.x = x - (x - pos.x) * z / pos.z; pos.y = y - (y - pos.y) * z / pos.z; pos.z = z; move(); }
const F = new Map(); let gap = 0;
$('board').addEventListener('pointerdown', e => { F.set(e.pointerId, [e.clientX, e.clientY]); $('board').setPointerCapture(e.pointerId); gap = 0; });
$('board').addEventListener('pointermove', e => { const o = F.get(e.pointerId); if (!o) return; F.set(e.pointerId, [e.clientX, e.clientY]); if (F.size === 1) { pos.x += e.clientX - o[0]; pos.y += e.clientY - o[1]; move(); } else { const [a, b] = [...F.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = $('stage').getBoundingClientRect(); if (gap) zoom(d / gap, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); gap = d; } });
for (const e of ['pointerup', 'pointercancel']) $('board').addEventListener(e, v => { F.delete(v.pointerId); gap = 0; });
$('board').addEventListener('wheel', e => { e.preventDefault(); const r = $('stage').getBoundingClientRect(); zoom(Math.exp(-e.deltaY * .0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
$('bar').addEventListener('click', e => { const v = e.target.dataset.v; if (v) { mode = v; draw(); } }); $('bIn').addEventListener('click', () => zoom(1.3)); $('bOut').addEventListener('click', () => zoom(1 / 1.3)); $('bFit').addEventListener('click', fit);
new ResizeObserver(() => { if (stack) fit(); }).observe($('stage'));
for (const b of ['bOpen', 'bOpen2']) $(b).addEventListener('click', () => $('file').click());
$('file').addEventListener('change', () => { const f = [...$('file').files]; $('file').value = ''; if (f.length) take(f); });
for (const e of ['dragover', 'dragleave', 'drop']) addEventListener(e, v => { v.preventDefault(); document.body.classList.toggle('over', e === 'dragover'); if (e === 'drop' && v.dataTransfer.files.length) take([...v.dataTransfer.files]); });
$('cols').innerHTML = Object.keys(COLORS).map(c => `<button style="width:42px;padding:0;background:${COLORS[c][0]}" data-c="${c}" title="${c}" aria-label="${c}"></button>`).join('');
$('cols').addEventListener('click', async e => { const c = e.target.dataset.c; if (!c || busy) return; busy = 1; colour = c; try { await make(); if (mode === 'layers') mode = 'top'; draw(); } finally { busy = 0; } });
$('bBox').addEventListener('click', async () => { if (busy) return; busy = 1; box = !box; $('bBox').setAttribute('aria-pressed', box); try { await make(); if (mode === 'layers') mode = 'top'; info(); draw(1); } finally { busy = 0; } });
$('bShot').addEventListener('click', async () => {
  const s = $('board').firstElementChild.cloneNode(true), k = 2400 / Math.max(...base), w = Math.round(base[0] * k), h = Math.round(base[1] * k); s.setAttribute('width', w); s.setAttribute('height', h); s.removeAttribute('style');
  const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(s)); await im.decode(); const c = document.createElement('canvas'), p = 80; c.width = w + 2 * p; c.height = h + 2 * p; const x = c.getContext('2d'); x.fillStyle = mode === 'layers' ? '#10151d' : '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, p, p, w, h); x.fillStyle = '#8b96a5'; x.font = '28px Arial'; x.textAlign = 'right'; x.fillText('destch.com', c.width - 24, c.height - 24); window.destchMark?.(x, c.width, c.height);
  c.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name.replace(/\.\w+$/, '') + '-' + mode + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); });
});

/* Example board, made here by code: an LED with a resistor and a connector */
function demo() {
  const n = v => Math.round(v * 1e6), H = '%FSLAX46Y46*%\n%MOMM*%\n%LPD*%\n', at = (x, y, d) => `X${n(x)}Y${n(y)}${d}*\n`, path = a => a.map((p, i) => at(p[0], p[1], i ? 'D01' : 'D02')).join('');
  const pins = [[5, 7.5], [5, 12.5], [17, 14], [27, 14], [34, 14], [36.54, 14]], hole = [[3, 3], [42, 3], [3, 22], [42, 22]], round = 'G75*\nG01*\n';
  const pad = s => pins.map((p, i) => (i === 0 || i === 4 ? 'D11*\n' : 'D10*\n') + at(p[0], p[1], 'D03')).join(''), ap = (a, b, c = .5) => `%ADD10C,${a}*%\n%ADD11R,${a}X${a}*%\n%ADD12C,${c}*%\n%ADD13C,${b}*%\n`;
  const edge = H + '%ADD10C,0.1*%\n' + round + 'D10*\n' + at(3, 0, 'D02') + at(42, 0, 'D01') + `G03*\nX${n(45)}Y${n(3)}I0J${n(3)}D01*\nG01*\n` + at(45, 22, 'D01') + `G03*\nX${n(42)}Y${n(25)}I${n(-3)}J0D01*\nG01*\n` + at(3, 25, 'D01') + `G03*\nX0Y${n(22)}I0J${n(-3)}D01*\nG01*\n` + at(0, 3, 'D01') + `G03*\nX${n(3)}Y0I${n(3)}J0D01*\nM02*\n`;
  const top = H + ap(2, 5.5, .8) + pad() + 'D12*\n' + path([[5, 12.5], [6.5, 14], [17, 14]]) + path([[27, 14], [34, 14]]) + 'M02*\n';
  const F5 = { D: [[0, 0, 0, 5, 2, 5, 3, 4, 3, 1, 2, 0, 0, 0]], E: [[3, 0, 0, 0, 0, 5, 3, 5], [0, 2.5, 2.5, 2.5]], S: [[0, 0, 3, 0, 3, 2.5, 0, 2.5, 0, 5, 3, 5]], T: [[1.5, 0, 1.5, 5], [0, 5, 3, 5]], C: [[3, 0, 0, 0, 0, 5, 3, 5]], H: [[0, 0, 0, 5], [3, 0, 3, 5], [0, 2.5, 3, 2.5]], L: [[0, 5, 0, 0, 3, 0]], R: [[0, 0, 0, 5, 3, 5, 3, 2.5, 0, 2.5], [1.5, 2.5, 3, 0]], 1: [[.5, 4, 1.5, 5, 1.5, 0], [.5, 0, 2.5, 0]], V: [[0, 5, 1.5, 0, 3, 5]], 5: [[0, 0, 3, 0, 3, 2.5, 0, 2.5, 0, 5, 3, 5]], G: [[3, 5, 0, 5, 0, 0, 3, 0, 3, 2.5, 1.5, 2.5]], N: [[0, 0, 0, 5, 3, 0, 3, 5]] };
  const write = (t, x, y, k) => [...t].map((c, i) => (F5[c] || []).map(s => { const a = []; for (let j = 0; j < s.length; j += 2) a.push([x + i * 4.4 * k + s[j] * k, y + s[j + 1] * k]); return path(a); }).join('')).join('');
  const silk = H + '%ADD10C,0.2*%\nG01*\nD10*\n' + path([[2.2, 5], [2.2, 15], [8.5, 15], [8.5, 5], [2.2, 5]]) + path([[19, 12.6], [25, 12.6], [25, 15.4], [19, 15.4], [19, 12.6]]) + path([[17.8, 14], [19, 14]]) + path([[25, 14], [26, 14]]) + write('R1', 20.5, 17, .35) + write('LED1', 32.4, 18.2, .35) + write('5V', 10, 11.9, .3) + write('GND', 10, 6.8, .3) + write('DESTCH', 14, 3.5, .6) + round + `X${n(38.3)}Y${n(14)}D02*\nG03*\nX${n(38.3)}Y${n(14)}I${n(-3)}J0D01*\nM02*\n`;
  const bot = H + ap(2, 5.5, .8) + pad() + 'D12*\n' + path([[36.54, 14], [36.54, 9.5], [34.5, 7.5], [5, 7.5]]) + 'M02*\n', mask = H + ap(2.1, 5.5) + pad() + 'D13*\n' + hole.map(p => at(p[0], p[1], 'D03')).join('') + 'M02*\n';
  const drill = 'M48\nMETRIC,TZ\nT1C1.0\nT2C3.2\n%\nG90\nG05\nT1\n' + pins.map(p => `X${p[0].toFixed(3)}Y${p[1].toFixed(3)}`).join('\n') + '\nT2\n' + hole.map(p => `X${p[0].toFixed(3)}Y${p[1].toFixed(3)}`).join('\n') + '\nT0\nM30\n';
  return [['example-F_Cu.gtl', top], ['example-B_Cu.gbl', bot], ['example-F_Mask.gts', mask], ['example-B_Mask.gbs', mask], ['example-F_Silkscreen.gto', silk], ['example-Edge_Cuts.gm1', edge], ['example.drl', drill]];
}
$('bDemo').addEventListener('click', () => open(demo(), 'Example board'));
window.sendInfo = () => {
  if (!stack) { say('Open your Gerber files first.'); return null; }
  return { tool: 'PCB', title: name, needs: ['Make the PCB', 'PCB + parts fitted', 'Check my files', 'Other'], lines: ['File: ' + name, ...[...$('info').querySelectorAll('dt')].filter(d => /width|height|Copper/.test(d.textContent)).map(d => d.textContent + ': ' + d.nextSibling.textContent), 'Board colour: ' + colour], hint: 'My Gerber zip is attached.', how: 'Please add your Gerber zip to the email, then press Send.' };
};
window.gerberTest = { take, open, demo, get files() { return files; }, get stack() { return stack; } };
}
