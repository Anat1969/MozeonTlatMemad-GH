"""
מודל האינטגרל — מרחב מחייה
==============================
הטענה: האינטגרל אינו פעולה חשבונית בלבד.
הוא מגדיר נפח, גבולות ואופי — בדיוק כפי שמבנה מגדיר מרחב מחייה.

הפרמטרים:
  FUNCTION   — f(x): הגג. שינוי הפונקציה משנה את אופי המרחב.
  X_START    — גבול שמאל
  X_END      — גבול ימין
  FLOOR_H    — גובה רצפה (הנחת בסיס)
  RESOLUTION — מספר נקודות לאורך x (חלקות הגג)
  DEPTH      — עומק המבנה (מ"מ)
  WALL_T     — עובי קירות (מ"מ)

דרישות: pip install numpy-stl numpy
פלט: integral_model.stl (מוכן להדפסה ב-Bambu Studio)
"""

import numpy as np
from stl import mesh

# =====================
# פרמטרים — לשנות כאן
# =====================
FUNCTION   = lambda x: np.sin(x) + 1.5     # f(x) — הגג
X_START    = 0.0                            # גבול שמאלי
X_END      = 2 * np.pi                      # גבול ימני
FLOOR_H    = 4.0                            # גובה רצפה (מ"מ)
RESOLUTION = 60                             # נקודות לאורך x
DEPTH      = 40.0                           # עומק המבנה (מ"מ)
WALL_T     = 2.5                            # עובי קיר (מ"מ)
WIDTH      = 100.0                          # רוחב כולל (מ"מ)
OUTPUT     = "integral_model.stl"

# =====================
# חישוב נקודות גג
# =====================
x_norm = np.linspace(X_START, X_END, RESOLUTION)
y_raw  = FUNCTION(x_norm)
# ריבוד: f(x) ממופה לגובה 15–55 מ"מ
y_min, y_max = y_raw.min(), y_raw.max()
def map_height(v):
    return FLOOR_H + 15.0 + (v - y_min) / (y_max - y_min + 1e-9) * 36.0

heights = map_height(y_raw)
x_pos   = np.linspace(0.0, WIDTH, RESOLUTION)
area    = float(np.trapezoid(heights - FLOOR_H, x_pos))

# =====================
# בניית משולשים STL
# =====================
# פנים של המבנה: front (y=0) ו-back (y=DEPTH)
# כל קטע אנכי בין שתי נקודות גג סמוכות = 2 משולשים × 2 פנים = 4 משולשים
# + רצפה, שני קירות צד, גג מלא

triangles = []

def quad(a, b, c, d):
    """מרובע → שני משולשים (CCW מחוץ)"""
    triangles.append([a, b, c])
    triangles.append([a, c, d])

# --- חזית (y=0) ו-אחור (y=DEPTH) ---
for i in range(RESOLUTION - 1):
    x0, x1 = x_pos[i], x_pos[i+1]
    h0, h1 = heights[i], heights[i+1]
    # פנל חזית
    quad(
        [x0, 0, FLOOR_H],
        [x1, 0, FLOOR_H],
        [x1, 0, h1],
        [x0, 0, h0],
    )
    # פנל אחורי (היפוך)
    quad(
        [x0, DEPTH, FLOOR_H],
        [x0, DEPTH, h0],
        [x1, DEPTH, h1],
        [x1, DEPTH, FLOOR_H],
    )
    # גג (שמחבר חזית-אחור)
    quad(
        [x0, 0,     h0],
        [x1, 0,     h1],
        [x1, DEPTH, h1],
        [x0, DEPTH, h0],
    )
    # רצפה (שמחבר חזית-אחור)
    quad(
        [x0, 0,     FLOOR_H],
        [x0, DEPTH, FLOOR_H],
        [x1, DEPTH, FLOOR_H],
        [x1, 0,     FLOOR_H],
    )

# --- קיר שמאלי ---
quad(
    [0, 0,     FLOOR_H],
    [0, 0,     heights[0]],
    [0, DEPTH, heights[0]],
    [0, DEPTH, FLOOR_H],
)

# --- קיר ימני ---
quad(
    [WIDTH, 0,     FLOOR_H],
    [WIDTH, DEPTH, FLOOR_H],
    [WIDTH, DEPTH, heights[-1]],
    [WIDTH, 0,     heights[-1]],
)

# =====================
# יצירת אובייקט STL
# =====================
tris = np.array(triangles)
model = mesh.Mesh(np.zeros(len(tris), dtype=mesh.Mesh.dtype))
for i, t in enumerate(tris):
    for j in range(3):
        model.vectors[i][j] = t[j]

model.save(OUTPUT)

print(f"✓ נוצר: {OUTPUT}")
print(f"  רוחב:   {WIDTH:.0f} מ\"מ")
print(f"  עומק:   {DEPTH:.0f} מ\"מ")
print(f"  גובה מקסימום: {heights.max():.1f} מ\"מ")
print(f"  גובה מינימום: {heights.min():.1f} מ\"מ")
print(f"  שטח האינטגרל: {area:.0f} מ\"מ²")
print(f"  משולשים:  {len(tris)}")
print()
print("→ פתח ב-Bambu Studio ובדוק תצוגה מקדימה לפני הדפסה")
