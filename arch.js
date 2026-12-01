// המודל האדריכלי של כל תחנה: המתכון של "מודל חי", בקנה מידה של מטרים.
// הערכים ההתחלתיים, שמות הבניינים והמשפטים לקוחים מהמתכונים בריפו ModelChai-GH (docs/examples, docs/fixtures).
// המחוללים כאן הם עותק מוקטן של המנוע שם (src/engine/tiling/patterns.ts, surface/families.ts, sweep),
// כדי שהמוזיאון יציג את הבניין בלי לטעון את כל האפליקציה. הבניין המלא, עם חומר, שמש ועונה, נפתח במודל חי.
import * as THREE from 'three';
import { ParametricGeometry } from 'three/addons/geometries/ParametricGeometry.js';

const TAU = Math.PI * 2;
const PHI = (1 + Math.sqrt(5)) / 2;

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
const fmt = (v, d = 1) => Number(v).toLocaleString('he-IL', { maximumFractionDigits: d, minimumFractionDigits: 0 });

// גושים: רשת אחת של תיבות, כדי שמאות עמודים יירנדרו בקריאה אחת
function blocks(list, material) {
  const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, .5, 0);
  const mesh = new THREE.InstancedMesh(geo, material, Math.max(1, list.length));
  const m = new THREE.Matrix4();
  list.forEach((b, i) => { m.compose(new THREE.Vector3(b.x, 0, b.z), new THREE.Quaternion(), new THREE.Vector3(b.w, b.h, b.d)); mesh.setMatrixAt(i, m); });
  mesh.count = list.length; mesh.castShadow = mesh.receiveShadow = true; return mesh;
}

