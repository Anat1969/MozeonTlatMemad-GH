// המודל האדריכלי כדגם להדפסה: מבנה מזוקק ומינימליסטי שעומד בדרישות ההדפסה.
// אותו בניין, ושלושה שינויים בלבד: כל קיר, תקרה ועמוד מקבלים לפחות את העובי שהמדפסת מסוגלת להניח,
// החלונות יוצאים (ברירת מחדל), והכול עומד על לוח בסיס אחד, כך שההדפסה יוצאת חלק אחד.
import * as THREE from 'three';
import { toSTL } from './arch.js';
import { analyze, readModel, BED } from './print.js';

// מכוונים של ההדפסה, משותפים לששת הבניינים. אותו מבנה כמו המכוונים של הצורה וה-DNA.
export const PRINT_PARAMS = [
  { k: 'pScale', g: 'print', label: 'קנה מידה', unit: '', min: 100, max: 1000, step: 50, v: 200, ratio: true, why: '1:200 הוא קנה מידה של דגם בניין. מספר גדול יותר: דגם קטן יותר, וקירות דקים יותר בהדפסה.' },
  { k: 'pMinWall', g: 'print', label: 'עובי מינימלי בהדפסה', unit: 'מ"מ', min: .8, max: 3, step: .1, v: 2, why: 'כל קיר, תקרה ועמוד דקים מזה מתעבים עד הערך הזה. 2 מ"מ מתאים לפיה של 0.4 מ"מ.' },
  { k: 'pPlate', g: 'print', label: 'לוח בסיס', unit: 'מ"מ', min: 0, max: 4, step: .5, v: 2, why: 'לוח אחד מתחת לכל הבניין, כדי שההדפסה תצא חלק אחד ותיצמד למגש. 0: בלי לוח.' },
  { k: 'pWindows', g: 'print', label: 'חלונות בדגם', unit: '', min: 0, max: 1, step: 1, v: 0, toggle: ['בלי חלונות', 'עם חלונות'], why: 'בדגם מזוקק הקירות שלמים. עם חלונות, פס החלון נשאר פתוח, כמו בבניין.' },
];
export const printDefaults = () => Object.fromEntries(PRINT_PARAMS.map(q => [q.k, q.v]));

// קנה המידה הראשון, בקפיצות של 50 ומ-1:200 ומעלה, שבו הבניין והלוח נכנסים למגש עם 6 מ"מ שוליים
export function fitScale(def, p) {
  const box = new THREE.Box3().setFromObject(def.build(p, new THREE.MeshBasicMaterial())), sz = box.getSize(new THREE.Vector3());
  const longest = Math.max(sz.x * 1.06, sz.z * 1.06, sz.y), fit = (longest * 1000) / (Math.min(BED.x, BED.y, BED.z) - 6);
  return Math.min(1000, Math.max(200, Math.ceil(fit / 50) * 50));
}

