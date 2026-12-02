// בדיקת הדפסה: מעלים קובץ STL או 3MF, ורואים על מגש ה-P2S מה ייצא, שכבה אחרי שכבה, לפני שמדפיסים.
// הקובץ נקרא רק בדפדפן. שום דבר לא נשלח לשרת.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';

// Bambu Lab P2S: נפח הדפסה במ"מ
export const BED = { x: 256, y: 256, z: 256 };
const PLA = 1.24;           // ג'/סמ"ק
const LAYER = 0.2;          // מ"מ, שכבה רגילה
const OVERHANG_DEG = 45;    // מעבר לזה צריך תמיכה

// הדגמים של התערוכה, לבחירה מהירה
const MUSEUM = [
  ['golden-ratio', 'יחס הזהב', 'models/golden-ratio/golden_ratio_model.stl'],
  ['prime', 'מספר ראשוני', 'models/prime/prime_model.stl'],
  ['mobius', 'רצועת מביוס', 'models/mobius/mobius_model.stl'],
  ['integral', 'אינטגרל', 'models/integral/integral_model.stl'],
  ['entropy', 'אנטרופיה', 'models/entropy/entropy_model.stl'],
  ['oxymoron', 'אוקסימורון', 'models/oxymoron/oxymoron_model.stl'],
];

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nf = (v, d = 0) => Number(v).toLocaleString('he-IL', { maximumFractionDigits: d, minimumFractionDigits: d });

