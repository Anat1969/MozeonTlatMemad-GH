// המודל האדריכלי של כל תחנה: מרחב מחיה, לא פסל.
// הצורה נלקחת מהמתכון של "מודל חי" (bridge.json, השדה architecture). מעליה שכבה של DNA של בניין:
// גובה קומה, עובי קיר או קליפה, מעברים ופתחים, כמו bare.mode, bare.floor ו-bare.openings במודל חי.
// כל בניין מחזיר נתונים במרחב: שטח רצפה, גובה חופשי, אור טבעי, ונתון אחד שמחבר אותו בחזרה למושג.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const PHI = (1 + Math.sqrt(5)) / 2;
const SLAB = .3;                 // עובי תקרה, מ'
const DOOR = { w: 1.2, h: 2.3 };  // פתח מעבר, מ'
// ספים: הנחות עבודה של המוזיאון, לבדיקה מול התקנות ולא ציטוט שלהן
export const LIMITS = { freeHeight: 2.5, light: .10, width: 2.5, ramp: 1 / 12, support: 4.5, depth: 7.5, walk: 2.2 };

export function mulberry32(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const isPrime = n => { if (n < 2) return false; for (let d = 2; d * d <= n; d++) if (n % d === 0) return false; return true; };
export const fmt = (v, d = 1) => Number(v).toLocaleString('he-IL', { maximumFractionDigits: d, minimumFractionDigits: 0 });
const pct = v => fmt(v * 100, 0) + '%';

// ---------- כלי בנייה ----------
// תיבה: {x, z} מרכז בתוכנית, y תחתית, w רוחב ב-x, d עומק ב-z, h גובה
function instanced(list, material) {
  const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, .5, 0);
  const mesh = new THREE.InstancedMesh(geo, material, Math.max(1, list.length));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  list.forEach((b, i) => { m.compose(new THREE.Vector3(b.x, b.y || 0, b.z), q, new THREE.Vector3(Math.max(b.w, .001), Math.max(b.h, .001), Math.max(b.d, .001))); mesh.setMatrixAt(i, m); });
  mesh.count = list.length; mesh.castShadow = mesh.receiveShadow = true; return mesh;
}
function assemble(solid, glass, mats, extra = []) {
  const g = new THREE.Group();
  if (solid.length) g.add(instanced(solid, mats.solid));
  if (glass.length && mats.glass) { const gl = instanced(glass, mats.glass); gl.castShadow = false; g.add(gl); }
  extra.forEach(m => g.add(m));
  return g;
}
const toMats = m => (m && m.isMaterial ? { solid: m, glass: null } : m);

// קיר אנכי עם פתחים. axis 'x': הקיר רץ לאורך x ועוביו ב-z סביב c. axis 'z': הפוך.
// holes: [{a0, a1, y0, y1, glass}] בטווח לאורך הקיר ובגובה. החלק המלא מתפרק לתאים, ותאים צמודים בשורה מתאחדים.
function wall(solid, glass, o) {
  const holes = (o.holes || []).map(h => ({ ...h, a0: Math.max(o.a0, h.a0), a1: Math.min(o.a1, h.a1), y0: Math.max(o.y0, h.y0), y1: Math.min(o.y1, h.y1) })).filter(h => h.a1 > h.a0 && h.y1 > h.y0);
  const as = [...new Set([o.a0, o.a1, ...holes.flatMap(h => [h.a0, h.a1])])].sort((a, b) => a - b);
  const ys = [...new Set([o.y0, o.y1, ...holes.flatMap(h => [h.y0, h.y1])])].sort((a, b) => a - b);
  const push = (a0, a1, y0, y1, t, list) => list.push(o.axis === 'x'
    ? { x: (a0 + a1) / 2, z: o.c, w: a1 - a0, d: t, y: y0, h: y1 - y0 }
    : { x: o.c, z: (a0 + a1) / 2, w: t, d: a1 - a0, y: y0, h: y1 - y0 });
  for (let j = 0; j < ys.length - 1; j++) {
    let run = null; const ym = (ys[j] + ys[j + 1]) / 2;
    for (let i = 0; i < as.length - 1; i++) {
      const am = (as[i] + as[i + 1]) / 2;
      const hole = holes.some(h => am > h.a0 && am < h.a1 && ym > h.y0 && ym < h.y1);
      if (!hole) { if (run) run[1] = as[i + 1]; else run = [as[i], as[i + 1]]; }
      else if (run) { push(run[0], run[1], ys[j], ys[j + 1], o.t, solid); run = null; }
    }
    if (run) push(run[0], run[1], ys[j], ys[j + 1], o.t, solid);
  }
  holes.filter(h => h.glass).forEach(h => push(h.a0, h.a1, h.y0, h.y1, .04, glass));
}
// פס חלון בקומה: אדן, זכוכית, משקוף. מחזיר את שטח הזכוכית.
function ribbon(fh, ratio, y) {
  const wh = Math.min(fh - SLAB - .2, ratio * fh), sill = Math.max(.1, (fh - SLAB - wh) * .55);
  return { y0: y + sill, y1: y + sill + wh, h: wh };
}

// קליפה בעובי אחיד סביב משטח פרמטרי f(u,v), עם מסכה שמשאירה רק את מה שבנוי.
// אותו עיקרון כמו bare.mode shell במודל חי: היסט לאורך הנורמל לשני הצדדים, ושפה סוגרת בכל פתח.
// seam: במשטח שנסגר ב-u עם היפוך או הזזה של v (קליין, מביוס), איזה תא j נמצא מעבר לתפר
function shell(f, nu, nv, t, keep, { closedU = false, closedV = true, seam = null } = {}) {
  const P = []; for (let i = 0; i <= nu; i++) { const row = []; for (let j = 0; j <= nv; j++) row.push(f(i / nu, j / nv)); P.push(row); }
  const at = (i, j) => { if (closedV) j = (j + nv) % nv; if (closedU) i = (i + nu) % nu; i = Math.min(nu, Math.max(0, i)); j = Math.min(nv, Math.max(0, j)); return P[i][j]; };
  // הנורמל מהפונקציה עצמה ולא משכני הרשת: כך הוא רציף גם בתפר של משטח סגור או חד־צדדי (מביוס, קליין),
  // ושני צדי התפר נפגשים באותן נקודות. זה מה שהופך את הקליפה לגוף אטום להדפסה.
  const eps = 1e-4;
  const N = P.map((row, i) => row.map((p, j) => {
    const u = i / nu, v = j / nv;
    const w = x => (closedV ? ((x % 1) + 1) % 1 : x); // v מחזורי: הפונקציה מוגדרת רק ב-[0,1)
    const du = f(u + eps, w(v)).sub(f(u - eps, w(v))), dv = f(u, w(v + eps)).sub(f(u, w(v - eps)));
    const n = du.cross(dv); return n.lengthSq() > 1e-18 ? n.normalize() : new THREE.Vector3(0, 1, 0);
  }));
  const kept = []; for (let i = 0; i < nu; i++) { kept.push([]); for (let j = 0; j < nv; j++) kept[i].push(keep((i + .5) / nu, (j + .5) / nv, P[i][j])); }
  const isKept = (i, j) => { if (closedU) { if (seam && (i < 0 || i >= nu)) j = seam(j); i = (i + nu) % nu; } if (closedV) j = (j + nv) % nv; return i >= 0 && j >= 0 && i < nu && j < nv && kept[i][j]; };
  const pos = [], h = t / 2;
  const o = (i, j) => P[i][j].clone().addScaledVector(N[i][j], h), n = (i, j) => P[i][j].clone().addScaledVector(N[i][j], -h);
  const quad = (a, b, c, d) => { pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z); };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    if (!kept[i][j]) continue;
    quad(o(i, j), o(i + 1, j), o(i + 1, j + 1), o(i, j + 1));
    quad(n(i, j), n(i, j + 1), n(i + 1, j + 1), n(i + 1, j));
    // שפה: קיר דק בין שני הצדדים, בכל מקום שהשכן חסר
    if (!isKept(i - 1, j)) quad(o(i, j), o(i, j + 1), n(i, j + 1), n(i, j));
    if (!isKept(i + 1, j)) quad(o(i + 1, j + 1), o(i + 1, j), n(i + 1, j), n(i + 1, j + 1));
    if (!isKept(i, j - 1)) quad(o(i + 1, j), o(i, j), n(i, j), n(i + 1, j));
    if (!isKept(i, j + 1)) quad(o(i, j + 1), o(i + 1, j + 1), n(i + 1, j + 1), n(i, j + 1));
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
  return geo;
}
function meshOf(geo, mat) { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; return m; }
// חלוקה של מעברים לאורך לולאה או מסלול: האם u בתוך אחד מ-count פתחים ברוחב w (בשבר מהאורך)
const inPassage = (u, count, w, offset = 0) => count > 0 && Array.from({ length: count }, (_, k) => (k + .5) / count + offset).some(c => { const d = Math.abs(((u - c) % 1 + 1.5) % 1 - .5); return d < w / 2; });