// הבניין בגרסת ההדפסה, במטרים: אותם רכיבים, מעובים לעובי המינימלי, ועם לוח בסיס.
export function printGroup(def, p, mats) {
  const tM = (p.pMinWall / 1000) * p.pScale; // העובי המינימלי, במטרים של הבניין
  const q = { ...p };
  if ('wall' in q) q.wall = Math.max(q.wall, tM);
  if (!p.pWindows && 'openings' in q) q.openings = 0;
  const g = def.build(q, mats);
  let thickened = 0;
  const m = new THREE.Matrix4(), pos = new THREE.Vector3(), rot = new THREE.Quaternion(), s = new THREE.Vector3();
  g.traverse(o => {
    if (!o.isInstancedMesh || o.material?.transparent) return;
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m); m.decompose(pos, rot, s);
      const before = s.clone();
      s.set(Math.max(s.x, tM), Math.max(s.y, tM), Math.max(s.z, tM)); // התיבה עומדת על התחתית שלה, ולכן הגובה גדל כלפי מעלה
      if (!s.equals(before)) { thickened++; m.compose(pos, rot, s); o.setMatrixAt(i, m); }
    }
    o.instanceMatrix.needsUpdate = true;
  });
  // זכוכית לא מודפסת
  g.traverse(o => { if (o.isMesh && o.material?.transparent) o.visible = false; });
  const plateM = (p.pPlate / 1000) * p.pScale;
  if (plateM > 0) {
    const box = new THREE.Box3().setFromObject(g), margin = Math.max(tM * 2, (box.max.x - box.min.x) * .03);
    const geo = new THREE.BoxGeometry(box.max.x - box.min.x + 2 * margin, plateM, box.max.z - box.min.z + 2 * margin);
    const plate = new THREE.Mesh(geo, mats.solid || mats);
    plate.position.set((box.min.x + box.max.x) / 2, box.min.y - plateM / 2, (box.min.z + box.max.z) / 2);
    plate.castShadow = plate.receiveShadow = true;
    g.add(plate);
    g.position.y = plateM - box.min.y; // הלוח יושב על אפס, כמו על המגש
  }
  g.userData.thickened = thickened;
  return g;
}

// הקובץ להדפסה ובדיקותיו: מידות במ"מ, מגש P2S, אטימות, עובי ותמיכות.
export async function printFile(def, p, mats) {
  const g = printGroup(def, p, mats);
  // toSTL מדלג על חומר שקוף, ולכן מוסיפים רק את הנראה
  g.traverse(o => { if (o.isMesh && !o.visible) o.material = new THREE.MeshBasicMaterial({ transparent: true }); });
  const blob = toSTL(g, 1 / p.pScale);
  const buf = await blob.arrayBuffer();
  const a = analyze(readModel('model.stl', buf));
  const [X, Y, Z] = a.size;
  return {
    blob, buf, analysis: a, thickened: g.userData.thickened,
    checks: [
      { ok: X <= BED.x && Y <= BED.y && Z <= BED.z, label: 'נכנס למגש', value: `${f0(X)} × ${f0(Y)} × ${f0(Z)} מ"מ, מגש ${BED.x} מ"מ`, fix: `מגדילים את מספר קנה המידה, למשל ל-1:${Math.ceil((p.pScale * Math.max(X / BED.x, Y / BED.y, Z / BED.z)) / 50) * 50}.` },
      { ok: a.open === 0 && !a.inverted, label: 'גוף אטום', value: a.open === 0 ? 'כל רכיב סגור' : `${a.open} קצוות פתוחים`, fix: 'מריצים תיקון רשת ב-Bambu Studio.' },
      { ok: true, label: 'עובי מינימלי', value: g.userData.thickened ? `${g.userData.thickened} רכיבים עובו ל-${p.pMinWall} מ"מ` : `כל הרכיבים עבים מ-${p.pMinWall} מ"מ` },
      { ok: a.area ? a.steep / a.area < .05 : true, label: 'תמיכות', value: a.area ? `${f1((100 * a.steep) / a.area)}% משופע ותלוי, ו-${f1((100 * a.bridge) / a.area)}% תקרות אופקיות (גשרים)` : '', fix: 'מפעילים תמיכות עץ ב-Bambu Studio, או מורידים את הדגם מהלוח ומסובבים אותו.' },
    ],
  };
}
const f0 = v => Number(v).toLocaleString('he-IL', { maximumFractionDigits: 0 });
const f1 = v => Number(v).toLocaleString('he-IL', { maximumFractionDigits: 1 });

// שמירת התיקונים: בדפדפן הזה, לכל תחנה בנפרד
const KEY = 'mozeon.arch.v1';
export function loadSaved() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }
export function saveState(slug, p) {
  try { const all = loadSaved(); all[slug] = { p, at: new Date().toISOString() }; localStorage.setItem(KEY, JSON.stringify(all)); return all[slug].at; } catch (e) { return null; }
}
export function clearSaved(slug) { try { const all = loadSaved(); delete all[slug]; localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) {} }