// ---------- ניתוח הגוף: פונקציות טהורות על מערך קודקודים (מ"מ, Z למעלה, משולש לכל 9 מספרים) ----------
export function analyze(pos) {
  const n = pos.length / 9;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = pos[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  // נפח בסימן (משפט הדיברגנץ), שטח, ושטח שנוטה מעבר ל-45° כלפי מטה ולא נח על המגש
  let vol = 0, area = 0, over = 0, bridge = 0;
  const cosLim = Math.cos(THREE.MathUtils.degToRad(90 - OVERHANG_DEG)) * -1; // n_z < -sin(45°)
  const tol = Math.max(size[2] * 1e-4, 0.05);
  const flags = new Uint8Array(n);
  for (let t = 0; t < n; t++) {
    const o = 9 * t;
    const ax = pos[o], ay = pos[o + 1], az = pos[o + 2], bx = pos[o + 3], by = pos[o + 4], bz = pos[o + 5], cx = pos[o + 6], cy = pos[o + 7], cz = pos[o + 8];
    vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const L = Math.hypot(nx, ny, nz); if (!L) continue;
    const a = L / 2; area += a;
    const onBed = Math.max(az, bz, cz) - min[2] < tol;
    if (nz / L < cosLim && !onBed) { over += a; flags[t] = 1; if (nz / L < -.985) { bridge += a; flags[t] = 2; } }
  }
  // פנים שפונה מטה ויושב על פנים שפונה מעלה באותו גובה (גוש על לוח בסיס) נתמך, ואינו תלוי
  const up = new Map(), zKey = z => Math.round(z / tol);
  for (let t = 0; t < n; t++) {
    const o = 9 * t, z = pos[o + 2];
    if (Math.abs(pos[o + 5] - z) > tol || Math.abs(pos[o + 8] - z) > tol) continue;
    const s = (pos[o + 3] - pos[o]) * (pos[o + 7] - pos[o + 1]) - (pos[o + 4] - pos[o + 1]) * (pos[o + 6] - pos[o]);
    if (s <= 0) continue; // לא פונה מעלה
    const k = zKey(z); if (!up.has(k)) up.set(k, []); up.get(k).push(o);
  }
  const inside = (o, px, py) => {
    const d = (x1, y1, x2, y2) => (px - x2) * (y1 - y2) - (x1 - x2) * (py - y2);
    const d1 = d(pos[o], pos[o + 1], pos[o + 3], pos[o + 4]), d2 = d(pos[o + 3], pos[o + 4], pos[o + 6], pos[o + 7]), d3 = d(pos[o + 6], pos[o + 7], pos[o], pos[o + 1]);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  for (let t = 0; t < n; t++) {
    if (!flags[t]) continue;
    const o = 9 * t, z = pos[o + 2];
    if (Math.abs(pos[o + 5] - z) > tol || Math.abs(pos[o + 8] - z) > tol) continue;
    const cand = up.get(zKey(z)); if (!cand) continue;
    const px = (pos[o] + pos[o + 3] + pos[o + 6]) / 3, py = (pos[o + 1] + pos[o + 4] + pos[o + 7]) / 3;
    if (cand.some(u => inside(u, px, py))) {
      flags[t] = 0;
      const ux = pos[o + 3] - pos[o], uy = pos[o + 4] - pos[o + 1], vx = pos[o + 6] - pos[o], vy = pos[o + 7] - pos[o + 1];
      const da = Math.abs(ux * vy - uy * vx) / 2; over -= da; bridge -= da;
    }
  }
  over = Math.max(0, over); bridge = Math.max(0, Math.min(bridge, over));
  // אטימות: כל קצה צריך להופיע פעם אחת בכל כיוון. הקודקודים מאוחדים ברזולוציה של מיקרון.
  const key = (o) => `${Math.round(pos[o] * 1000)},${Math.round(pos[o + 1] * 1000)},${Math.round(pos[o + 2] * 1000)}`;
  const ids = new Map(); const vid = new Uint32Array(n * 3);
  for (let i = 0; i < n * 3; i++) { const k = key(3 * i); let id = ids.get(k); if (id === undefined) { id = ids.size; ids.set(k, id); } vid[i] = id; }
  const edges = new Map();
  for (let t = 0; t < n; t++) for (let e = 0; e < 3; e++) {
    const a = vid[3 * t + e], b = vid[3 * t + (e + 1) % 3]; if (a === b) continue;
    const k = a < b ? a * 4294967296 + b : b * 4294967296 + a; const s = a < b ? 1 : -1;
    edges.set(k, (edges.get(k) || 0) + s);
  }
  let open = 0; for (const s of edges.values()) if (s !== 0) open++;
  return { triangles: n, min, max, size, volume: Math.abs(vol), inverted: vol < 0, area, overhang: over, bridge, steep: Math.max(0, over - bridge), overhangFlags: flags, open };
}

// ---------- קריאת קבצים ----------
function fromStl(buf) {
  const g = new STLLoader().parse(buf);
  return (g.index ? g.toNonIndexed() : g).getAttribute('position').array;
}
function from3mf(buf) {
  const group = new ThreeMFLoader().parse(buf);
  group.updateMatrixWorld(true);
  const parts = []; let len = 0;
  group.traverse(o => {
    if (!o.isMesh) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    const a = g.getAttribute('position').array; parts.push(a); len += a.length;
  });
  if (!len) throw new Error('בקובץ ה-3MF לא נמצא גוף');
  const out = new Float32Array(len); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
export function readModel(name, buf) {
  const lower = name.toLowerCase();
  if (lower.endsWith('.stl')) return fromStl(buf);
  if (lower.endsWith('.3mf')) return from3mf(buf);
  throw new Error('אפשר לבדוק קובצי STL ו-3MF');
}

// ---------- המסך ----------
let ready = false, renderer, scene, camera, controls, holder, clip, layerRing, model, overMesh, raf, info, playing = false;

function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888'; }

function build() {
  const canvas = document.getElementById('printCanvas');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  scene = new THREE.Scene(); scene.background = new THREE.Color(css('--stone'));
  camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
  camera.position.set(260, 230, 330);
  controls = new OrbitControls(camera, canvas); controls.target.set(0, 40, 0); controls.enableDamping = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9b0a0, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(180, 320, 140); sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -200, right: 200, top: 200, bottom: -200 }); sun.shadow.mapSize.set(2048, 2048); scene.add(sun);

  // המגש: 256 × 256 עם רשת כל 10 מ"מ, ונפח ההדפסה כקווים
  const plate = new THREE.Mesh(new THREE.BoxGeometry(BED.x + 8, 3, BED.y + 8), new THREE.MeshStandardMaterial({ color: 0x2b2b2e, roughness: .85 }));
  plate.position.y = -1.5; plate.receiveShadow = true; scene.add(plate);
  const grid = new THREE.GridHelper(BED.x, BED.x / 10, 0x6a6a70, 0x45454a); grid.position.y = .05; scene.add(grid);
  const vol = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(BED.x, BED.z, BED.y)), new THREE.LineBasicMaterial({ color: css('--order'), transparent: true, opacity: .35 }));
  vol.position.y = BED.z / 2; scene.add(vol);

  holder = new THREE.Group(); scene.add(holder);
  clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6);
  layerRing = new THREE.Mesh(new THREE.PlaneGeometry(BED.x, BED.y), new THREE.MeshBasicMaterial({ color: css('--gold'), transparent: true, opacity: .16, side: THREE.DoubleSide, depthWrite: false }));
  layerRing.rotation.x = -Math.PI / 2; layerRing.visible = false; scene.add(layerRing);

  new ResizeObserver(resize).observe(canvas.parentElement); resize();
  const loop = () => { raf = requestAnimationFrame(loop); controls.update(); renderer.render(scene, camera); }; loop();
}