// ---------- נתונים משותפים ----------
const dna = {
  floorH: (v = 3.2) => ({ k: 'floorH', g: 'dna', label: 'גובה קומה', unit: 'מ\'', min: 2.6, max: 5, step: .1, v, why: `מרצפה לרצפה. הגובה החופשי הוא הערך פחות תקרה של ${SLAB} מ'.` }),
  wall: (v = .3, label = 'עובי קיר') => ({ k: 'wall', g: 'dna', label, unit: 'מ\'', min: .15, max: 1.2, step: .05, v, why: 'עבה יותר: מסה תרמית וצל. דק יותר: יותר שטח פנימי.' }),
  passages: (v, label, why, max = 6) => ({ k: 'passages', g: 'dna', label, unit: '', min: 0, max, step: 1, v, why }),
  openings: (v = .35, why = 'החלק מגובה הקומה שנפתח לחלון בקירות החוץ. אור ואוורור מול פרטיות וחום.') => ({ k: 'openings', g: 'dna', label: 'פתחים', unit: '', min: 0, max: .7, step: .05, v, why, pct: true }),
};
function common(m) {
  const out = [{ label: 'שטח רצפה', v: fmt(m.area, 0), unit: 'מ"ר', note: m.areaNote }];
  if (m.free != null) out.push({ label: 'גובה חופשי', v: fmt(m.free, 2), unit: 'מ\'', note: m.free < LIMITS.freeHeight ? `נמוך מ-${LIMITS.freeHeight} מ' לחדר מגורים.` : 'מעל הסף לחדר מגורים.', warn: m.free < LIMITS.freeHeight });
  if (m.light != null) out.push({ label: 'אור טבעי', v: pct(m.light), unit: 'מהרצפה', note: m.light < LIMITS.light ? `שטח החלונות קטן מ-${pct(LIMITS.light)} משטח הרצפה.` : `שטח חלונות ${fmt(m.glassArea, 0)} מ"ר.`, warn: m.light < LIMITS.light });
  return out;
}