export const ARCH = {
  // ---------- אינטגרל: סכום רימן ----------
  integral: {
    recipe: 'riemann-accumulation-pavilion', modelId: 'riemann',
    name: 'ביתן הצבירה', use: 'ביתן הליכה', context: 'כיכר עירונית',
    maxim: 'השלם הוא סכום של צעדים קטנים.',
    insight: 'עשרים וארבעה קירות של אבן, כל אחד בגובה הקשת במרכז הפס שלו. מבחוץ רואים את הסכום מתקרב לעקומה; מבפנים הולכים בתוך פרוסה אחת שלה, בין שני קירות.',
    params: [
      { k: 'count', label: 'מספר קירות', unit: '', min: 3, max: 120, step: 1, v: 24, why: 'יותר קירות צרים מקרבים את הסכום לאינטגרל, ומצרים את המעבר ביניהם.' },
      { k: 'length', label: 'אורך הביתן', unit: 'מ\'', min: 10, max: 120, step: 1, v: 60, why: 'הקטע שעליו מחשבים את האינטגרל, מהקיר הראשון לאחרון.' },
      { k: 'peak', label: 'גובה השיא', unit: 'מ\'', min: 3, max: 40, step: .5, v: 30, why: 'גובה הקשת באמצע. הוא קובע את הנפח ואת הצל.' },
      { k: 'depth', label: 'עומק הקירות', unit: 'מ\'', min: 2, max: 30, step: .5, v: 14, why: 'אורך כל קיר לרוחב, כלומר אורך המעבר בין שני קירות.' },
      { k: 'thickness', label: 'עובי קיר', unit: 'מ\'', min: .2, max: 3, step: .1, v: 1, why: 'המרווח בין הקירות הוא רוחב הפס פחות העובי.' },
    ],
    build(p, mat) {
      const dx = p.length / p.count, list = [];
      for (let i = 0; i < p.count; i++) {
        const xl = (i + .5) * dx, h = Math.max(.05, p.peak * Math.sin(Math.PI * xl / p.length));
        list.push({ x: xl - p.length / 2, z: 0, w: p.thickness, h, d: p.depth });
      }
      return blocks(list, mat);
    },
    metrics(p) {
      const dx = p.length / p.count; let sum = 0;
      for (let i = 0; i < p.count; i++) sum += p.peak * Math.sin(Math.PI * (i + .5) * dx / p.length) * dx;
      const exact = p.peak * p.length * 2 / Math.PI, err = Math.abs(sum - exact) / exact * 100, gap = dx - p.thickness;
      return [
        { label: 'סכום רימן', v: fmt(sum, 0), unit: 'מ"ר', note: `האינטגרל המדויק: ${fmt(exact, 0)} מ"ר` },
        { label: 'סטייה מהאינטגרל', v: fmt(err, 2), unit: '%', note: 'סכום באמצע הפס מתכנס מהר.' },
        { label: 'מעבר בין קירות', v: fmt(gap, 2), unit: 'מ\'', note: gap < .9 ? 'צר ממעבר אדם (0.9 מ\').' : 'אדם עובר בין שני קירות.', warn: gap < .9 },
        { label: 'נפח בנוי', v: fmt(sum * p.thickness / dx * p.depth, 0), unit: 'מ"ק' },
      ];
    },
    camera: p => ({ pos: [p.length * .55, p.peak * .9, p.length * .75], target: [0, p.peak * .3, 0] }),
  },

  // ---------- מספר ראשוני: ספירלת אולם ----------
  prime: {
    recipe: 'ulam-prime-grove', modelId: 'ulam_spiral',
    name: 'חורשת הראשוניים', use: 'חורשת עמודים', context: 'פארק',
    maxim: 'מה שאי אפשר לחלק, מסתדר בקו.',
    insight: 'המספרים עד 225 בספירלה, ורק בארבעים ושמונה הראשוניים עומד עמוד. מקרוב הפיזור נראה מקרי; מלמעלה העמודים מסתדרים באלכסונים.',
    params: [
      { k: 'side', label: 'צלע הספירלה', unit: 'תאים', min: 5, max: 41, step: 2, v: 15, why: 'הספירלה מגיעה עד צלע בריבוע. יותר מספרים, יותר אלכסונים נראים.' },
      { k: 'cell', label: 'גודל תא', unit: 'מ\'', min: 1, max: 6, step: .1, v: 2.4, why: 'המרחק בין מרכזי שני מספרים סמוכים.' },
      { k: 'fill', label: 'עובי עמוד', unit: 'מהתא', min: .1, max: .95, step: .05, v: .55, why: 'החלק של התא שהעמוד תופס. השאר הוא מעבר.' },
      { k: 'height', label: 'גובה עמוד', unit: 'מ\'', min: 1, max: 20, step: .5, v: 5, why: 'כל העמודים באותו גובה: הדפוס נקרא מהתוכנית, לא מהגובה.' },
      { k: 'invert', label: 'היפוך', unit: '', min: 0, max: 1, step: 1, v: 0, why: '1: כל השאר בונים, והראשוניים הם הפתחים.' },
    ],
    cells(p) {
      const N = p.side * p.side, cells = []; let x = 0, z = 0, dx = 1, dz = 0, run = 1, done = 0, turns = 0;
      for (let k = 1; k <= N; k++) { cells.push([x, z, k]); x += dx; z += dz; if (++done === run) { done = 0; [dx, dz] = [-dz, dx]; if (++turns % 2 === 0) run++; } }
      const xs = cells.map(c => c[0]), zs = cells.map(c => c[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
      return cells.map(([i, j, n]) => ({ x: (i - cx) * p.cell, z: (j - cz) * p.cell, n }));
    },
    build(p, mat) {
      const s = p.fill * p.cell;
      return blocks(this.cells(p).filter(c => isPrime(c.n) !== !!p.invert).map(c => ({ x: c.x, z: c.z, w: s, h: p.height, d: s })), mat);
    },
    metrics(p) {
      const N = p.side * p.side; let primes = 0; for (let n = 2; n <= N; n++) if (isPrime(n)) primes++;
      const gap = p.cell * (1 - p.fill), side = p.side * p.cell;
      return [
        { label: 'עמודים', v: fmt(p.invert ? N - primes : primes, 0), unit: '', note: `הערכת המשפט: N/ln N = ${fmt(N / Math.log(N), 0)}` },
        { label: 'מעבר בין עמודים', v: fmt(gap, 2), unit: 'מ\'', note: gap < .9 ? 'צר ממעבר אדם.' : 'נוח להליכה.', warn: gap < .9 },
        { label: 'שטח החורשה', v: fmt(side * side, 0), unit: 'מ"ר', note: `${fmt(side, 1)} על ${fmt(side, 1)} מ'` },
        { label: 'נפח בנוי', v: fmt((p.invert ? N - primes : primes) * (p.fill * p.cell) ** 2 * p.height, 0), unit: 'מ"ק' },
      ];
    },
    camera: p => { const s = p.side * p.cell; return { pos: [s * .55, s * .75, s * .8], target: [0, 0, 0] }; },
  },

  // ---------- יחס הזהב: מגדל מתכנס ----------
  'golden-ratio': {
    recipe: 'golden-ratio', modelId: 'golden_spiral',
    name: 'המגדל המתכנס', use: 'מגדל תצפית', context: 'גבעות לס',
    maxim: 'מה שמתכנס בקצב קבוע לא נגמר, הוא רק מתרחק.',
    insight: 'כל קומת סליל קטנה מקודמתה ביחס קבוע, ולכן המגדל נראה זהה מכל גובה: העין לא מוצאת בו נקודת עצירה.',
    params: [
      { k: 'R', label: 'רדיוס הסליל', unit: 'מ\'', min: 2, max: 20, step: .1, v: 6, why: 'המרחק מהציר למרכז החתך. קובע את רוחב החצר הפנימית.' },
      { k: 'pitch', label: 'פסיעה', unit: 'מ\'', min: 3, max: 20, step: .01, v: 9.708, why: 'העלייה בסיבוב אחד. הערך במתכון: 6 · φ ≈ 9.708.' },
      { k: 'turns', label: 'סיבובים', unit: '', min: 1, max: 6, step: .5, v: 3, why: 'כמה פעמים הסליל מקיף את הציר.' },
      { k: 'a', label: 'רדיוס החתך', unit: 'מ\'', min: .4, max: 4, step: .1, v: 1.6, why: 'עובי הזרוע בתחתית המגדל.' },
      { k: 'scale', label: 'התכנסות', unit: '', min: .1, max: 1, step: .001, v: .236, why: 'החתך בראש ביחס לבסיס. 0.236 = φ בחזקת 3־: בכל סיבוב פי φ.' },
    ],
    build(p, mat) {
      const n = Math.round(160 * p.turns), uMax = TAU * p.turns;
      const pts = []; for (let i = 0; i <= n; i++) { const u = uMax * i / n; pts.push(new THREE.Vector3(p.R * Math.cos(u), p.a + p.pitch * u / TAU, p.R * Math.sin(u))); }
      const curve = new THREE.CatmullRomCurve3(pts);
      const geo = new THREE.TubeGeometry(curve, n, 1, 24, false);
      const pos = geo.attributes.position, ring = 25;
      for (let i = 0; i <= n; i++) {
        const c = curve.getPointAt(i / n), k = p.a * Math.pow(p.scale, i / n);
        for (let j = 0; j < ring; j++) { const idx = i * ring + j; const v = new THREE.Vector3().fromBufferAttribute(pos, idx).sub(c).multiplyScalar(k).add(c); pos.setXYZ(idx, v.x, v.y, v.z); }
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; return m;
    },
    metrics(p) {
      const H = p.a + p.pitch * p.turns + p.a * p.scale, perTurn = Math.pow(p.scale, -1 / p.turns);
      const L = p.turns * Math.hypot(TAU * p.R, p.pitch);
      return [
        { label: 'גובה המגדל', v: fmt(H, 1), unit: 'מ\'', note: `כ-${fmt(H / 3, 0)} קומות של 3 מ'` },
        { label: 'יחס בין סיבובים', v: fmt(perTurn, 3), unit: '', note: Math.abs(perTurn - PHI) < .01 ? 'שווה ל-φ.' : `φ = ${fmt(PHI, 3)}`, warn: Math.abs(perTurn - PHI) >= .01 },
        { label: 'אורך הזרוע', v: fmt(L, 0), unit: 'מ\'' },
        { label: 'חצר פנימית', v: fmt(Math.max(0, p.R - p.a) * 2, 1), unit: 'מ\'', note: 'קוטר החלל בתוך הסליל.' },
      ];
    },
    camera: p => { const H = p.pitch * p.turns; return { pos: [p.R * 4.2, H * .65, p.R * 4.2], target: [0, H * .42, 0] }; },
  },

  // ---------- רצועת מביוס: גשר ----------
  mobius: {
    recipe: 'mobius-strip', modelId: 'mobius',
    name: 'הגשר שאין לו צד', use: 'גשר הולכי רגל מעגלי', context: 'פארק עירוני',
    maxim: 'הצד השני הוא רק עוד צעד באותו כיוון.',
    insight: 'מי שהולך על הגשר מגיע לצד השני של אותו משטח בלי לעבור שפה: ההליכה הופכת את הפנים והחוץ לאותו דבר.',
    params: [
      { k: 'R', label: 'רדיוס הטבעת', unit: 'מ\'', min: 5, max: 40, step: .5, v: 14, why: 'מהמרכז לציר הגשר. קובע את אורך ההקפה ואת גודל החצר.' },
      { k: 'a', label: 'חצי רוחב הרצועה', unit: 'מ\'', min: 1, max: 8, step: .1, v: 3.2, why: 'הרוחב הכולל הוא פעמיים הערך: זה רוחב ההליכה במקום השטוח.' },
      { k: 'aspect', label: 'יחס עובי', unit: '', min: .03, max: .4, step: .01, v: .08, why: 'עובי הרצועה ביחס לרוחבה.' },
      { k: 'h', label: 'גובה הציר', unit: 'מ\'', min: 1, max: 10, step: .1, v: 3.6, why: 'גובה מרכז החתך. הוא קובע את המעבר החופשי מתחת לגשר.' },
      { k: 'twist', label: 'חצאי סיבוב', unit: '', min: 1, max: 5, step: 2, v: 1, why: 'מספר אי־זוגי שומר על צד אחד. 1 הוא מביוס.' },
    ],
    build(p, mat) {
      const t = p.a * p.aspect, g = new THREE.Group();
      [-t, t].forEach(off => {
        const geo = new ParametricGeometry((u, v, o) => {
          u *= TAU; const w = (v - .5) * 2 * p.a, th = p.twist * u / 2;
          const nx = Math.cos(th) * w - Math.sin(th) * off, ny = Math.sin(th) * w + Math.cos(th) * off;
          o.set((p.R + nx) * Math.cos(u), p.h + ny, (p.R + nx) * Math.sin(u));
        }, 240, 6);
        const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m);
      });
      return g;
    },
    metrics(p) {
      const under = p.h - p.a - p.a * p.aspect;
      return [
        { label: 'אורך ההליכה', v: fmt(TAU * p.R, 0), unit: 'מ\'', note: 'הקפה אחת, וחוזרים הפוכים.' },
        { label: 'רוחב בשטוח', v: fmt(2 * p.a, 1), unit: 'מ\'' },
        { label: 'מעבר מתחת לגשר', v: fmt(Math.max(0, under), 2), unit: 'מ\'', note: under < 2.4 ? 'פחות מ-2.4 מ\': במקום האנכי הרצועה נוגעת בקרקע או חוסמת.' : 'אדם עובר מתחת בכל נקודה.', warn: under < 2.4 },
        { label: 'צדדים', v: p.twist % 2 ? '1' : '2', unit: '', note: p.twist % 2 ? 'צד אחד ושפה אחת.' : 'מספר זוגי: שני צדדים.' },
      ];
    },
    camera: p => ({ pos: [p.R * 1.6, p.R * 1.0, p.R * 1.7], target: [0, p.h * .6, 0] }),
  },

  // ---------- אנטרופיה: הילוך מקרי ----------
  entropy: {
    recipe: 'random-walk-wall', modelId: 'random_walk',
    name: 'קיר ההילוך', use: 'קיר גן', context: 'גדת נחל',
    maxim: 'אי־סדר מתפשט לאט.',
    insight: 'חמש מאות צעדים אקראיים על רשת של לבנים. במקום שההילוך חזר אליו הקיר גבוה יותר, ולכן הקיר הוא מפה של צפיפות: גבוה במרכז ונמוך בקצוות.',
    params: [
      { k: 'steps', label: 'צעדים', unit: '', min: 50, max: 3000, step: 50, v: 500, why: 'כל צעד מוסיף שכבה. ההתפשטות גדלה כשורש מספר הצעדים.' },
      { k: 'cell', label: 'גודל משבצת', unit: 'מ\'', min: .5, max: 4, step: .1, v: 1.6, why: 'צלע הלבנה בתוכנית.' },
      { k: 'height', label: 'גובה לביקור', unit: 'מ\'', min: .1, max: 1.5, step: .05, v: .5, why: 'כל חזרה למשבצת מגביהה אותה בערך הזה.' },
      { k: 'seed', label: 'זרע', unit: '', min: 1, max: 99, step: 1, v: 7, why: 'אותו זרע נותן תמיד אותו קיר. זרע אחר, הילוך אחר.' },
    ],
    walk(p) {
      const rnd = mulberry32(p.seed), visits = new Map(); let i = 0, j = 0;
      const visit = () => { const k = i + ',' + j; const v = visits.get(k); if (v) v.n++; else visits.set(k, { i, j, n: 1 }); };
      visit();
      for (let s = 0; s < p.steps; s++) { const r = Math.floor(rnd() * 4); if (r === 0) i++; else if (r === 1) i--; else if (r === 2) j++; else j--; visit(); }
      const cells = [...visits.values()], xs = cells.map(v => v.i), zs = cells.map(v => v.j);
      return { cells, cx: (Math.min(...xs) + Math.max(...xs)) / 2, cz: (Math.min(...zs) + Math.max(...zs)) / 2, end: [i, j], span: Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) + 1 };
    },
    build(p, mat) {
      const w = this.walk(p), s = .92 * p.cell;
      return blocks(w.cells.map(v => ({ x: (v.i - w.cx) * p.cell, z: (v.j - w.cz) * p.cell, w: s, h: p.height * v.n, d: s })), mat);
    },
    metrics(p) {
      const w = this.walk(p), max = Math.max(...w.cells.map(v => v.n));
      return [
        { label: 'משבצות בנויות', v: fmt(w.cells.length, 0), unit: '' },
        { label: 'גובה מרבי', v: fmt(max * p.height, 1), unit: 'מ\'', note: `${max} ביקורים באותה משבצת` },
        { label: 'מרחק מההתחלה', v: fmt(Math.hypot(...w.end) * p.cell, 1), unit: 'מ\'', note: `הצפי: √צעדים · משבצת = ${fmt(Math.sqrt(p.steps) * p.cell, 1)} מ'` },
        { label: 'פריסה', v: fmt(w.span * p.cell, 0), unit: 'מ\'' },
      ];
    },
    camera: p => { const s = Math.sqrt(p.steps) * p.cell * 2.2; return { pos: [s * .7, s * .75, s * .9], target: [0, 0, 0] }; },
  },

  // ---------- אוקסימורון: בקבוק קליין ----------
  oxymoron: {
    recipe: 'klein-bottle-pavilion', modelId: 'klein',
    name: 'הטבעת שאין לה פנים', use: 'פסל סביבתי', context: 'פארק',
    maxim: 'צד אחד, בלי קצה.',
    insight: 'חתך בצורת שמינייה מסתובב חצי סיבוב בהקפה אחת, ולכן מי שעוקב אחרי צד אחד של הדופן חוזר אליו מהצד השני.',
    params: [
      { k: 'radius', label: 'רדיוס הטבעת', unit: 'מ\'', min: 3, max: 30, step: .5, v: 8, why: 'מהמרכז לציר השמינייה. קובע את גודל החצר.' },
      { k: 'tube', label: 'גודל השמינייה', unit: 'מ\'', min: 1, max: 8, step: .1, v: 3, why: 'השמינייה מגיעה עד פי 1.25 מהערך הזה מהציר.' },
    ],
    build(p, mat) {
      const R = p.radius, a = p.tube;
      const geo = new ParametricGeometry((u, v, o) => {
        u *= TAU; v *= TAU; const c = Math.cos(u / 2), s = Math.sin(u / 2);
        const rho = R + a * (c * Math.sin(v) - s * Math.sin(2 * v));
        o.set(rho * Math.cos(u), a * 1.25 + a * (s * Math.sin(v) + c * Math.sin(2 * v)), rho * Math.sin(u));
      }, 200, 60);
      const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; return m;
    },
    metrics(p) {
      const span = 2 * (p.radius + 1.25 * p.tube), court = 2 * (p.radius - 1.25 * p.tube);
      return [
        { label: 'קוטר כולל', v: fmt(span, 1), unit: 'מ\'' },
        { label: 'גובה הפסל', v: fmt(2.5 * p.tube, 1), unit: 'מ\'' },
        { label: 'חצר פנימית', v: fmt(Math.max(0, court), 1), unit: 'מ\'', note: court < 3 ? 'החצר נסגרת: אין מקום לעמוד בפנים.' : 'אפשר לעמוד בתוך הטבעת.', warn: court < 3 },
        { label: 'צדדים', v: '1', unit: '', note: 'משטח שחותך את עצמו בטבעת אחת. בלי החיתוך אין בקבוק קליין בתלת־ממד.' },
      ];
    },
    camera: p => { const s = p.radius + 1.25 * p.tube; return { pos: [s * 1.7, s * 1.1, s * 1.9], target: [0, p.tube, 0] }; },
  },
};

// ---------- זירת המודל האדריכלי ----------
export function createSite(canvas, onPick) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#EEF1F2');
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

  let building = null, anim = null, state = { pos: new THREE.Vector3(), target: new THREE.Vector3() }, drag = null;
  const sph = { r: 60, theta: .8, phi: 1.0 };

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

  return {
    resize,
    show(def, p, reframe) {
      if (building) { scene.remove(building); building.traverse(o => o.geometry?.dispose()); }
      const mat = new THREE.MeshStandardMaterial({ color: '#E9E4DA', roughness: .75, side: THREE.DoubleSide });
      building = def.build(p, mat); scene.add(building);
      const box = new THREE.Box3().setFromObject(building), size = box.getSize(new THREE.Vector3());
      const reach = Math.max(size.x, size.z) / 2;
      person.position.set(box.max.x + Math.max(1.5, reach * .08), 0, box.max.z * .2);
      sun.position.set(reach * 1.5, reach * 2.5 + 10, reach * .8); sun.target.position.set(0, 0, 0);
      const sc = sun.shadow.camera; const ext = reach * 1.6 + size.y; Object.assign(sc, { left: -ext, right: ext, top: ext, bottom: -ext, far: ext * 6 }); sc.updateProjectionMatrix();
      building.traverse(o => { if (o.material && o !== building) o.material = mat; });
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