function resize() {
  const el = renderer.domElement.parentElement; const w = el.clientWidth, h = el.clientHeight;
  if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}

function show(name, pos) {
  const a = analyze(pos);
  // כמו בסלייסר: הגוף יורד למגש ומתמרכז עליו
  const cx = (a.min[0] + a.max[0]) / 2, cy = (a.min[1] + a.max[1]) / 2;
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) { p[i] = pos[i] - cx; p[i + 1] = pos[i + 2] - a.min[2]; p[i + 2] = -(pos[i + 1] - cy); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.computeVertexNormals();
  holder.clear();
  const mat = new THREE.MeshStandardMaterial({ color: css('--gold'), roughness: .55, metalness: .05, side: THREE.DoubleSide, clippingPlanes: [clip], flatShading: a.triangles < 5000 });
  model = new THREE.Mesh(g, mat); model.castShadow = true; holder.add(model);
  // מה שצריך תמיכה, בצבע של אזהרה
  const fl = a.overhangFlags; let k = 0; for (let t = 0; t < fl.length; t++) if (fl[t]) k++;
  if (k) {
    const q = new Float32Array(k * 9); let o = 0;
    for (let t = 0; t < fl.length; t++) if (fl[t]) { q.set(p.subarray(9 * t, 9 * t + 9), o); o += 9; }
    const og = new THREE.BufferGeometry(); og.setAttribute('position', new THREE.BufferAttribute(q, 3)); og.computeVertexNormals();
    overMesh = new THREE.Mesh(og, new THREE.MeshBasicMaterial({ color: css('--change'), side: THREE.DoubleSide, clippingPlanes: [clip], polygonOffset: true, polygonOffsetFactor: -1 }));
    overMesh.visible = document.getElementById('pOver').checked; holder.add(overMesh);
  } else overMesh = null;
  info = { name, ...a, startZ: a.min[2] };
  const H = a.size[2];
  const s = document.getElementById('pLayer'); s.max = String(Math.max(1, Math.ceil(H / LAYER))); s.value = s.max; setLayer(+s.max);
  controls.target.set(0, Math.min(H, BED.z) / 2, 0);
  const r = Math.max(a.size[0], a.size[1], H, 80);
  camera.position.set(r * 1.25, r * 1.05, r * 1.55);
  report();
}

function setLayer(i) {
  if (!info) return;
  const H = info.size[2], total = Math.max(1, Math.ceil(H / LAYER));
  const z = Math.min(i * LAYER, H);
  clip.constant = i >= total ? 1e6 : z;
  layerRing.visible = i < total; layerRing.position.y = z;
  document.getElementById('pLayerOut').innerHTML = `<b>שכבה ${nf(Math.min(i, total))}</b> מתוך ${nf(total)} · גובה ${nf(z, 1)} מ"מ · <b>${nf((100 * z) / H)}%</b> מהגובה`;
}

function play() {
  const s = document.getElementById('pLayer'); const btn = document.getElementById('pPlay');
  if (playing) { playing = false; btn.textContent = 'הפעלת ההדפסה'; return; }
  playing = true; btn.textContent = 'עצירה';
  const total = +s.max; let i = +s.value >= total ? 0 : +s.value; const step = Math.max(1, Math.round(total / 240));
  const tick = () => { if (!playing) return; i = Math.min(total, i + step); s.value = String(i); setLayer(i); if (i < total) requestAnimationFrame(tick); else { playing = false; btn.textContent = 'הפעלת ההדפסה'; } };
  tick();
}