// ---------- ששת הבניינים ----------
export const ARCH = {
  // אינטגרל: הקירות הם סכום רימן, והחיים מתקיימים בפסים שביניהם
  integral: {
    modelId: 'riemann', recipe: 'riemann-accumulation-pavilion',
    name: 'בית הצבירה', use: 'מגורים ותרבות בפסים', context: 'כיכר עירונית',
    maxim: 'השלם הוא סכום של צעדים קטנים.',
    insight: 'כל פס בין שני קירות הוא בית בגובה הקשת. כמה שיותר פסים, הבניין קרוב יותר לעקומה, אבל כל בית צר יותר: זה הוויכוח בין האינטגרל למגורים.',
    params: [
      { k: 'count', g: 'shape', label: 'מספר קירות', unit: '', min: 4, max: 60, step: 1, v: 12, rec: a => a.generator.params.count, why: 'יותר קירות מקרבים את הסכום לאינטגרל, ומצרים כל בית.' },
      { k: 'length', g: 'shape', label: 'אורך הבניין', unit: 'מ\'', min: 20, max: 120, step: 1, v: 60, rec: a => a.generator.params.length, why: 'הקטע שעליו מחשבים את האינטגרל.' },
      { k: 'peak', g: 'shape', label: 'גובה השיא', unit: 'מ\'', min: 6, max: 40, step: .5, v: 24, rec: a => a.generator.params.peak, why: 'גובה הקשת באמצע. ממנו נגזר מספר הקומות בכל פס.' },
      { k: 'depth', g: 'shape', label: 'עומק', unit: 'מ\'', min: 6, max: 30, step: .5, v: 14, rec: a => a.generator.params.depth, why: 'עומק כל בית מחזית לחזית. עמוק מדי, והאמצע חשוך.' },
      dna.floorH(), dna.wall(.4, 'עובי קיר נושא'),
      dna.passages(1, 'מעברים בכל קיר', 'פתחים בכל קיר ובכל קומה, שמחברים בית לבית לאורך הבניין.', 3),
      dna.openings(.4),
    ],
    plan(p) {
      const dx = p.length / p.count, h = i => Math.max(.5, p.peak * Math.sin(Math.PI * (i + .5) / p.count));
      const bays = []; for (let i = 0; i < p.count - 1; i++) { const H = Math.min(h(i), h(i + 1)); bays.push({ i, x0: (i + .5) * dx - p.length / 2 + p.wall / 2, x1: (i + 1.5) * dx - p.length / 2 - p.wall / 2, floors: Math.max(0, Math.floor((H - SLAB) / p.floorH)) }); }
      return { dx, h, bays, width: dx - p.wall };
    },
    build(p, mats) {
      mats = toMats(mats); const S = [], G = [], { dx, h, bays } = this.plan(p), D = p.depth;
      for (let i = 0; i < p.count; i++) {
        const x = (i + .5) * dx - p.length / 2, left = bays[i - 1], right = bays[i];
        const floors = Math.min(left ? left.floors : 0, right ? right.floors : 0), holes = [];
        for (let k = 0; k < floors; k++) for (let n = 0; n < p.passages; n++) { const zc = -D / 2 + D * (n + 1) / (p.passages + 1); holes.push({ a0: zc - DOOR.w / 2, a1: zc + DOOR.w / 2, y0: k * p.floorH, y1: k * p.floorH + DOOR.h }); }
        wall(S, G, { axis: 'z', c: x, a0: -D / 2, a1: D / 2, y0: 0, y1: h(i), t: p.wall, holes });
      }
      bays.forEach(b => {
        for (let k = 1; k <= b.floors; k++) S.push({ x: (b.x0 + b.x1) / 2, z: 0, w: b.x1 - b.x0, d: D, y: k * p.floorH - SLAB, h: SLAB });
        [-1, 1].forEach(side => {
          const holes = [];
          for (let k = 0; k < b.floors; k++) {
            const r = ribbon(p.floorH, p.openings, k * p.floorH);
            if (k === 0 && side === 1) holes.push({ a0: (b.x0 + b.x1) / 2 - DOOR.w / 2, a1: (b.x0 + b.x1) / 2 + DOOR.w / 2, y0: 0, y1: DOOR.h });
            if (p.openings > 0) holes.push({ a0: b.x0 + .3, a1: b.x1 - .3, y0: r.y0, y1: r.y1, glass: true });
          }
          if (b.floors) wall(S, G, { axis: 'x', c: side * (D / 2 - .1), a0: b.x0, a1: b.x1, y0: 0, y1: b.floors * p.floorH, t: .2, holes });
        });
      });
      return assemble(S, G, mats);
    },
    metrics(p) {
      const { dx, bays, width } = this.plan(p), D = p.depth;
      let area = 0, glassA = 0; bays.forEach(b => { area += b.floors * (b.x1 - b.x0) * D; glassA += b.floors * 2 * Math.max(0, b.x1 - b.x0 - .6) * ribbon(p.floorH, p.openings, 0).h; });
      let sum = 0; for (let i = 0; i < p.count; i++) sum += p.peak * Math.sin(Math.PI * (i + .5) / p.count) * dx;
      const exact = p.peak * p.length * 2 / Math.PI;
      return [
        ...common({ area, free: p.floorH - SLAB, light: area ? glassA / area : 0, glassArea: glassA, areaNote: `${bays.filter(b => b.floors).length} בתים, עד ${Math.max(...bays.map(b => b.floors))} קומות` }),
        { label: 'רוחב בית', v: fmt(width, 2), unit: 'מ\'', note: width < LIMITS.width ? `צר מ-${LIMITS.width} מ': פס שאי אפשר לגור בו.` : 'רוחב של חדר.', warn: width < LIMITS.width },
        { label: 'סטייה מהאינטגרל', v: fmt(Math.abs(sum - exact) / exact * 100, 2), unit: '%', note: 'הסכום של הקירות מול השטח שמתחת לקשת.' },
      ];
    },
    camera: p => ({ pos: [p.length * .55, p.peak * .9, p.length * .75], target: [0, p.peak * .3, 0] }),
  },

  // מספר ראשוני: היכל עמודים. הראשוניים נושאים, וכל השאר פתוח
  prime: {
    modelId: 'ulam_spiral', recipe: 'ulam-prime-grove',
    name: 'היכל הראשוניים', use: 'ספרייה ומרחב עבודה', context: 'פארק',
    maxim: 'מה שאי אפשר לחלק, מסתדר בקו.',
    insight: 'רק במספר ראשוני עומד עמוד, והתקרות נשענות עליהם. ליד המרכז העמודים צפופים, ובשוליים הם מתרחקים: המתמטיקה קובעת איפה אפשר לפתוח אולם גדול.',
    params: [
      { k: 'side', g: 'shape', label: 'צלע הספירלה', unit: 'תאים', min: 5, max: 31, step: 2, v: 15, rec: a => a.generator.params.side, why: 'המספרים עד צלע בריבוע. הספירלה גדלה, והראשוניים נעשים דלילים.' },
      { k: 'cell', g: 'shape', label: 'גודל תא', unit: 'מ\'', min: 1.5, max: 8, step: .1, v: 3.6, rec: a => a.generator.params.cell, why: 'המרחק בין שני מספרים סמוכים. הוא קובע את הרשת של הבניין.' },
      { k: 'fill', g: 'shape', label: 'עובי עמוד', unit: 'מהתא', min: .08, max: .6, step: .01, v: .14, rec: a => a.generator.params.fill, why: 'החלק של התא שהעמוד תופס.', pct: true },
      { k: 'floors', g: 'dna', label: 'קומות', unit: '', min: 1, max: 8, step: 1, v: 3, why: 'כל קומה היא תקרה שלמה על אותם עמודים.' },
      dna.floorH(3.6),
      { k: 'atrium', g: 'dna', label: 'חצר פנימית', unit: 'תאים', min: 0, max: 9, step: 1, v: 3, why: 'פתח בכל התקרות סביב המספר 1, שאינו ראשוני. האור יורד לעומק הבניין.' },
      dna.passages(4, 'כניסות', 'פתחים בקומת הקרקע, מחולקים על ארבע החזיתות.', 8),
      dna.openings(.45),
    ],
    cells(p) {
      const N = p.side * p.side, cells = []; let x = 0, z = 0, dx = 1, dz = 0, run = 1, done = 0, turns = 0;
      for (let k = 1; k <= N; k++) { cells.push([x, z, k]); x += dx; z += dz; if (++done === run) { done = 0; [dx, dz] = [-dz, dx]; if (++turns % 2 === 0) run++; } }
      const xs = cells.map(c => c[0]), zs = cells.map(c => c[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
      return cells.map(([i, j, n]) => ({ x: (i - cx) * p.cell, z: (j - cz) * p.cell, n, prime: isPrime(n) }));
    },
    geo(p) {
      const S = p.side * p.cell, half = S / 2, A = p.atrium ? (p.atrium * p.cell) / 2 : 0;
      const c1 = this.cells(p)[0];
      const inAtrium = c => A && Math.abs(c.x - c1.x) < A && Math.abs(c.z - c1.z) < A;
      const cols = this.cells(p).filter(c => c.prime && !inAtrium(c));
      return { S, half, A, c1, cols };
    },
    build(p, mats) {
      mats = toMats(mats); const Sd = [], G = [], { S, half, A, c1, cols } = this.geo(p), H = p.floors * p.floorH, cw = p.fill * p.cell;
      // העמודים עולים קומה מעל הגג, כפרגולה: הדפוס של הראשוניים נקרא גם מבחוץ
      cols.forEach(c => Sd.push({ x: c.x, z: c.z, w: cw, d: cw, y: 0, h: H + p.floorH }));
      for (let k = 1; k <= p.floors; k++) {
        const y = k * p.floorH - SLAB;
        if (!A) Sd.push({ x: 0, z: 0, w: S, d: S, y, h: SLAB });
        else {
          const ax0 = c1.x - A, ax1 = c1.x + A, az0 = c1.z - A, az1 = c1.z + A;
          Sd.push({ x: (-half + ax0) / 2, z: 0, w: ax0 + half, d: S, y, h: SLAB }, { x: (ax1 + half) / 2, z: 0, w: half - ax1, d: S, y, h: SLAB });
          Sd.push({ x: c1.x, z: (-half + az0) / 2, w: 2 * A, d: az0 + half, y, h: SLAB }, { x: c1.x, z: (az1 + half) / 2, w: 2 * A, d: half - az1, y, h: SLAB });
        }
      }
      const perSide = [0, 1, 2, 3].map(s => Math.floor(p.passages / 4) + (s < p.passages % 4 ? 1 : 0));
      [[ 'x', half], ['x', -half], ['z', half], ['z', -half]].forEach(([axis, c], s) => {
        const holes = [];
        for (let k = 0; k < p.floors; k++) { const r = ribbon(p.floorH, p.openings, k * p.floorH); if (p.openings > 0) holes.push({ a0: -half + .4, a1: half - .4, y0: r.y0, y1: r.y1, glass: true }); }
        for (let n = 0; n < perSide[s]; n++) { const a = -half + S * (n + 1) / (perSide[s] + 1); holes.push({ a0: a - DOOR.w, a1: a + DOOR.w, y0: 0, y1: DOOR.h + .3 }); }
        wall(Sd, G, { axis, c: c - Math.sign(c) * .12, a0: -half, a1: half, y0: 0, y1: H, t: .24, holes });
      });
      return assemble(Sd, G, mats);
    },
    metrics(p) {
      const { S, half, A, c1, cols } = this.geo(p);
      const area = p.floors * (S * S - 4 * A * A);
      const glassA = p.floors * 4 * (S - .8) * ribbon(p.floorH, p.openings, 0).h;
      // הנקודה הרחוקה ביותר מתמיכה (עמוד או קיר חוץ), והנקודה הרחוקה ביותר מאור (חזית או חצר)
      let far = 0, deep = 0; const step = Math.max(.5, S / 60);
      for (let x = -half + step / 2; x < half; x += step) for (let z = -half + step / 2; z < half; z += step) {
        if (A && Math.abs(x - c1.x) < A && Math.abs(z - c1.z) < A) continue;
        let d = Math.min(half - Math.abs(x), half - Math.abs(z));
        for (const c of cols) d = Math.min(d, Math.hypot(x - c.x, z - c.z));
        far = Math.max(far, d);
        let l = Math.min(half - Math.abs(x), half - Math.abs(z));
        if (A) l = Math.min(l, Math.max(Math.abs(x - c1.x) - A, Math.abs(z - c1.z) - A));
        deep = Math.max(deep, l);
      }
      return [
        ...common({ area, free: p.floorH - SLAB, light: glassA / area, glassArea: glassA, areaNote: `${p.floors} קומות של ${fmt(S, 1)} על ${fmt(S, 1)} מ'` }),
        { label: 'עמודים ראשוניים', v: fmt(cols.length, 0), unit: '', note: `הערכת משפט המספרים הראשוניים: ${fmt(p.side ** 2 / Math.log(p.side ** 2), 0)}` },
        { label: 'מרחק מרבי לתמיכה', v: fmt(far, 1), unit: 'מ\'', note: far > LIMITS.support ? `מעל ${LIMITS.support} מ': תקרה שטוחה תצטרך קורות.` : 'תקרה שטוחה מספיקה.', warn: far > LIMITS.support },
        { label: 'עומק מהאור', v: fmt(deep, 1), unit: 'מ\'', note: deep > LIMITS.depth ? `מעל ${LIMITS.depth} מ' מחלון או מחצר: אמצע חשוך. הגדלת החצר פותרת.` : 'כל נקודה קרובה לחלון או לחצר.', warn: deep > LIMITS.depth },
      ];
    },
    camera: p => { const s = p.side * p.cell; return { pos: [s * .7, s * .7, s * .9], target: [0, p.floors * p.floorH * .3, 0] }; },
  },

  // יחס הזהב: מגדל־רמפה. צינור חלול שמתכנס פי φ בכל סיבוב, עם רצפה בפנים
  'golden-ratio': {
    modelId: 'golden_spiral', recipe: 'golden-ratio',
    name: 'המגדל המתכנס', use: 'מגדל תצפית ורמפת תערוכה', context: 'גבעות לס',
    maxim: 'מה שמתכנס בקצב קבוע לא נגמר, הוא רק מתרחק.',
    insight: 'הולכים בתוך הזרוע, על רצפה שעולה עם הסליל. בכל סיבוב הצינור קטן פי φ, ולכן בשלב מסוים אדם כבר לא עובר: יחס הזהב קובע איפה נגמר הבניין ומתחיל הפסל.',
    params: [
      { k: 'R', g: 'shape', label: 'רדיוס הסליל', unit: 'מ\'', min: 4, max: 30, step: .5, v: 14, rec: a => a.generator.params.path.R, why: 'מהציר למרכז הזרוע. סליל רחב יותר, שיפוע מתון יותר.' },
      { k: 'pitch', g: 'shape', label: 'פסיעה', unit: 'מ\'', min: 3, max: 20, step: .01, v: 9.708, rec: a => a.generator.params.path.pitch, why: 'העלייה בסיבוב אחד. היא קובעת את שיפוע הרמפה.' },
      { k: 'turns', g: 'shape', label: 'סיבובים', unit: '', min: 1, max: 5, step: .5, v: 3, rec: a => a.generator.params.path.turns, why: 'כמה פעמים הזרוע מקיפה את הציר.' },
      { k: 'a', g: 'shape', label: 'רדיוס הזרוע בבסיס', unit: 'מ\'', min: 1, max: 5, step: .1, v: 2.6, rec: a => a.generator.params.section.a, why: 'גודל החלל שבו הולכים, בתחתית המגדל.' },
      { k: 'scale', g: 'shape', label: 'התכנסות', unit: '', min: .1, max: 1, step: .001, v: .236, rec: a => a.generator.params.scale_along_path, why: 'הזרוע בראש ביחס לבסיס. 0.236 = φ בחזקת 3־: בכל סיבוב פי φ.' },
      { k: 'floor', g: 'dna', label: 'מפלס רצפה', unit: 'מהרדיוס', min: -.8, max: -.1, step: .05, v: -.55, why: 'כמו bare.floor.level במודל חי. נמוך: רצפה צרה ותקרה גבוהה. גבוה: רצפה רחבה ותקרה נמוכה.' },
      dna.wall(.25, 'עובי קליפה'),
      dna.passages(3, 'כניסות', 'חתכים בדופן החיצונית, ליד הרצפה, לאורך המגדל.', 8),
      dna.openings(.3, 'רוחב פס האור בגג הזרוע, כמו openings.slots במודל חי. הוא עולה עם הסליל.'),
    ],
    frame(p, u) {
      const t = u * TAU * p.turns, s = Math.pow(p.scale, u);
      const c = new THREE.Vector3(p.R * Math.cos(t), p.a + p.pitch * t / TAU, p.R * Math.sin(t));
      return { c, r: p.a * s, N: new THREE.Vector3(Math.cos(t), 0, Math.sin(t)), B: new THREE.Vector3(0, 1, 0) };
    },
    build(p, mats) {
      mats = toMats(mats); const L = p.turns * Math.hypot(TAU * p.R, p.pitch), nu = Math.round(90 * p.turns);
      const geo = shell((u, v) => { const f = this.frame(p, u), al = v * TAU; return f.c.clone().addScaledVector(f.B, f.r * Math.cos(al)).addScaledVector(f.N, f.r * Math.sin(al)); },
        nu, 40, p.wall, (u, v) => {
          const al = v * TAU, top = Math.abs(((al + Math.PI) % TAU) - Math.PI);
          if (p.openings > 0 && top < p.openings * Math.PI / 2) return false;
          const side = Math.abs(al - Math.PI / 2);
          if (inPassage(u, p.passages, 1.6 / L) && side < .7 && Math.cos(al) > p.floor - .05) return false;
          return true;
        }, { closedV: true });
      // הרצפה: רצועה אופקית בתוך הצינור, ברוחב המיתר במפלס שנבחר
      const fp = []; for (let i = 0; i <= nu; i++) { const f = this.frame(p, i / nu), y = f.c.y + p.floor * f.r, w = f.r * Math.sqrt(1 - p.floor ** 2) - p.wall / 2; fp.push([f.c.clone().addScaledVector(f.N, -w).setY(y), f.c.clone().addScaledVector(f.N, w).setY(y)]); }
      const pos = []; const q = (a, b, c, d) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
      // לוח סגור בעובי 0.25 מ': פני הרצפה, התחתית, שני הצדדים ושני הקצוות
      const dn = v => v.clone().setY(v.y - .25);
      for (let i = 0; i < nu; i++) { const [a, b] = fp[i], [c, d] = fp[i + 1]; q(a, c, d, b); q(dn(a), dn(b), dn(d), dn(c)); q(a, dn(a), dn(c), c); q(b, d, dn(d), dn(b)); }
      { const [a, b] = fp[0], [c, d] = fp[nu]; q(a, b, dn(b), dn(a)); q(c, dn(c), dn(d), d); }
      const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.computeVertexNormals();
      return assemble([], [], mats, [meshOf(geo, mats.solid), meshOf(fg, mats.solid)]);
    },
    metrics(p) {
      const L = p.turns * Math.hypot(TAU * p.R, p.pitch), n = 200; let walk = 0, area = 0, glassA = 0;
      for (let i = 0; i < n; i++) {
        const r = p.a * Math.pow(p.scale, (i + .5) / n), free = r * (1 - p.floor) - p.wall, w = 2 * r * Math.sqrt(1 - p.floor ** 2) - p.wall;
        if (free >= LIMITS.walk && w >= .9) { walk += L / n; area += w * L / n; glassA += 2 * r * Math.sin(p.openings * Math.PI / 2) * L / n; }
      }
      const slope = p.pitch / (TAU * p.R), H = p.a + p.pitch * p.turns + p.a * p.scale, perTurn = Math.pow(p.scale, -1 / p.turns);
      return [
        ...common({ area, light: area ? glassA / area : 0, glassArea: glassA, areaNote: 'רק בחלק שבו אדם עומד זקוף' }),
        { label: 'אורך שמיש', v: pct(walk / L), unit: 'מהזרוע', note: `${fmt(walk, 0)} מ' מתוך ${fmt(L, 0)} מ', עם גובה של ${LIMITS.walk} מ' לפחות. מעבר לזה, פסל.`, warn: walk / L < .5 },
        { label: 'שיפוע הרמפה', v: pct(slope), unit: '', note: slope > LIMITS.ramp ? `תלול מ-1:12 (${pct(LIMITS.ramp)}): קשה לכיסא גלגלים. רדיוס גדול יותר מתון יותר.` : 'נגיש: עד 1:12.', warn: slope > LIMITS.ramp },
        { label: 'יחס בין סיבובים', v: fmt(perTurn, 3), unit: '', note: `גובה המגדל ${fmt(H, 1)} מ'. ${Math.abs(perTurn - PHI) < .01 ? 'היחס שווה ל-φ.' : `φ = ${fmt(PHI, 3)}`}` },
      ];
    },
    camera: p => { const H = p.pitch * p.turns; return { pos: [p.R * 4, H * .7, p.R * 4], target: [0, H * .42, 0] }; },
  },

  // רצועת מביוס: גלריה מעגלית. חתך מלבני חלול שמסתובב חצי סיבוב, והרצפה הופכת לקיר
  mobius: {
    modelId: 'mobius', recipe: 'mobius-strip',
    name: 'הגלריה שאין לה צד', use: 'גלריה מעגלית מוגבהת', context: 'פארק עירוני',
    maxim: 'הצד השני הוא רק עוד צעד באותו כיוון.',
    insight: 'החתך במתכון הוא רצועה דקה. כאן הוא חלל מלבני חלול: הולכים בפנים, והרצפה מסתובבת לאט עד שהיא הופכת לקיר. רק בחלק מהלולאה אפשר לעמוד על רצפה ישרה, וזה הנתון החשוב.',
    params: [
      { k: 'R', g: 'shape', label: 'רדיוס הטבעת', unit: 'מ\'', min: 8, max: 40, step: .5, v: 14, rec: a => a.generator.params.path.R, why: 'מהמרכז לציר הגלריה. הוא קובע את אורך ההקפה.' },
      { k: 'a', g: 'shape', label: 'חצי רוחב החתך', unit: 'מ\'', min: 1.5, max: 6, step: .1, v: 3.2, rec: a => a.generator.params.section.a, why: 'הרוחב הכולל הוא פעמיים הערך.' },
      { k: 'aspect', g: 'shape', label: 'יחס גובה לרוחב', unit: '', min: .08, max: 1, step: .01, v: .5, rec: a => a.generator.params.section.aspect, why: 'במתכון 0.08: רצועה. מעל 0.4 החתך נעשה חדר שאפשר לעמוד בו.' },
      { k: 'h', g: 'shape', label: 'גובה הציר', unit: 'מ\'', min: 2, max: 12, step: .1, v: 6, rec: a => a.bare.section_center_height, why: 'גובה מרכז החתך מהקרקע. במתכון עלה ל-6 מ\' כדי שאדם יעבור מתחת.' },
      { k: 'twist', g: 'shape', label: 'חצאי סיבוב', unit: '', min: 1, max: 5, step: 2, v: 1, rec: a => Math.round(a.generator.params.twist.turns_per_lap * 2), why: 'מספר אי־זוגי שומר על צד אחד. 1 הוא מביוס.' },
      dna.wall(.25, 'עובי קליפה'),
      dna.passages(2, 'פתחי כניסה', 'מקטעים שבהם הדפנות הצרות פתוחות לגמרי, כמו openings.passages במודל חי.', 6),
      dna.openings(.5, 'החלק מהדפנות הצרות שנפתח לזכוכית לאורך כל הלולאה.'),
    ],
    point(p, u, v) {
      const W = p.a, Hh = p.a * p.aspect, per = 4 * W + 4 * Hh; let s = v * per, x, y;
      if (s < 2 * W) { x = -W + s; y = -Hh; } else if ((s -= 2 * W) < 2 * Hh) { x = W; y = -Hh + s; } else if ((s -= 2 * Hh) < 2 * W) { x = W - s; y = Hh; } else { s -= 2 * W; x = -W; y = Hh - s; }
      const t = u * TAU, th = p.twist * Math.PI * u, X = x * Math.cos(th) - y * Math.sin(th), Y = x * Math.sin(th) + y * Math.cos(th);
      return { P: new THREE.Vector3((p.R + X) * Math.cos(t), p.h + Y, (p.R + X) * Math.sin(t)), x, y, W, Hh };
    },
    build(p, mats) {
      mats = toMats(mats); const L = TAU * p.R;
      const geo = shell((u, v) => this.point(p, u, v).P, 360, 64, p.wall, (u, v) => {
        const { x, y, W, Hh } = this.point(p, u, v), short = Math.abs(Math.abs(x) - W) < 1e-6 && Math.abs(y) < Hh;
        if (!short) return true;
        if (inPassage(u, p.passages, 3 / L)) return false;
        return Math.abs(y) > p.openings * Hh;
      }, { closedU: true, closedV: true, seam: j => (j + (Math.round(p.twist) % 2 ? 32 : 0)) % 64 });
      return assemble([], [], mats, [meshOf(geo, mats.solid)]);
    },
    metrics(p) {
      const L = TAU * p.R, flat = (4 * 10) / 180; // הרצפה אופקית בטווח של 10° סביב 0° או 90°
      const freeA = 2 * p.a * p.aspect - 2 * p.wall, freeB = 2 * p.a - 2 * p.wall;
      const area = (flat / 2) * L * (freeA >= LIMITS.walk ? 2 * p.a : 0) + (flat / 2) * L * (freeB >= LIMITS.walk ? 2 * p.a * p.aspect : 0);
      const glassA = 2 * L * p.openings * 2 * p.a * p.aspect;
      const under = p.h - Math.hypot(p.a, p.a * p.aspect) - p.wall / 2;
      return [
        ...common({ area, free: freeA, light: area ? Math.min(9.99, glassA / area) : 0, glassArea: glassA, areaNote: 'רק במקומות שבהם הרצפה אופקית' }),
        { label: 'רצפה אופקית', v: pct(flat), unit: 'מההקפה', note: `${fmt(flat * L, 0)} מ' מתוך ${fmt(L, 0)} מ'. בשאר הלולאה הולכים על משטח נוטה, ובאמצע על הקיר.`, warn: true },
        { label: 'מעבר מתחת לגלריה', v: fmt(Math.max(0, under), 2), unit: 'מ\'', note: under < LIMITS.walk ? 'אדם לא עובר מתחת בכל מקום.' : 'אדם עובר מתחת בכל נקודה.', warn: under < LIMITS.walk },
        { label: 'צדדים', v: p.twist % 2 ? '1' : '2', unit: '', note: 'מספר אי־זוגי של חצאי סיבוב: צד אחד ושפה אחת.' },
      ];
    },
    camera: p => ({ pos: [p.R * 1.6, p.R * 1.0, p.R * 1.7], target: [0, p.h * .6, 0] }),
  },

  // אנטרופיה: שכונה. הילוך מקרי על רשת, וכל ביקור מוסיף קומה
  entropy: {
    modelId: 'random_walk', recipe: 'random-walk-wall',
    name: 'שכונת ההילוך', use: 'שכונת מגורים', context: 'גדת נחל',
    maxim: 'אי־סדר מתפשט לאט.',
    insight: 'כל צעד של ההילוך הוא חדר, וכל חזרה לאותו מקום מוסיפה קומה. החדרים מתחברים לבתים כשהם נוגעים זה בזה. המרכז צפוף וגבוה, והשוליים נמוכים ומפוזרים, כמו עיר שצמחה בלי תוכנית.',
    params: [
      { k: 'steps', g: 'shape', label: 'צעדים', unit: '', min: 50, max: 1500, step: 50, v: 500, rec: a => a.generator.params.steps, why: 'כל צעד מוסיף חדר או קומה. ההתפשטות גדלה כשורש מספר הצעדים.' },
      { k: 'cell', g: 'shape', label: 'גודל חדר', unit: 'מ\'', min: 2.5, max: 8, step: .1, v: 4.5, rec: a => a.generator.params.cell, why: 'צלע החדר בתוכנית. במתכון 1.6 מ\', לבנה. כאן חדר.' },
      { k: 'perFloor', g: 'shape', label: 'ביקורים לקומה', unit: '', min: 1, max: 8, step: 1, v: 3, rec: () => Math.round(3.2 / .5), why: 'כמה חזרות למקום מוסיפות קומה. במתכון: 0.5 מ\' לביקור, כלומר קומה כל 6 ביקורים.' },
      { k: 'seed', g: 'shape', label: 'זרע', unit: '', min: 1, max: 99, step: 1, v: 7, rec: a => a.generator.params.seed, why: 'אותו זרע, אותה שכונה. זרע אחר, הילוך אחר.' },
      dna.floorH(3), dna.wall(.25),
      dna.passages(1, 'כניסות לבית', 'פתחי כניסה בקומת הקרקע של כל בית, בקיר החוץ.', 4),
      dna.openings(.35),
    ],
    walk(p) {
      const rnd = mulberry32(p.seed), visits = new Map(); let i = 0, j = 0;
      const visit = () => { const k = i + ',' + j; const v = visits.get(k); if (v) v.n++; else visits.set(k, { i, j, n: 1 }); };
      visit();
      for (let s = 0; s < p.steps; s++) { const r = Math.floor(rnd() * 4); if (r === 0) i++; else if (r === 1) i--; else if (r === 2) j++; else j--; visit(); }
      const cells = [...visits.values()], xs = cells.map(v => v.i), zs = cells.map(v => v.j);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
      cells.forEach(v => { v.f = Math.max(1, Math.ceil(v.n / p.perFloor)); v.x = (v.i - cx) * p.cell; v.z = (v.j - cz) * p.cell; });
      const at = new Map(cells.map(v => [v.i + ',' + v.j, v]));
      return { cells, at };
    },
    houses(cells, at) {
      const seen = new Set(), out = [];
      for (const c of cells) {
        const key = c.i + ',' + c.j; if (seen.has(key)) continue;
        const q = [c], g = []; seen.add(key);
        while (q.length) { const v = q.pop(); g.push(v); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => { const k = (v.i + a) + ',' + (v.j + b); if (at.has(k) && !seen.has(k)) { seen.add(k); q.push(at.get(k)); } }); }
        out.push(g);
      }
      return out;
    },
    build(p, mats) {
      mats = toMats(mats); const S = [], G = [], { cells, at } = this.walk(p), c = p.cell, half = c / 2, fh = p.floorH;
      const doors = new Set(); this.houses(cells, at).forEach(g => {
        const ext = []; g.forEach(v => [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(d => { if (!at.has((v.i + d[0]) + ',' + (v.j + d[1]))) ext.push(v.i + ',' + v.j + ',' + d); }));
        for (let n = 0; n < Math.min(p.passages, ext.length); n++) doors.add(ext[Math.floor(n * ext.length / Math.max(1, p.passages))]);
      });
      cells.forEach(v => {
        for (let k = 1; k <= v.f; k++) S.push({ x: v.x, z: v.z, w: c, d: c, y: k * fh - SLAB, h: SLAB });
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(d => {
          const nb = at.get((v.i + d[0]) + ',' + (v.j + d[1])), from = nb ? nb.f : 0;
          if (from >= v.f) return;
          const holes = [];
          for (let k = from; k < v.f; k++) { const r = ribbon(fh, p.openings, k * fh); if (p.openings > 0) holes.push({ a0: -half + .5, a1: half - .5, y0: r.y0, y1: r.y1, glass: true }); }
          if (from === 0 && doors.has(v.i + ',' + v.j + ',' + d)) holes.push({ a0: -DOOR.w / 2, a1: DOOR.w / 2, y0: 0, y1: DOOR.h });
          const axis = d[0] ? 'z' : 'x', cc = (d[0] ? v.x : v.z) + (d[0] || d[1]) * (half - p.wall / 2), off = d[0] ? v.z : v.x;
          wall(S, G, { axis, c: cc, a0: off - half, a1: off + half, y0: from * fh, y1: v.f * fh, t: p.wall, holes: holes.map(h => ({ ...h, a0: h.a0 + off, a1: h.a1 + off })) });
        });
      });
      return assemble(S, G, mats);
    },
    metrics(p) {
      const { cells, at } = this.walk(p), c = p.cell, fh = p.floorH, houses = this.houses(cells, at);
      let area = 0, glassA = 0;
      cells.forEach(v => { area += v.f * (c - p.wall) ** 2; [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(d => { const nb = at.get((v.i + d[0]) + ',' + (v.j + d[1])); glassA += Math.max(0, v.f - (nb ? nb.f : 0)) * (c - 1) * ribbon(fh, p.openings, 0).h; }); });
      // עומק: כמה חדרים מפרידים בין חדר לקיר חוץ בקומת הקרקע
      const depth = new Map(), q = []; cells.forEach(v => { if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(d => !at.has((v.i + d[0]) + ',' + (v.j + d[1])))) { depth.set(v, 0); q.push(v); } });
      while (q.length) { const v = q.shift(); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(d => { const nb = at.get((v.i + d[0]) + ',' + (v.j + d[1])); if (nb && !depth.has(nb)) { depth.set(nb, depth.get(v) + 1); q.push(nb); } }); }
      const deep = (Math.max(0, ...depth.values()) + .5) * c, maxF = Math.max(...cells.map(v => v.f));
      return [
        ...common({ area, free: fh - SLAB, light: glassA / area, glassArea: glassA, areaNote: `${cells.length} חדרים, עד ${maxF} קומות` }),
        { label: 'בתים נפרדים', v: fmt(houses.length, 0), unit: '', note: `הגדול: ${Math.max(...houses.map(h => h.length))} חדרים. ההילוך יוצר גושים, לא שורות.` },
        { label: 'עומק מהאור', v: fmt(deep, 1), unit: 'מ\'', note: deep > LIMITS.depth ? `חדרים במרכז רחוקים מ-${LIMITS.depth} מ' מקיר חוץ: צריך חצר.` : 'כל חדר קרוב לקיר חוץ.', warn: deep > LIMITS.depth },
      ];
    },
    camera: p => { const s = Math.sqrt(p.steps) * p.cell * 1.6; return { pos: [s * .7, s * .75, s * .9], target: [0, 0, 0] }; },
  },

  // אוקסימורון: בקבוק קליין. קליפה אחת שהפנים והחוץ שלה אותו משטח, ובתוכה חלל שאפשר להיכנס אליו
  oxymoron: {
    modelId: 'klein', recipe: 'klein-bottle-pavilion',
    name: 'הטבעת שאין לה פנים', use: 'ביתן מופעים', context: 'פארק',
    maxim: 'צד אחד, בלי קצה.',
    insight: 'נכנסים דרך פתח בתחתית ומוצאים את עצמם בתוך אחת מזרועות השמינייה. ממשיכים ללכת, והזרוע מתחלפת: מי שהיה בפנים יוצא החוצה בלי לעבור דלת. הבניין סותר את עצמו, וזה הקונספט.',
    params: [
      { k: 'radius', g: 'shape', label: 'רדיוס הטבעת', unit: 'מ\'', min: 5, max: 30, step: .5, v: 12, rec: a => a.generator.params.radius, why: 'מהמרכז לציר השמינייה. קובע את החצר ואת אורך המסלול.' },
      { k: 'tube', g: 'shape', label: 'גודל השמינייה', unit: 'מ\'', min: 2, max: 8, step: .1, v: 4.2, rec: a => a.generator.params.tube, why: 'כל זרוע של השמינייה מגיעה עד פי 1.25 מהערך מהציר.' },
      dna.wall(.25, 'עובי קליפה'),
      dna.passages(4, 'כניסות', 'פתחים בקליפה עד גובה 2.6 מטר, מחולקים סביב הטבעת.', 8),
      dna.openings(.25, 'פס אור לאורך השמינייה, כמו openings.slots במודל חי.'),
    ],
    point(p, u, v) {
      const R = p.radius, a = p.tube, U = u * TAU, V = v * TAU, c = Math.cos(U / 2), s = Math.sin(U / 2);
      const rho = R + a * (c * Math.sin(V) - s * Math.sin(2 * V));
      return new THREE.Vector3(rho * Math.cos(U), 1.25 * a + a * (s * Math.sin(V) + c * Math.sin(2 * V)), rho * Math.sin(U));
    },
    build(p, mats) {
      mats = toMats(mats); const L = TAU * p.radius;
      const geo = shell((u, v) => this.point(p, u, v), 240, 72, p.wall, (u, v, P) => {
        if (inPassage(u, p.passages, 2.4 / L) && P.y < 2.6) return false;
        const d = Math.abs(v - .25); if (p.openings > 0 && d < p.openings * .08) return false;
        return true;
      }, { closedU: true, closedV: true, seam: j => 71 - j });
      return assemble([], [], mats, [meshOf(geo, mats.solid)]);
    },
    metrics(p) {
      const a = p.tube, R = p.radius, vol = (8 / 3) * a * a * TAU * R, court = 2 * (R - 1.25 * a);
      const area = 2 * (2 * a * .8) * TAU * R * .5; // רצפה בתחתית כל זרוע, בערך במחצית מההיקף: הערכה
      const glassA = 2 * p.openings * .08 * TAU * a * 1.2 * TAU * R * .5;
      return [
        ...common({ area, light: glassA / area, glassArea: glassA, areaNote: 'הערכה: רצפה בתחתית הזרועות, במחצית מההיקף' }),
        { label: 'נפח פנימי', v: fmt(vol, 0), unit: 'מ"ק', note: 'שטח השמינייה, 8/3 · a², כפול אורך הטבעת.' },
        { label: 'גובה פנימי מרבי', v: fmt(2.5 * a - 2 * p.wall, 1), unit: 'מ\'', note: 'במקום שבו הזרוע עומדת.' },
        { label: 'חצר פנימית', v: fmt(Math.max(0, court), 1), unit: 'מ\'', note: court < 6 ? 'החצר צרה: הטבעת סוגרת את עצמה.' : 'מקום להתכנס בתוך הטבעת.', warn: court < 6 },
      ];
    },
    camera: p => { const s = p.radius + 1.25 * p.tube; return { pos: [s * 1.7, s * 1.1, s * 1.9], target: [0, p.tube, 0] }; },
  },
};

// הערכים מהמתכון החי של מודל חי, כשהוא זמין. מחזיר מפה k → ערך.
export function recipeValues(def, architecture) {
  const out = {}; if (!architecture) return out;
  def.params.forEach(q => { if (!q.rec) return; try { const v = q.rec(architecture); if (Number.isFinite(v)) out[q.k] = v; } catch (e) {} });
  return out;
}

// ---------- ייצוא STL ----------
// בינארי, במילימטרים, בקנה מידה נתון (1:200 כברירת מחדל). כולל רשתות רגילות ומרובות־מופעים, בלי זכוכית.
export function toSTL(object, scale = 1 / 200) {
  const tris = [], v = new THREE.Vector3(), m = new THREE.Matrix4(), w = new THREE.Matrix4();
  object.updateMatrixWorld(true);
  object.traverse(o => {
    if (!o.isMesh || o.material?.transparent) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, pos = g.attributes.position;
    const each = mat => { for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mat); tris.push(v.x * scale * 1000, -v.z * scale * 1000, v.y * scale * 1000); } };
    if (o.isInstancedMesh) for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, m); each(w.multiplyMatrices(o.matrixWorld, m)); }
    else each(o.matrixWorld);
  });
  const n = tris.length / 9, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
  dv.setUint32(80, n, true);
  for (let t = 0; t < n; t++) { const o = 84 + t * 50; for (let k = 0; k < 9; k++) dv.setFloat32(o + 12 + k * 4, tris[t * 9 + k], true); }
  return new Blob([buf], { type: 'model/stl' });
}

