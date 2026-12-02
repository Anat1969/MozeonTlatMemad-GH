import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ParametricGeometry } from 'three/addons/geometries/ParametricGeometry.js';
import { ARCH, createSite, recipeValues, toSTL, LIMITS } from './arch.js';
import { printScreen } from './print.js';
import { PRINT_PARAMS, printDefaults, printGroup, printFile, loadSaved, saveState, clearSaved, fitScale } from './archprint.js';

// ---------- מקורות: גשר חי, ועותק מקומי כגיבוי ----------
const SRC = {
  musag: ['https://musag-matemati-gh.vercel.app/bridge.json', 'data/musag.json'],
  chai: ['https://math-creator.vercel.app/bridge.json', 'data/modelchai.json'],
};
async function load([live, local]) {
  try { const r = await fetch(live, { cache: 'no-store' }); if (r.ok) return { data: await r.json(), live: true }; } catch (e) {}
  const r = await fetch(local); return { data: await r.json(), live: false };
}

const FORCE = {
  order:  { color: '#24497A', name: 'סדר',  q: 'איך מחלקים' },
  flow:   { color: '#2E7D74', name: 'רצף',  q: 'איך מחברים' },
  change: { color: '#B5572A', name: 'שינוי', q: 'איך משתנים' },
};
const ORDER = ['golden-ratio', 'prime', 'mobius', 'integral', 'entropy', 'oxymoron'];

// מה כבר קיים בריפו של המוזיאון: דגם להדפסה וכרטיס פרשנות
const EXHIBIT = {
  integral: {
    stl: 'models/integral/integral_model.stl', card: 'cards/integral.md',
    ask: 'אם זה היה ביתך, באיזה חלק של הגל היית בוחר לחיות? בשיא, גג גבוה ומרווח. בשפל, תקרה נמוכה וחמימה.',
    askFrom: 'מכרטיס הפרשנות',
  },
  // דגמים להדפסה מהמתכון של מודל חי, בצינור ההדפסה שלו: גוף אטום, דופן של 2 מ"מ לפחות, 150 מ"מ בצלע הארוכה
  'golden-ratio': { stl: 'models/golden-ratio/golden_ratio_model.stl', threeMf: 'models/golden-ratio/golden_ratio_model.3mf', print: 'מגדל הסליל של יחס הזהב, 72 × 70 × 150 מ"מ, כ-43 גרם' },
  prime: { stl: 'models/prime/prime_model.stl', threeMf: 'models/prime/prime_model.3mf', print: 'חורשת הראשוניים של אולם, 156 × 156 × 23 מ"מ, כ-101 גרם' },
  mobius: { stl: 'models/mobius/mobius_model.stl', threeMf: 'models/mobius/mobius_model.3mf', print: 'גשר הסרט של מביוס, 145 × 150 × 29 מ"מ, כ-17 גרם' },
  entropy: { stl: 'models/entropy/entropy_model.stl', threeMf: 'models/entropy/entropy_model.3mf', print: 'קיר ההילוך המקרי, 156 × 150 × 24 מ"מ, כ-90 גרם' },
  oxymoron: { stl: 'models/oxymoron/oxymoron_model.stl', threeMf: 'models/oxymoron/oxymoron_model.3mf', print: 'ביתן בקבוק קליין, 141 × 150 × 49 מ"מ, כ-141 גרם' },
};
// שאלות ביקור: טיוטה לאישור, עד שייכתב כרטיס לכל תחנה
const ASK = {
  'golden-ratio': 'איזה חדר בבית שלך היה נשאר אותו חדר, גם אם היה גדל פי φ?',
  prime: 'מה בבית שלך אי אפשר לחלק בלי להרוס אותו?',
  mobius: 'איפה במסלול היומי שלך הפנים הופך לחוץ, בלי שחצית דלת?',
  entropy: 'איזו שכבה של בלייה בעיר שלך היית שומר?',
  oxymoron: 'איזה חומר בעיר שלך עושה את ההפך ממה שמצפים ממנו?',
};

// ---------- ניתוב ----------
const screens = ['cover', 'hall', 'vision', 'sources', 'print'];
function route() {
  const h = location.hash.replace('#/', '') || 'cover';
  const [name, arg, mode] = h.split('/');
  const s = screens.includes(name) ? name : 'cover';
  screens.forEach(id => document.getElementById(id).classList.toggle('on', id === s));
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === s));
  document.querySelector('[data-nav].on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (s === 'hall') { hall.start(); if (arg) hall.focus(arg, mode === 'arch'); else hall.overview(); }
  if (s === 'print') printScreen.start();
}

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nl = s => esc(s).replace(/\n/g, '<br>');