function report() {
  const a = info, [X, Y, Z] = a.size;
  const fits = X <= BED.x && Y <= BED.y && Z <= BED.z;
  const fitsTurned = !fits && Y <= BED.x && X <= BED.y && Z <= BED.z;
  const overPct = a.area ? (100 * a.steep) / a.area : 0, bridgePct = a.area ? (100 * a.bridge) / a.area : 0;
  const grams = (a.volume / 1000) * PLA;
  const rows = [
    [fits, 'נכנס למגש', `עד ${BED.x} מ"מ בכל כיוון, והדגם ${nf(Math.max(X, Y, Z))} מ"מ בצלע הארוכה`, fits ? '' : fitsTurned ? 'מסובבים את הדגם ב-90° על המגש.' : 'מקטינים את הדגם ב-Bambu Studio, או מפרקים אותו לחלקים.'],
    [a.open === 0 && !a.inverted, 'גוף אטום', a.open === 0 ? (a.inverted ? 'הנורמלים הפוכים' : 'אין קצוות פתוחים') : `${nf(a.open)} קצוות פתוחים`, a.open || a.inverted ? 'מריצים "תיקון רשת" ב-Bambu Studio לפני הפריסה.' : ''],
    [overPct < 5, 'תמיכות', (overPct < 0.05 ? 'אין שטח משופע תלוי' : `${nf(overPct, 1)}% מהשטח משופע ותלוי מעבר ל-${OVERHANG_DEG}°`) + (bridgePct >= 0.05 ? `, ו-${nf(bridgePct, 1)}% תקרות אופקיות (גשרים)` : '') + '. מסומן בכתום', overPct >= 5 ? 'מפעילים תמיכות עץ (tree), או מסובבים את הדגם כך שפחות שטח יתלה.' : bridgePct >= 0.05 ? 'תקרה קצרה Bambu Studio מגשר בלי תמיכה. בתקרה רחבה מפעילים תמיכות.' : ''],
  ];
  document.getElementById('pReport').innerHTML = `
    <h3>${esc(a.name)}</h3>
    <dl class="pfacts">
      <div><dt>מידות</dt><dd>${nf(X)} × ${nf(Y)} × ${nf(Z)} <small>מ"מ</small></dd></div>
      <div><dt>שכבות של ${LAYER} מ"מ</dt><dd>${nf(Math.ceil(Z / LAYER))}</dd></div>
      <div><dt>נפח</dt><dd>${nf(a.volume / 1000, 1)} <small>סמ"ק</small></dd></div>
      <div><dt>PLA בגוף מלא</dt><dd>${nf(grams)} <small>גרם</small></dd></div>
      <div><dt>משולשים</dt><dd>${nf(a.triangles)}</dd></div>
      <div><dt>התחלה מעל המגש</dt><dd>${nf(a.startZ, 1)} <small>מ"מ</small></dd></div>
    </dl>
    <ol class="pchecks">${rows.map(([ok, label, value, fix]) => `<li data-ok="${ok}"><span>${ok ? 'עובר' : 'לבדוק'}</span><b>${label}</b>: ${esc(value)}${fix ? `<small>${esc(fix)}</small>` : ''}</li>`).join('')}</ol>
    <p class="note">המשקל הוא לגוף מלא. במילוי חלקי, כמו 15%, יוצא פחות. זמן ההדפסה המדויק נותן Bambu Studio, אחרי הפריסה.</p>`;
  document.getElementById('pReport').hidden = false;
  document.getElementById('pSim').hidden = false;
}

async function load(name, getBuf) {
  const st = document.getElementById('pStatus');
  st.textContent = `קורא את ${name}…`;
  try {
    const buf = await getBuf();
    const pos = readModel(name, buf);
    if (!pos.length) throw new Error('בקובץ אין משולשים');
    show(name, pos);
    st.textContent = '';
  } catch (e) {
    st.textContent = `לא הצלחתי לקרוא את הקובץ: ${e.message}. נסו קובץ STL או 3MF אחר.`;
  }
}

let pendingFile = null;
export const printScreen = {
  // קובץ שנשלח ממסך אחר (המודל האדריכלי), נבדק כשהמסך נפתח
  inspect(name, buf) { pendingFile = { name, buf }; if (ready) this.takePending(); },
  takePending() { if (!pendingFile) return; const { name, buf } = pendingFile; pendingFile = null; load(name, async () => buf); },
  start() {
    if (ready) { resize(); this.takePending(); return; }
    ready = true;
    build();
    const input = document.getElementById('pFile'), drop = document.getElementById('pDrop');
    input.onchange = () => { const f = input.files?.[0]; if (f) load(f.name, () => f.arrayBuffer()); input.value = ''; };
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files?.[0]; if (f) load(f.name, () => f.arrayBuffer()); });
    document.getElementById('pPicks').innerHTML = MUSEUM.map(([id, he]) => `<button type="button" data-pick="${id}">${he}</button>`).join('');
    document.getElementById('pPicks').onclick = e => {
      const b = e.target.closest('[data-pick]'); if (!b) return;
      const [, he, url] = MUSEUM.find(m => m[0] === b.dataset.pick);
      load(`${he} · ${url.split('/').pop()}`, async () => { const r = await fetch(url); if (!r.ok) throw new Error(`הקובץ לא נמצא (${r.status})`); return r.arrayBuffer(); });
    };
    const s = document.getElementById('pLayer'); s.oninput = () => setLayer(+s.value);
    document.getElementById('pPlay').onclick = play;
    document.getElementById('pOver').onchange = e => { if (overMesh) overMesh.visible = e.target.checked; };
    this.takePending();
  },
};
