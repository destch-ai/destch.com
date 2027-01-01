/* DESTCH STL Viewer: everything runs in the browser, no file is sent anywhere. */
import * as T from './three-lib.js';
const $ = id => document.getElementById(id), canvas = $('view');
let gl; try { gl = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { $('drop').innerHTML = '<b>3D does not work here</b><p>Please try another browser, such as Chrome.</p>'; throw new Error('no WebGL'); }
gl.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new T.Scene(), cam = new T.PerspectiveCamera(35, 1, 0.1, 1e5), turn = new T.OrbitControls(cam, canvas);
turn.enableDamping = true; cam.up.set(0, 0, 1);
scene.add(new T.HemisphereLight(0xffffff, 0x8894a6, 1.7)); const sun = new T.DirectionalLight(0xffffff, 2.2); cam.add(sun); sun.position.set(0.6, 1, 1.2); scene.add(cam);
const mat = new T.MeshStandardMaterial({ color: 0xff7b1a, roughness: 0.62, metalness: 0.05, side: T.DoubleSide });
let mesh = null, grid = null, lines = null, unit = 1, dens = 1.24, file = '', raw = null, R = 50, live = 1;

const num = (v, d = 1) => v.toLocaleString('en', { maximumFractionDigits: d });
function measure(g) {   // size in file units, volume from the triangles, and open edges
  const p = g.attributes.position.array; let v = 0, a = 0; const e = new Map(), n = p.length / 9, key = i => Math.round(p[i] * 1e4) + ',' + Math.round(p[i + 1] * 1e4) + ',' + Math.round(p[i + 2] * 1e4);
  for (let i = 0; i < p.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = p.subarray(i, i + 9);
    v += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
    a += Math.hypot((by - ay) * (cz - az) - (bz - az) * (cy - ay), (bz - az) * (cx - ax) - (bx - ax) * (cz - az), (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2;
    if (n <= 300000) { const k = [key(i), key(i + 3), key(i + 6)]; for (let j = 0; j < 3; j++) { const x = k[j], y = k[(j + 1) % 3]; if (x === y) continue; const s = x < y ? x + '|' + y : y + '|' + x; e.set(s, (e.get(s) || 0) + 1); } }
  }
  let open = n <= 300000 ? 0 : -1; if (!open) for (const c of e.values()) if (c % 2) open++;
  return { v: Math.abs(v), a, n, open };
}
function show(buf, name) {
  let g; try { g = new T.STLLoader().parse(buf); } catch { g = null; }
  if (!g || !g.attributes.position || g.attributes.position.count < 3 || !g.attributes.position.array.every(Number.isFinite)) return say('This file is not a correct STL file.');
  g.computeVertexNormals(); g.computeBoundingBox(); raw = { box: g.boundingBox.clone(), ...measure(g) }; file = name;
  const c = raw.box.getCenter(new T.Vector3()); g.translate(-c.x, -c.y, -raw.box.min.z);
  for (const o of [mesh, grid]) if (o) { scene.remove(o); o.geometry.dispose(); } if (lines) { lines.geometry.dispose(); lines.material.dispose(); lines = null; }
  mesh = new T.Mesh(g, mat); scene.add(mesh); $('bWire').setAttribute('aria-pressed', false);
  const s = raw.box.getSize(new T.Vector3()), big = Math.max(s.x, s.y, s.z) || 1, st = 10 ** Math.floor(Math.log10(big)), side = Math.ceil(big * 1.6 / st) * st;
  R = big; grid = new T.GridHelper(side, Math.round(side / st) * (side / st < 5 ? 5 : 1), 0x8b98ab, 0xc3cddb); grid.rotation.x = Math.PI / 2; grid.position.z = -big * 0.002; scene.add(grid);
  cam.near = big / 500; cam.far = big * 60; $('drop').hidden = true; for (const i of ['bar', 'opts', 'mat', 'col']) $(i).hidden = false; $('bShot').disabled = false; view('iso'); info();
}
function info() {
  const s = raw.box.getSize(new T.Vector3()).multiplyScalar(unit), vol = raw.v * unit ** 3 / 1000; $('name').textContent = file;
  const rows = [['Width (X)', num(s.x, 2) + ' mm'], ['Depth (Y)', num(s.y, 2) + ' mm'], ['Height (Z)', num(s.z, 2) + ' mm'], ['Volume', num(vol, vol < 10 ? 2 : 1) + ' cm³'], ['Solid weight', num(vol * dens, vol * dens < 10 ? 2 : 1) + ' g'], ['Triangles', num(raw.n, 0)], ['Check', raw.open < 0 ? 'File too big to check' : raw.open ? 'Open edges found, may need repair' : 'No open edges']];
  $('info').replaceChildren(...rows.flatMap(r => { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = r[0]; b.textContent = r[1]; if (r[0] === 'Check' && raw.open > 0) b.style.color = '#b3261e'; return [a, b]; }));
}
const DIR = { iso: [0.75, -1, 0.62], front: [0, -1, 0.001], right: [1, 0, 0.001], top: [0, -0.001, 1] };
function view(k) {
  const s = raw.box.getSize(new T.Vector3()), d = new T.Vector3(...DIR[k]).normalize(), r = s.length() / 2, f = Math.tan(cam.fov * Math.PI / 360) * Math.min(1, cam.aspect);
  turn.target.set(0, 0, s.z / 2); cam.position.copy(turn.target).addScaledVector(d, r / Math.sin(Math.atan(f)) * 1.12); turn.update(); live = 1;
}
function size() { const r = $('stage').getBoundingClientRect(); if (!r.width || !r.height) return; gl.setSize(r.width, r.height, false); cam.aspect = r.width / r.height; cam.updateProjectionMatrix(); live = 1; }
new ResizeObserver(size).observe($('stage')); size();
turn.addEventListener('change', () => { live = 1; });
(function loop() { requestAnimationFrame(loop); turn.update(); if (live || turn.autoRotate) { live = 0; gl.render(scene, cam); } })();

function say(t) { const m = $('msg'); m.textContent = t; m.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => m.classList.remove('on'), 3500); }
async function take(f) { if (!f) return; if (!/\.stl$/i.test(f.name)) return say('Please choose an STL file.'); if (f.size > 3e8) return say('This file is too big for the browser.'); say('Opening…'); await new Promise(r => setTimeout(r, 30)); const b = await f.arrayBuffer(); $('msg').classList.remove('on'); show(b, f.name); }
for (const b of ['bOpen', 'bOpen2']) $(b).addEventListener('click', () => $('file').click());
$('file').addEventListener('change', () => { take($('file').files[0]); $('file').value = ''; });
for (const e of ['dragover', 'dragleave', 'drop']) addEventListener(e, v => { v.preventDefault(); document.body.classList.toggle('over', e === 'dragover'); if (e === 'drop') take(v.dataTransfer.files[0]); });
$('bar').addEventListener('click', e => { const v = e.target.dataset.v; if (v) view(v); });
$('bSpin').addEventListener('click', () => { turn.autoRotate = !turn.autoRotate; $('bSpin').setAttribute('aria-pressed', turn.autoRotate); });
$('bWire').addEventListener('click', () => { if (!lines) { lines = new T.LineSegments(new T.WireframeGeometry(mesh.geometry), new T.LineBasicMaterial({ color: 0x0b1f3a, transparent: true, opacity: 0.45 })); mesh.add(lines); } else lines.visible = !lines.visible; $('bWire').setAttribute('aria-pressed', lines.visible); live = 1; });
const pick = (id, k, f) => $(id).addEventListener('click', e => { const v = e.target.dataset[k]; if (!v) return; $(id).querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === e.target)); f(v); });
pick('opts', 'u', v => { unit = +v; info(); }); pick('mat', 'm', v => { dens = +v; info(); });
$('cols').innerHTML = [['Orange', '#ff7b1a'], ['Blue', '#2f7de1'], ['White', '#f2f4f7'], ['Grey', '#8b96a5'], ['Black', '#2b3038'], ['Green', '#2fa56a']].map(c => `<button class="sw" style="background:${c[1]}" data-c="${c[1]}" aria-label="${c[0]}" title="${c[0]}"></button>`).join('');
$('cols').addEventListener('click', e => { if (e.target.dataset.c) { mat.color.set(e.target.dataset.c); live = 1; } });
$('bShot').addEventListener('click', () => { gl.render(scene, cam); const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; const x = c.getContext('2d'); x.fillStyle = '#e9eef5'; x.fillRect(0, 0, c.width, c.height); x.drawImage(canvas, 0, 0); x.fillStyle = '#53617a'; x.font = `${Math.round(c.height / 45)}px Arial`; x.textAlign = 'right'; x.fillText('destch.com', c.width - 16, c.height - 16); window.destchMark?.(x, c.width, c.height); c.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = file.replace(/\.stl$/i, '') + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); }); });