// ---------- זירת המודל האדריכלי ----------
export function createSite(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.localClippingEnabled = true;
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#EEF1F2');
  const cut = new THREE.Plane(new THREE.Vector3(-1, 0, 0), Infinity); let cutF = 1, bounds = null;
  const camera = new THREE.PerspectiveCamera(40, 1, .1, 5000);
  scene.add(new THREE.HemisphereLight('#ffffff', '#c9c2b2', 1.05));
  const sun = new THREE.DirectionalLight('#fff4e0', 1.9); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = .05; scene.add(sun); scene.add(sun.target);

  // קרקע עם רשת של 1 מ' ו-10 מ', כמו במודל חי, כדי שקנה המידה יהיה קריא
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshStandardMaterial({ color: '#E4DFD3', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const g1 = new THREE.GridHelper(400, 400, '#d3ccbd', '#d8d1c3'); g1.position.y = .01; scene.add(g1);
  const g10 = new THREE.GridHelper(400, 40, '#b9ae98', '#b9ae98'); g10.position.y = .02; scene.add(g10);

  // דמות אדם 1.75 מ'
  const person = new THREE.Group();
  const pm = new THREE.MeshStandardMaterial({ color: '#23221F', roughness: .8 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.2, 1.05, 4, 10), pm); body.position.y = .2 + .525; person.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.13, 14, 10), pm); head.position.y = 1.62; person.add(head);
  person.traverse(o => { o.castShadow = true; }); scene.add(person);

  const mats = {
    solid: new THREE.MeshStandardMaterial({ color: '#E9E4DA', roughness: .75, side: THREE.DoubleSide, clippingPlanes: [cut], clipShadows: true }),
    glass: new THREE.MeshStandardMaterial({ color: '#9FB6C3', roughness: .1, metalness: .1, transparent: true, opacity: .45, depthWrite: false, clippingPlanes: [cut] }),
  };
  let building = null, anim = null, drag = null;
  const state = { target: new THREE.Vector3() }, sph = { r: 60, theta: .8, phi: 1.0 };

  function place() {
    const t = state.target;
    camera.position.set(t.x + sph.r * Math.sin(sph.phi) * Math.cos(sph.theta), t.y + sph.r * Math.cos(sph.phi), t.z + sph.r * Math.sin(sph.phi) * Math.sin(sph.theta));
    camera.lookAt(t);
  }
  function setView(pos, target, instant) {
    const p = new THREE.Vector3(...pos), t = new THREE.Vector3(...target), d = p.clone().sub(t);
    const goal = { r: d.length(), theta: Math.atan2(d.z, d.x), phi: Math.acos(d.y / d.length()), t };
    if (instant) { Object.assign(sph, goal); state.target.copy(t); place(); return; }
    anim = { k: 0, from: { ...sph, t: state.target.clone() }, to: goal };
  }
  canvas.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; anim = null; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    if (!drag) return; const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; drag = [e.clientX, e.clientY];
    sph.theta += dx * .006; sph.phi = Math.min(1.5, Math.max(.15, sph.phi - dy * .006)); place();
  });
  canvas.addEventListener('pointerup', () => { drag = null; });
  canvas.addEventListener('wheel', e => { e.preventDefault(); sph.r = Math.min(3000, Math.max(3, sph.r * (1 + e.deltaY * .001))); place(); }, { passive: false });

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  (function loop() {
    requestAnimationFrame(loop);
    if (anim) {
      anim.k = Math.min(1, anim.k + .03); const e = 1 - Math.pow(1 - anim.k, 3), f = anim.from, t = anim.to;
      sph.r = f.r + (t.r - f.r) * e; sph.theta = f.theta + (t.theta - f.theta) * e; sph.phi = f.phi + (t.phi - f.phi) * e;
      state.target.lerpVectors(f.t, t.t, e); if (anim.k >= 1) anim = null;
    }
    place(); if (canvas.clientWidth) renderer.render(scene, camera);
  })();

  const applyCut = () => { cut.constant = cutF >= .999 || !bounds ? Infinity : bounds.min.x + cutF * (bounds.max.x - bounds.min.x); };
  return {
    resize,
    current: () => building,
    // חתך: שבר מרוחב הבניין, מ-0 (הכול חתוך) עד 1 (בלי חתך). מראה את החלל מבפנים.
    setCut(f) { cutF = f; applyCut(); },
    show(def, p, reframe) {
      if (building) { scene.remove(building); building.traverse(o => o.geometry?.dispose()); }
      building = def.build(p, mats); scene.add(building);
      const box = new THREE.Box3().setFromObject(building), size = box.getSize(new THREE.Vector3()); bounds = box; applyCut();
      const reach = Math.max(size.x, size.z) / 2;
      person.position.set(box.max.x + Math.max(1.5, reach * .08), 0, box.max.z * .2);
      sun.position.set(reach * 1.5, reach * 2.5 + 10, reach * .8); sun.target.position.set(0, 0, 0);
      const sc = sun.shadow.camera, ext = reach * 1.6 + size.y; Object.assign(sc, { left: -ext, right: ext, top: ext, bottom: -ext, far: ext * 6 }); sc.updateProjectionMatrix();
      if (reframe) {
        // מסגור אוטומטי: כל הבניין והדמות בתמונה, מהכיוון שהמתכון מציע
        resize();
        const sphere = new THREE.Box3().setFromObject(building).expandByObject(person).getBoundingSphere(new THREE.Sphere());
        const c = def.camera(p), dir = new THREE.Vector3(...c.pos).sub(new THREE.Vector3(...c.target)).normalize();
        const half = THREE.MathUtils.degToRad(camera.fov / 2), fit = Math.min(half, Math.atan(Math.tan(half) * camera.aspect));
        const dist = sphere.radius / Math.sin(fit) * 1.02, t = sphere.center.clone(); t.y = Math.max(t.y * .8, 1);
        setView(t.clone().add(dir.multiplyScalar(dist)).toArray(), t.toArray(), reframe === 'instant');
      }
      resize();
    },
  };
}