// ---------- גאומטריות לפי מודל חי ----------
const PHI = (1 + Math.sqrt(5)) / 2;
function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
function tube(points, r = 0.05, seg = 400) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), seg, r, 10, false);
}
const BUILD = {
  golden_spiral() {
    const pts = []; const a = 0.02;
    for (let t = 0; t <= Math.PI * 4; t += 0.03) {
      const r = a * Math.pow(PHI, (2 * t) / Math.PI);
      pts.push(new THREE.Vector3(r * Math.cos(t), 0.05 + t * 0.09, r * Math.sin(t)));
    }
    return tube(pts, 0.035);
  },
  ulam_spiral() {
    const isP = n => { if (n < 2) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; };
    const g = new THREE.Group(); let x = 0, z = 0, dx = 1, dz = 0, len = 1, step = 0, turns = 0;
    const N = 15 * 15; const s = 0.07;
    const box = new THREE.BoxGeometry(s * 0.86, 1, s * 0.86);
    for (let n = 1; n <= N; n++) {
      if (isP(n)) {
        const h = 0.15 + 0.9 * (1 - n / N);
        const m = new THREE.Mesh(box); m.scale.y = h; m.position.set(x * s, h / 2, z * s); g.add(m);
      }
      x += dx; z += dz; step++;
      if (step === len) { step = 0; [dx, dz] = [-dz, dx]; turns++; if (turns % 2 === 0) len++; }
    }
    return g;
  },
  mobius() {
    return new ParametricGeometry((u, v, p) => {
      u *= Math.PI * 2; v = (v - 0.5) * 0.6; const R = 0.6;
      p.set((R + v * Math.cos(u / 2)) * Math.cos(u), 0.75 + v * Math.sin(u / 2), (R + v * Math.cos(u / 2)) * Math.sin(u));
    }, 160, 12);
  },
  klein() {
    return new ParametricGeometry((u, v, p) => {
      u *= Math.PI * 2; v *= Math.PI * 2; const r = 0.28;
      const c = Math.cos(u / 2), s = Math.sin(u / 2), a = Math.sin(v), b = Math.sin(2 * v);
      const w = 0.55 + r * (c * a - s * b);
      p.set(w * Math.cos(u), 0.75 + r * (s * a + c * b), w * Math.sin(u));
    }, 120, 40);
  },
  random_walk() {
    const R = rng(1969); const pts = [new THREE.Vector3(0, 0.05, 0)]; let p = pts[0].clone();
    for (let i = 0; i < 260; i++) {
      p = p.clone().add(new THREE.Vector3((R() - .5) * .16, R() * .012, (R() - .5) * .16));
      p.x = Math.max(-.6, Math.min(.6, p.x)); p.z = Math.max(-.6, Math.min(.6, p.z)); pts.push(p);
    }
    return tube(pts, 0.018, 1200);
  },
};