/* Example: a gear, made here by code */
function demo() {
  const s = new T.Shape(), n = 20; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, q = Math.PI * 2 / n; for (const [r, t] of [[21, 0], [21, 0.28], [25, 0.4], [25, 0.72], [21, 0.86]]) { const x = r * Math.cos(a + q * t), y = r * Math.sin(a + q * t); i || t ? s.lineTo(x, y) : s.moveTo(x, y); } }
  s.closePath(); const h = new T.Path(); h.absarc(0, 0, 4, 0, Math.PI * 2, true); s.holes.push(h); for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, c = new T.Path(); c.absarc(12.5 * Math.cos(a), 12.5 * Math.sin(a), 4, 0, Math.PI * 2, true); s.holes.push(c); }
  const g = new T.ExtrudeGeometry(s, { depth: 8, bevelEnabled: false, curveSegments: 40 }).toNonIndexed(), p = g.attributes.position.array, k = p.length / 9, b = new ArrayBuffer(84 + k * 50), d = new DataView(b); d.setUint32(80, k, true);
  for (let i = 0; i < k; i++) for (let j = 0; j < 9; j++) d.setFloat32(84 + i * 50 + 12 + j * 4, p[i * 9 + j], true); return b;
}
$('bDemo').addEventListener('click', () => show(demo(), 'example-gear.stl'));
window.sendInfo = () => {
  if (!raw) { say('Open an STL file first.'); return null; }
  return { tool: '3D print', title: file, needs: ['3D print it', 'Change the design', 'Check my file', 'Other'], lines: ['File: ' + file, ...[...$('info').querySelectorAll('dt')].filter(d => /Width|Depth|Height|Volume/.test(d.textContent)).map(d => d.textContent + ': ' + d.nextSibling.textContent), 'Material: ' + document.querySelector('#mat [aria-pressed=true]').textContent], hint: 'My STL file is attached.', how: 'Please add your STL file to the email, then press Send.' };
};
window.stlTest = { show, demo, get raw() { return raw; } };