// ---------- האולם ----------
const hall = (() => {
  let archHits = [], site = null, archState = {}, archView = 'building', ready = false, renderer, scene, camera, controls, ray = new THREE.Raycaster(), stations = [], data, chai, anim = null, sel = null;
  const RADIUS = 6.2;

  function mat(color, opts = {}) { return new THREE.MeshStandardMaterial({ color, roughness: .55, metalness: .05, side: THREE.DoubleSide, ...opts }); }

  function blueprintTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
    g.fillStyle = '#F4F0E8'; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(36,73,122,.14)'; g.lineWidth = 1;
    for (let i = 0; i <= 512; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.moveTo(0, i); g.lineTo(512, i); g.stroke(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 10); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  function label(text, color) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
    g.font = '700 64px "Frank Ruhl Libre", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl';
    g.fillStyle = color; g.fillText(text, 256, 64);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    s.scale.set(2, .5, 1); return s;
  }

  function build() {
    const cv = document.getElementById('c');
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true;
    scene = new THREE.Scene(); scene.background = new THREE.Color('#F4F0E8'); scene.fog = new THREE.Fog('#F4F0E8', 18, 34);
    camera = new THREE.PerspectiveCamera(45, 1, .1, 100); camera.position.set(0, 15, 18.5);
    controls = new OrbitControls(camera, cv); controls.enableDamping = true; controls.maxPolarAngle = Math.PI * .48; controls.minDistance = 2.5; controls.maxDistance = 22;

    scene.add(new THREE.HemisphereLight('#ffffff', '#cbbfa8', 1.1));
    const sun = new THREE.DirectionalLight('#fff6e8', 1.6); sun.position.set(6, 12, 4); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03; Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10 }); scene.add(sun);

    const floor = new THREE.Mesh(new THREE.CircleGeometry(16, 96), new THREE.MeshStandardMaterial({ map: blueprintTexture(), roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

    // שלוש גזרות לפי כוח, טבעת מסלול ההליכה
    ['order', 'flow', 'change'].forEach((f, i) => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(RADIUS - .9, RADIUS + .9, 64, 1, Math.PI / 2 + i * 2 * Math.PI / 3 - Math.PI / 3 + .04, 2 * Math.PI / 3 - .08),
        new THREE.MeshBasicMaterial({ color: FORCE[f].color, transparent: true, opacity: .08 }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = .005; scene.add(ring);
      const a = Math.PI / 2 + i * 2 * Math.PI / 3; const l = label(FORCE[f].name, FORCE[f].color);
      l.position.set(Math.cos(a) * (RADIUS + 2.2), .4, -Math.sin(a) * (RADIUS + 2.2)); scene.add(l);
    });

    ORDER.forEach((slug, i) => {
      const c = data.concepts.find(x => x.slug === slug); if (!c) return;
      const color = FORCE[c.force.id].color;
      const sector = ['order', 'flow', 'change'].indexOf(c.force.id);
      const a = Math.PI / 2 + sector * 2 * Math.PI / 3 + (i % 2 ? .38 : -.38);
      const pos = new THREE.Vector3(Math.cos(a) * RADIUS, 0, -Math.sin(a) * RADIUS);
      const g = new THREE.Group(); g.position.copy(pos); g.lookAt(0, 0, 0); scene.add(g);

      const ped = new THREE.Mesh(new THREE.BoxGeometry(1.8, .9, 1.8), mat('#EDE7DB')); ped.position.y = .45; ped.castShadow = ped.receiveShadow = true; g.add(ped);
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.82, .08, 1.82), mat(color)); band.position.y = .83; g.add(band);

      const holder = new THREE.Group(); holder.position.y = .9; g.add(holder);
      const m = mat(color);
      const modelId = c.slug === 'integral' ? null : (c.models?.[0]?.id);
      if (c.slug === 'integral') {
        new STLLoader().load(EXHIBIT.integral.stl, geo => {
          geo.computeBoundingBox(); const b = geo.boundingBox; const size = new THREE.Vector3(); b.getSize(size);
          geo.translate(-(b.min.x + size.x / 2), -(b.min.y + size.y / 2), -b.min.z);
          const k = 1.5 / Math.max(size.x, size.y); const me = new THREE.Mesh(geo, m);
          me.scale.setScalar(k); me.rotation.x = -Math.PI / 2; me.castShadow = true; holder.add(me);
        });
      } else if (BUILD[modelId]) {
        const geo = BUILD[modelId]();
        if (geo.isGroup) { geo.children.forEach(ch => { ch.material = m; ch.castShadow = true; }); geo.position.set(0, 0, 0); holder.add(geo); }
        else { const me = new THREE.Mesh(geo, m); me.castShadow = true; holder.add(me); }
      }
      // המודל האדריכלי בזעיר: על משטח נמוך מאחורי הדגם הרעיוני
      const def = ARCH[c.slug];
      if (def) {
        const plate = new THREE.Mesh(new THREE.BoxGeometry(1.7, .3, 1.7), mat('#E4DED1')); plate.position.set(0, .15, -2.2); plate.receiveShadow = true; g.add(plate);
        const p0 = Object.fromEntries(def.params.map(q => [q.k, q.v]));
        const mini = def.build(p0, mat('#F7F4EE')); const box = new THREE.Box3().setFromObject(mini), sz = box.getSize(new THREE.Vector3());
        const k = 1.45 / Math.max(sz.x, sz.z, sz.y * .8); mini.scale.setScalar(k);
        mini.position.set(-(box.min.x + sz.x / 2) * k, .3, -2.2 - (box.min.z + sz.z / 2) * k);
        mini.traverse(o => { if (o.isMesh) o.castShadow = true; }); g.add(mini);
        const ah = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.6, 1.8), new THREE.MeshBasicMaterial({ visible: false }));
        ah.position.set(0, .8, -2.2); ah.userData.slug = c.slug; ah.userData.arch = true; g.add(ah); archHits.push(ah);
      }
      const tag = label(c.name, '#23221F'); tag.position.y = 2.9; tag.scale.set(1.8, .45, 1); g.add(tag);

      const hit = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 3, 12), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.y = 1.5; hit.userData.slug = c.slug; g.add(hit);
      stations.push({ slug: c.slug, group: g, holder, hit, pos, c });
    });

    cv.addEventListener('pointerdown', e => { cv._d = [e.clientX, e.clientY]; });
    cv.addEventListener('pointerup', e => {
      if (!cv._d || Math.hypot(e.clientX - cv._d[0], e.clientY - cv._d[1]) > 5) return;
      const r = cv.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = ray.intersectObjects([...stations.map(s => s.hit), ...archHits])[0];
      if (hit) location.hash = '#/hall/' + hit.object.userData.slug + (hit.object.userData.arch ? '/arch' : '');
    });
    controls.addEventListener('start', () => { anim = null; });
    new ResizeObserver(resize).observe(document.getElementById('stage'));
    resize(); loop();
  }

  function resize() {
    const el = document.getElementById('stage'); const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  function fly(toPos, toTarget, instant) {
    if (instant) { camera.position.copy(toPos); controls.target.copy(toTarget); return; }
    anim = { t: 0, p0: camera.position.clone(), t0: controls.target.clone(), p1: toPos, t1: toTarget };
  }

  function loop() {
    requestAnimationFrame(loop);
    if (anim) {
      anim.t = Math.min(1, anim.t + .025); const k = 1 - Math.pow(1 - anim.t, 3);
      camera.position.lerpVectors(anim.p0, anim.p1, k); controls.target.lerpVectors(anim.t0, anim.t1, k);
      if (anim.t >= 1) anim = null;
    }
    stations.forEach(s => { s.holder.rotation.y += s.slug === sel ? .006 : .0015; });
    controls.update(); renderer.render(scene, camera);
  }

  function legend() {
    const el = document.getElementById('legend');
    el.innerHTML = Object.entries(FORCE).map(([id, f]) => `<button data-f="${id}"><i style="background:${f.color}"></i>${f.name}: ${f.q}</button>`).join('')
      + `<div class="zoom" role="group" aria-label="זום לדגם"><p class="q">זום לדגם</p>${ORDER.map(slug => { const st = stations.find(x => x.slug === slug); if (!st) return ''; const f = FORCE[st.c.force.id]; return `<button data-z="${slug}"><i style="background:${f.color}"></i>${esc(st.c.name)}</button>`; }).join('')}<button data-z="">מבט על האולם</button></div>`;
    el.querySelectorAll('[data-z]').forEach(b => b.onclick = () => { location.hash = b.dataset.z ? '#/hall/' + b.dataset.z : '#/hall'; });
    el.querySelectorAll('[data-f]').forEach(b => b.onclick = () => {
      const first = stations.find(s => s.c.force.id === b.dataset.f); if (first) location.hash = '#/hall/' + first.slug;
    });
  }

  function intro() {
    sel = null; document.querySelectorAll('#legend button').forEach(b => b.classList.remove('on'));
    document.getElementById('panel').innerHTML = `
      <p class="kicker">האולם</p>
      <h2>שש תחנות, שלוש שאלות</h2>
      <p class="insight"><span>כל דגם נגזר מנוסחה.</span></p>
      <div class="intro"><p>המבקר הולך במעגל. כל גזרה עונה על שאלה אחת: <b>איך מחלקים</b>, <b>איך מחברים</b> ו<b>איך משתנים</b>.</p></div>
      <div class="stations">${ORDER.map(slug => { const c = data.concepts.find(x => x.slug === slug); return c ? `<button data-s="${slug}"><b style="color:${FORCE[c.force.id].color}">${esc(c.name)}</b><span>${esc(c.architecturalName)}</span></button>` : ''; }).join('')}</div>`;
    document.querySelectorAll('.stations button').forEach(b => b.onclick = () => location.hash = '#/hall/' + b.dataset.s);
  }

  function tabs(slug, arch) {
    return `<div class="tabs" role="tablist">
      <a role="tab" href="#/hall/${slug}" class="${arch ? '' : 'on'}">מודל רעיוני<small>הצורה המתמטית</small></a>
      <a role="tab" href="#/hall/${slug}/arch" class="${arch ? 'on' : ''}">מודל אדריכלי<small>הבניין, במטרים</small></a></div>`;
  }

  function archCard(st, p) {
    const c = st.c, f = FORCE[c.force.id], def = ARCH[c.slug];
    const link = (c.models || []).find(m => m.id === def.modelId) || c.models?.[0];
    const lm = chai.models.find(x => x.id === def.modelId);
    const rec = recipeValues(def, lm?.architecture);
    return `${tabs(c.slug, true)}
      <p class="force" style="color:${f.color}">${esc(c.name)} · ${f.name}</p>
      <h2>${esc(def.name)}</h2>
      <p class="latin">${esc(def.use)} · ${esc(def.context)}</p>
      <p class="insight"><span>${esc(def.maxim)}</span></p>
      <p>${esc(def.insight)}</p>
      ${link ? `<h3>מהרעיון לבניין</h3><p>${esc(link.why)}</p>` : ''}
      <label class="sl cut"><span class="sl-h"><b>חתך</b><output id="cutOut">בלי חתך</output></span>
        <input type="range" id="cutArch" min="0" max="1" step=".01" value="1">
        <small>מזיזים את מישור החתך ורואים את הקומות, החדרים והמעברים מבפנים.</small></label>
      <h3>נתונים במרחב</h3>
      <div class="metrics" id="metrics">${metricsHtml(def, p)}</div>
      <p class="src">הספים הם הנחות עבודה של המוזיאון, לבדיקה מול התקנות: גובה חופשי ${LIMITS.freeHeight} מ', חלונות ${LIMITS.light * 100}% מהרצפה, רוחב ${LIMITS.width} מ', רמפה 1:12.</p>
      ${[['shape', 'הצורה', 'מהמתכון של מודל חי. "במתכון" מסמן את הערך שם, כשהבניין משנה אותו כדי שיהיה חלל מחיה.'], ['dna', 'ה-DNA של הבניין', 'קומות, קירות, מעברים ופתחים: מה שהופך צורה למקום.']].map(([g, title, sub]) => `
      <h3>${title}</h3><p class="src">${sub}</p>
      <div class="sliders">${def.params.filter(q => q.g === g).map(q => {
        const r = rec[q.k], diff = r != null && Math.abs(r - q.v) > 1e-9;
        return `<label class="sl"><span class="sl-h"><b>${esc(q.label)}</b><output data-o="${q.k}">${fmtV(p[q.k], q)}</output></span>
          <input type="range" data-k="${q.k}" min="${q.min}" max="${q.max}" step="${q.step}" value="${p[q.k]}">
          <small>${esc(q.why)}${diff ? ` <em>במתכון: ${fmtV(r, q)}</em>` : ''}</small></label>`; }).join('')}</div>`).join('')}
      <h3>הדפסה: מבנה מזוקק</h3>
      <p class="src">אותו בניין, בלי חלונות ועל לוח בסיס, וכל קיר, תקרה ועמוד בעובי שהמדפסת מניחה. הבדיקה רצה על הקובץ עצמו.</p>
      <div class="viewsw" role="group" aria-label="מה רואים">
        <button type="button" data-view="building" class="${archView === 'print' ? '' : 'on'}">הבניין</button>
        <button type="button" data-view="print" class="${archView === 'print' ? 'on' : ''}">הדגם להדפסה</button></div>
      <div class="sliders">${PRINT_PARAMS.map(q => `<label class="sl"><span class="sl-h"><b>${esc(q.label)}</b><output data-o="${q.k}">${fmtV(p[q.k], q)}</output></span>
          <input type="range" data-k="${q.k}" min="${q.min}" max="${q.max}" step="${q.step}" value="${p[q.k]}">
          <small>${esc(q.why)}</small></label>`).join('')}</div>
      <div class="printcheck" id="archPrint" aria-live="polite"><p class="src">בודק את הקובץ…</p></div>
      <div class="links">
        <button class="btn primary" id="saveArch" type="button">שמירת התיקונים</button>
        <button class="btn" id="stlArch" type="button">הורדת STL להדפסה</button>
        <button class="btn" id="checkArch" type="button">בדיקה חוזרת במסך ההדפסה</button>
        <button class="btn" id="resetArch" type="button">החזרת ערכי ההתחלה</button></div>
      <p class="src" id="savedArch">${savedNote(c.slug)}</p>
      ${lm?.limits?.length ? `<h3>מגבלות שמודל חי מסמן</h3><ul class="traits">${lm.limits.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
      <p class="src">מקור: המתכון <span dir="ltr">${esc(lm?.architecture?.example || def.recipe)}</span> במודל חי${lm?.architecture ? ', נקרא חי מהגשר' : ''}. כאן הבניין ערום, בלי חומר ושמש.</p>
      <div class="links">
        ${lm ? `<a class="btn primary" href="${esc(lm.url)}" target="_blank" rel="noopener">פתיחה במודל חי: חומר, שמש ועונה</a>` : ''}
      </div>`;
  }
  const fmtV = (v, q) => q.ratio ? `1:${Math.round(v)}` : q.toggle ? q.toggle[Math.round(v)] : q.pct ? `${Math.round(v * 100)}%${q.unit ? ' ' + q.unit : ''}` : `${Number(v).toLocaleString('he-IL', { maximumFractionDigits: q.step < .01 ? 3 : q.step < 1 ? 2 : 0 })}${q.unit ? ' ' + q.unit : ''}`;
  const savedNote = slug => { const at = loadSaved()[slug]?.at; return at ? `נשמר בדפדפן הזה, ${new Date(at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}. בפעם הבאה הבניין ייפתח עם התיקונים.` : 'התיקונים לא נשמרו עדיין. "שמירת התיקונים" שומר אותם בדפדפן הזה.'; };
  const printCheckHtml = (f, p) => {
    const a = f.analysis, ok = f.checks.every(c => c.ok);
    return `<p class="pc-head"><span class="${ok ? 'ok' : 'miss'}">${ok ? 'מוכן להדפסה' : 'לבדוק לפני הדפסה'}</span> 1:${Math.round(p.pScale)} · ${Math.round(a.size[0])} × ${Math.round(a.size[1])} × ${Math.round(a.size[2])} מ"מ · כ-${Math.round((a.volume / 1000) * 1.24)} גרם PLA בגוף מלא</p>
      <ol class="pchecks">${f.checks.map(c => `<li data-ok="${c.ok}"><span>${c.ok ? 'עובר' : 'לבדוק'}</span><b>${esc(c.label)}</b>: ${esc(c.value)}${!c.ok && c.fix ? `<small>${esc(c.fix)}</small>` : ''}</li>`).join('')}</ol>`;
  };
  const metricsHtml = (def, p) => def.metrics(p).map(m => `<div class="mt${m.warn ? ' warn' : ''}"><small>${esc(m.label)}</small><b>${esc(m.v)}<i>${esc(m.unit)}</i></b>${m.note ? `<span>${esc(m.note)}</span>` : ''}</div>`).join('');

  function showArch(st) {
    const def = ARCH[st.slug]; if (!def) return false;
    if (!site) site = createSite(document.getElementById('site'));
    const p = archState[st.slug] ||= { ...Object.fromEntries(def.params.map(q => [q.k, q.v])), ...printDefaults(), ...(loadSaved()[st.slug]?.p || {}) };
    if (!loadSaved()[st.slug] && !p.fitted) { p.pScale = fitScale(def, p); p.fitted = true; }
    const all = [...def.params, ...PRINT_PARAMS];
    const view = () => (archView === 'print' ? { ...def, build: (q, m) => printGroup(def, q, m) } : def);
    let checkTimer = null, last = null, dirty = false;
    const check = () => { clearTimeout(checkTimer); checkTimer = setTimeout(async () => {
      const out = document.getElementById('archPrint'); if (!out) return;
      try { last = await printFile(def, p, new THREE.MeshStandardMaterial()); out.innerHTML = printCheckHtml(last, p); }
      catch (e) { last = null; out.innerHTML = `<p class="src">הבדיקה נכשלה: ${esc(e.message)}. משנים ערך ובודקים שוב.</p>`; }
    }, 250); };
    const markDirty = () => { dirty = true; const el = document.getElementById('savedArch'); if (el) el.innerHTML = '<b>יש תיקונים שלא נשמרו.</b>'; };
    setMode(true);
    site.show(view(), p, 'animate');
    const panel = document.getElementById('panel'); panel.innerHTML = archCard(st, p); panel.scrollTop = 0;
    let pending = false;
    panel.querySelectorAll('input[type=range]').forEach(inp => inp.oninput = () => {
      const q = all.find(x => x.k === inp.dataset.k); if (!q) return; p[q.k] = Number(inp.value); markDirty();
      panel.querySelector(`[data-o="${q.k}"]`).textContent = fmtV(p[q.k], q);
      if (pending) return; pending = true;
      requestAnimationFrame(() => { pending = false; site.show(view(), p, false); document.getElementById('metrics').innerHTML = metricsHtml(def, p); check(); });
    });
    check();
    panel.querySelectorAll('[data-view]').forEach(b => b.onclick = () => {
      archView = b.dataset.view; panel.querySelectorAll('[data-view]').forEach(x => x.classList.toggle('on', x === b)); site.show(view(), p, false);
    });
    panel.querySelector('#saveArch').onclick = () => {
      const at = saveState(st.slug, p); dirty = false;
      document.getElementById('savedArch').innerHTML = at ? savedNote(st.slug) : 'הדפדפן לא מאפשר לשמור. הורידו את הקובץ כדי לשמור את הגרסה.';
    };
    const fileName = () => `${st.slug}-${def.recipe}-1-${Math.round(p.pScale)}.stl`;
    panel.querySelector('#checkArch').onclick = async () => {
      const f = last || await printFile(def, p, new THREE.MeshStandardMaterial());
      printScreen.inspect(`${def.name} · ${fileName()}`, f.buf); location.hash = '#/print';
    };
    site.setCut(1);
    panel.querySelector('#cutArch').oninput = e => { const f = Number(e.target.value); site.setCut(f); panel.querySelector('#cutOut').textContent = f >= .999 ? 'בלי חתך' : Math.round(f * 100) + '% מהרוחב'; };
    panel.querySelector('#stlArch').onclick = async () => {
      const f = last || await printFile(def, p, new THREE.MeshStandardMaterial());
      const a = document.createElement('a'); a.href = URL.createObjectURL(f.blob);
      a.download = fileName(); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    };
    panel.querySelector('#resetArch').onclick = () => { delete archState[st.slug]; clearSaved(st.slug); showArch(st); };
    return true;
  }

  function setMode(arch) {
    document.getElementById('c').hidden = arch; document.getElementById('site').hidden = !arch;
    document.getElementById('legend').hidden = arch;
    document.getElementById('stageTag').innerHTML = arch ? '<b>מודל אדריכלי</b> · קנה מידה אמיתי · דמות 1.75 מ\'' : '';
    document.getElementById('stageTag').hidden = !arch;
    document.getElementById('hint').textContent = arch ? 'גוררים כדי להסתובב, גלגלת לקרבה. המחוונים משנים את הבניין' : 'גוררים כדי להסתובב, גלגלת לקרבה, לחיצה על דגם כדי לגשת אליו';
    if (arch) site?.resize(); else resize();
  }

  function card(st) {
    const c = st.c, f = FORCE[c.force.id], ex = EXHIBIT[c.slug];
    const mods = (c.models || []).map(m => ({ ...m, live: chai.models.find(x => x.id === m.id) })).filter(m => m.live);
    const lm = mods[0]?.live;
    const ask = ex?.ask || ASK[c.slug];
    return `${ARCH[c.slug] ? tabs(c.slug, false) : ''}
      <p class="force" style="color:${f.color}">${f.name} · ${f.q}</p>
      <h2>${esc(c.name)}</h2>
      <p class="latin">${esc(c.latin)} · ${esc(c.architecturalName)}</p>
      <p class="insight"><span>${esc(c.insight)}</span></p>
      <p>${esc(c.insightText)}</p>
      ${c.image ? `<figure><img src="${esc(c.image)}" alt="${esc(c.architecturalName)}" loading="lazy"></figure>` : ''}
      <h3>הכלל</h3>
      <p>${esc(c.rule.text)}</p>
      <p class="formula" dir="auto">${esc(c.rule.formula)}</p>
      <p class="src">מקור: <a href="${esc(c.rule.source.href)}" target="_blank" rel="noopener">${esc(c.rule.source.label)}</a></p>
      <h3>התקדים</h3>
      <p><b>${esc(c.precedent.name.he)}</b>, ${esc(c.precedent.by)}, ${esc(c.precedent.year)}</p>
      <p>${esc(c.precedent.text)}</p>
      <h3>מהעיר</h3>
      <p><b>${esc(c.city.name.he)}</b></p><p>${nl(c.city.text)}</p>
      <h3>הייקו</h3>
      <blockquote class="haiku">${c.haiku.lines.map(esc).join('<br>')}<small>${esc(c.haiku.note)}</small></blockquote>
      ${lm ? `<h3>הדגם${c.slug === 'integral' ? '' : ' (מודל חי)'}</h3>
        <p><b>${esc(lm.name_he)}</b><span class="tag">${mods[0].relation === 'same' ? 'אותו מושג' : 'מושג קרוב'}</span></p>
        <p>${esc(mods[0].why)}</p>
        <ul class="traits">${lm.traits.slice(0, 3).map(t => `<li><b>${esc(t.label)}</b>: ${esc(t.space)}</li>`).join('')}</ul>` : ''}
      ${c.slug === 'integral' ? `<p class="src">על הבמה: הדגם להדפסה מהריפו של המוזיאון, f(x) = sin(x) + 1.5, בין 0 ל-2π.</p>` : `<p class="src">על הבמה: הדמיה של המודל.${ex?.print ? ` הדגם להדפסה: ${esc(ex.print)}.` : ' דגם להדפסה עוד לא קיים.'}</p>`}
      ${ARCH[c.slug] ? `<a class="next" href="#/hall/${c.slug}/arch"><small>המודל האדריכלי</small><b>${esc(ARCH[c.slug].name)}</b><span>${esc(ARCH[c.slug].use)}, במטרים, עם פרמטרים ונתונים במרחב</span></a>` : ''}
      ${ask ? `<div class="ask"><small>שאלת הביקור${ex?.ask ? '' : ' · טיוטה'}</small>${esc(ask)}</div>` : ''}
      <div class="links">
        <a class="btn" href="${esc(c.url)}" target="_blank" rel="noopener">הכתבה המלאה</a>
        ${lm ? `<a class="btn" href="${esc(lm.url)}" target="_blank" rel="noopener">המסך הפרמטרי</a>` : ''}
        ${ex?.stl ? `<a class="btn" href="${ex.stl}" download>קובץ STL להדפסה</a>` : ''}
        ${ex?.threeMf ? `<a class="btn" href="${ex.threeMf}" download>3MF ל-Bambu Studio</a>` : ''}
      </div>`;
  }

  return {
    async init(d, ch) { data = d; chai = ch; },
    start() { if (!ready) { build(); legend(); ready = true; } else resize(); },
    overview() { setMode(false); intro(); fly(new THREE.Vector3(0, 15, 18.5), new THREE.Vector3(0, .6, 0), false); },
    focus(slug, arch) {
      const st = stations.find(s => s.slug === slug); if (!st) return this.overview();
      sel = slug;
      if (arch && showArch(st)) return;
      setMode(false);
      document.querySelectorAll('#legend [data-f]').forEach(b => b.classList.toggle('on', b.dataset.f === st.c.force.id));
      document.querySelectorAll('#legend [data-z]').forEach(b => b.classList.toggle('on', b.dataset.z === slug));
      const dir = st.pos.clone().normalize();
      fly(st.pos.clone().sub(dir.multiplyScalar(4.2)).add(new THREE.Vector3(0, 2.6, 0)), st.pos.clone().add(new THREE.Vector3(0, 1.5, 0)));
      const p = document.getElementById('panel'); p.innerHTML = card(st); p.scrollTop = 0;
    },
  };
})();

// ---------- חזון ומקורות ----------
function fillDocs(d, chai, live) {
  const done = ORDER.filter(s => EXHIBIT[s]?.stl).length;
  const items = [
    [true, `ידע עם מקור לשש התחנות: כלל, תקדים, עיר, ציטוט והייקו, ${live.musag ? 'נמשך חי' : 'מעותק מקומי'} ממושג מתמטי.`],
    [true, `מודל חי לכל תחנה מתוך ${chai.models.length} מודלים, ${live.chai ? 'נמשך חי' : 'מעותק מקומי'}.`],
    [true, 'אולם תלת־ממדי: מסלול מעגלי בשלוש גזרות, לחיצה על דגם פותחת את הכרטיס.'],
    [true, 'מודל אדריכלי לכל תחנה: 6 מתוך 6. בניין עם חלל, מהמתכון של מודל חי, עם DNA של בניין (קומות, קירות, מעברים, פתחים), חתך ונתונים במרחב.'],
    [done === 6, `דגמים להדפסה: ${done} מתוך 6. STL ו-3MF בתיקייה models/<מושג>/, עם המתכון שממנו נבנו.`],
    [false, 'כרטיסי פרשנות: 1 מתוך 6. לחמש התחנות האחרות יש שאלת ביקור בטיוטה.'],
    [false, 'תיק לאוצר: מידות אולם, תקציב, לוח זמנים ומפרט מסכים, עוד לא נכתבו.'],
  ];
  document.getElementById('status').innerHTML = items.map(([ok, t]) => `<li><span class="${ok ? 'ok' : 'miss'}">${ok ? 'מוכן' : 'חסר'}</span>: ${esc(t)}</li>`).join('');
  document.getElementById('srcList').innerHTML = ORDER.map(slug => {
    const c = d.concepts.find(x => x.slug === slug); if (!c) return '';
    return `<div class="srcrow"><b>${esc(c.name)}</b>
      <div>כלל: <a href="${esc(c.rule.source.href)}" target="_blank" rel="noopener">${esc(c.rule.source.label)}</a></div>
      <div>תקדים: ${c.precedent.source?.href ? `<a href="${esc(c.precedent.source.href)}" target="_blank" rel="noopener">${esc(c.precedent.source.label)}</a>` : esc(c.precedent.name.latin)}</div>
      <div>ציטוט: ${c.quote ? `${esc(c.quote.by.he)}, ${esc(c.quote.work)}, ${esc(c.quote.year)}` : 'אין ציטוט עם מקור מאומת. נשאר חור גלוי.'}</div></div>`;
  }).join('') + `<p class="note">קובצי הגשר: <a href="${SRC.musag[0]}" target="_blank" rel="noopener">מושג מתמטי</a> · <a href="${SRC.chai[0]}" target="_blank" rel="noopener">מודל חי</a> · הגרסה הראשונה: <a href="https://make-your-app-17.lovable.app/" target="_blank" rel="noopener">MathArch</a></p>`;
  const integral = d.concepts.find(x => x.slug === 'integral');
  if (integral) document.getElementById('coverHaiku').innerHTML = integral.haiku.lines.map(esc).join('<br>') + `<small>${esc(integral.haiku.note)}</small>`;
}

const [m, ch] = await Promise.all([load(SRC.musag), load(SRC.chai)]);
await hall.init(m.data, ch.data);
fillDocs(m.data, ch.data, { musag: m.live, chai: ch.live });
addEventListener('hashchange', route);
route();
