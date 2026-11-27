# Rebuilds the An Phu diorama from scratch. Run inside Blender: exec(open(path).read()).
# Mapping: Blender X = svg_x*0.1, Blender Y = (700-svg_y)*0.1, Z up. All layout code is in SVG units.
import bpy, bmesh, math, random, time
random.seed(21)
U = 0.1
sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
for d in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras, bpy.data.worlds):
    for x in list(d): d.remove(x)
for c in list(bpy.data.collections): bpy.data.collections.remove(c)
col = bpy.data.collections.new("AnPhu"); sc.collection.children.link(col)

def lin(h):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16)/255 for i in (0, 2, 4)]
    return [(v/12.92 if v <= 0.04045 else ((v+0.055)/1.055)**2.4) for v in c] + [1]
mats = {}
def mat(n, h, noise=0.0, rough=0.9):
    m = bpy.data.materials.new(n); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]; b.inputs["Roughness"].default_value = rough
    b.inputs["Base Color"].default_value = lin(h)
    if noise:
        try:
            t = nt.nodes.new("ShaderNodeTexNoise"); t.inputs["Scale"].default_value = 18; t.inputs["Detail"].default_value = 4
            mx = nt.nodes.new("ShaderNodeMix"); mx.data_type = 'RGBA'
            mx.inputs[6].default_value = lin(h)
            dk = lin(h); mx.inputs[7].default_value = [c*(1-noise) for c in dk[:3]] + [1]
            nt.links.new(t.outputs["Fac"], mx.inputs[0]); nt.links.new(mx.outputs[2], b.inputs["Base Color"])
        except Exception as e:
            b.inputs["Base Color"].default_value = lin(h)
    mats[n] = m; return m
C = dict(land="#e9e2d0", res="#ece1cb", kcn="#dcdbd1", cho="#eadfc4", new="#e2e3d8", ven="#dde2c6", plaza="#efe6cd",
  path="#d9d1ba", yard="#d1cfc6", lane="#c3c1b8", sand="#e6dcbc", embank="#d6cfbd", riverw="#b4d0de", sea="#aecbd9",
  asphalt="#a9a8a3", sidewalk="#ddd6c2", line="#f0ebde", bridge="#d4cdbb", rail="#e8e2d2",
  wall1="#efe3cc", wall2="#e9c9b3", wall3="#d6e3d3", wall4="#ead9a8", wall5="#e5cdd0", wallg="#cdd6da", wallw="#d8d2c0",
  roof1="#bd6b4f", roof2="#c98a6a", roof3="#a95f48", roof4="#d19a74", conc="#d6d0c0", conc2="#cac4b3", rim="#ece7d9",
  indroof="#7f98a6", glass="#a9c3cf", jade="#6fa493", amber="#d7a448", vent="#9aa3a8", bay="#5f6a72",
  white="#f2f2ee", red="#c9694f", blue="#6d8fa8", brown="#8a6b4f", tank="#8fb0c0", plant="#7ea36f", green="#6a9468",
  tree="#7fa57a", tree2="#6a9468", trunk="#8a6b4f", park="#bcd3a8", garden="#cfe0b0", f1="#b9cf9a", f2="#a8c389", f3="#c9d6a4",
  hall="#c46d4f", ridge="#e0b45a", stripeA="#e3a73a", stripeB="#4f9d86", pond="#a9cbd8", mid1="#cfd6d9", mid2="#e0d6c2", mid3="#d8c3b3", mid4="#c5d3cf")
for k, v in C.items():
    mat(k, v, noise=0.05 if k in ("land", "res", "kcn", "cho", "new", "ven", "yard", "f1", "f2", "f3", "park") else 0.0)
# sea: gradient shallow->deep by world Y
m = bpy.data.materials.new("seaG"); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]; b.inputs["Roughness"].default_value = 0.35
g = nt.nodes.new("ShaderNodeNewGeometry"); sp = nt.nodes.new("ShaderNodeSeparateXYZ"); mr = nt.nodes.new("ShaderNodeMapRange")
mr.inputs["From Min"].default_value = 9.4 - 1.6; mr.inputs["From Max"].default_value = 9.4; mr.inputs["To Min"].default_value = 1; mr.inputs["To Max"].default_value = 0; mr.clamp = True
nt.links.new(g.outputs["Position"], sp.inputs[0]); nt.links.new(sp.outputs["Y"], mr.inputs["Value"])
mx = nt.nodes.new("ShaderNodeMix"); mx.data_type = 'RGBA'; mx.inputs[6].default_value = lin("#a3c2d2"); mx.inputs[7].default_value = lin("#b4d0de")
nt.links.new(mr.outputs[0], mx.inputs[0]); nt.links.new(mx.outputs[2], b.inputs["Base Color"]); mats["seaG"] = m

bufs = {}
def Bm(m): return bufs.setdefault(m, bmesh.new())
def V(bm, x, y, z): return bm.verts.new((x*U, (700-y)*U, z))
def rp(cx, cy, dx, dy, rot):
    c, s = math.cos(rot), math.sin(rot); return cx+dx*c-dy*s, cy+dx*s+dy*c
def F(bm, *vs):
    try: bm.faces.new(vs)
    except ValueError: pass
def box(m, cx, cy, w, d, h, z=0, rot=0, bottom=False):
    bm = Bm(m); vs = []
    for zz in (z, z+h):
        for dx, dy in ((-w/2, -d/2), (w/2, -d/2), (w/2, d/2), (-w/2, d/2)):
            x, y = rp(cx, cy, dx, dy, rot); vs.append(V(bm, x, y, zz))
    for f in ((4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)): F(bm, *[vs[i] for i in f])
def gable(m, cx, cy, w, d, z, rh, rot=0, ridge='x', over=1.0):
    bm = Bm(m); w += over; d += over
    def T(dx, dy, zz): x, y = rp(cx, cy, dx, dy, rot); return V(bm, x, y, zz)
    a = [T(-w/2, -d/2, z), T(w/2, -d/2, z), T(w/2, d/2, z), T(-w/2, d/2, z)]
    if ridge == 'x':
        r = [T(-w/2, 0, z+rh), T(w/2, 0, z+rh)]
        F(bm, a[0], a[1], r[1], r[0]); F(bm, a[2], a[3], r[0], r[1]); F(bm, a[1], a[2], r[1]); F(bm, a[3], a[0], r[0])
    else:
        r = [T(0, -d/2, z+rh), T(0, d/2, z+rh)]
        F(bm, a[0], a[3], r[1], r[0]); F(bm, a[1], a[2], r[1], r[0]); F(bm, a[0], a[1], r[0]); F(bm, a[2], a[3], r[1])
def hip(m, cx, cy, w, d, z, rh, ix, iy, rot=0):
    bm = Bm(m)
    def T(dx, dy, zz): x, y = rp(cx, cy, dx, dy, rot); return V(bm, x, y, zz)
    a = [T(-w/2, -d/2, z), T(w/2, -d/2, z), T(w/2, d/2, z), T(-w/2, d/2, z)]
    t = [T(-w/2+ix, -d/2+iy, z+rh), T(w/2-ix, -d/2+iy, z+rh), T(w/2-ix, d/2-iy, z+rh), T(-w/2+ix, d/2-iy, z+rh)]
    for i in range(4): F(bm, a[i], a[(i+1) % 4], t[(i+1) % 4], t[i])
    F(bm, *t)
def saw(m, mg, cx, cy, w, d, z, h, n, rot=0):
    tw = w/n
    for i in range(n):
        x0 = -w/2+i*tw
        def T(dx, dy, zz): x, y = rp(cx, cy, dx, dy, rot); return V(Bm(m), x, y, zz)
        def T2(dx, dy, zz): x, y = rp(cx, cy, dx, dy, rot); return V(Bm(mg), x, y, zz)
        a = [T(x0, -d/2, z), T(x0+tw, -d/2, z), T(x0+tw, -d/2, z+h)]
        b = [T(x0, d/2, z), T(x0+tw, d/2, z), T(x0+tw, d/2, z+h)]
        F(Bm(m), a[0], a[2], b[2], b[0])
        F(Bm(m), a[0], a[1], a[2]); F(Bm(m), b[0], b[1], b[2])
        g = [T2(x0+tw, -d/2, z), T2(x0+tw, d/2, z), T2(x0+tw, d/2, z+h), T2(x0+tw, -d/2, z+h)]
        F(Bm(mg), *g)
def cyl(m, cx, cy, r, h, z=0, n=8):
    bm = Bm(m); lo = [V(bm, cx+r*math.cos(i*2*math.pi/n), cy+r*math.sin(i*2*math.pi/n), z) for i in range(n)]
    hi = [V(bm, cx+r*math.cos(i*2*math.pi/n), cy+r*math.sin(i*2*math.pi/n), z+h) for i in range(n)]
    for i in range(n): F(bm, lo[i], lo[(i+1) % n], hi[(i+1) % n], hi[i])
    F(bm, *hi)
def cone(m, cx, cy, r, h, z, n=6):
    bm = Bm(m); top = V(bm, cx, cy, z+h); ring = [V(bm, cx+r*math.cos(i*2*math.pi/n), cy+r*math.sin(i*2*math.pi/n), z) for i in range(n)]
    for i in range(n): F(bm, ring[i], ring[(i+1) % n], top)
def quad(m, x0, y0, x1, y1, z, rot=0, cx=None, cy=None):
    bm = Bm(m); vs = [V(bm, x, y, z) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]; F(bm, *vs)
def poly(m, pts, z):
    bm = Bm(m); F(bm, *[V(bm, x, y, z) for x, y in pts])
def awning(cx, cy, w, dp, z, n, ca, cb, rot=0, h=0.05):
    for i in range(n):
        dx = -w/2+(i+0.5)*w/n; x, y = rp(cx, cy, dx, 0, rot)
        box(ca if i % 2 == 0 else cb, x, y, w/n, dp, h, z, rot)
def tree(x, y, s=1.0):
    cyl("trunk", x, y, 0.45*s, 0.22*s, 0, 5)
    cone("tree" if random.random() < .5 else "tree2", x, y, 3.4*s, 0.75*s, 0.18*s, 6)
    cone("tree", x, y, 2.5*s, 0.55*s, 0.58*s, 6)

# ---------- geometry helpers ----------
def bez(p0, p1, p2, p3, n=70):
    return [tuple((1-t)**3*p0[i]+3*(1-t)**2*t*p1[i]+3*(1-t)*t*t*p2[i]+t**3*p3[i] for i in (0, 1)) for t in [k/n for k in range(n+1)]]
def refl(p, c): return (2*p[0]-c[0], 2*p[1]-c[1])
river = bez((405, -10), (440, 100), (485, 160), (462, 250))
river += bez((462, 250), refl((485, 160), (462, 250)), (455, 420), (500, 500))[1:]
river += bez((500, 500), refl((455, 420), (500, 500)), (520, 600), (540, 660))[1:]
river_c = river[::4]
def dseg(p, a, b):
    ax, ay = a; bx, by = b; px, py = p; dx, dy = bx-ax, by-ay; L = dx*dx+dy*dy
    t = 0 if L == 0 else max(0, min(1, ((px-ax)*dx+(py-ay)*dy)/L)); return math.hypot(px-ax-t*dx, py-ay-t*dy)
def dpoly(p, pl): return min(dseg(p, pl[i], pl[i+1]) for i in range(len(pl)-1))
def pip(p, pg):
    x, y = p; ins = False
    for i in range(len(pg)):
        x1, y1 = pg[i]; x2, y2 = pg[(i+1) % len(pg)]
        if (y1 > y) != (y2 > y) and x < (x2-x1)*(y-y1)/(y2-y1)+x1: ins = not ins
    return ins
def riv_x(y):
    for i in range(len(river)-1):
        if (river[i][1]-y)*(river[i+1][1]-y) <= 0: return river[i][0]
diag = bez((120, 440), (200, 340), (300, 290), (420, 245), 40)
ROADS = [dict(pl=[(-20, 236), (1020, 236)], hw=7.5, cl=16), dict(pl=[(705, -20), (705, 606)], hw=7.5, cl=16),
         dict(pl=[(-20, 458.5), (1020, 458.5)], hw=7.5, cl=16), dict(pl=diag, hw=7.5, cl=15),
         dict(pl=[(590, 190), (590, 236)], hw=4.5, cl=9)]
pins = [(535, 128), (625, 158), (735, 132), (840, 160), (920, 128)]
regions = {"res": [(40, 70), (370, 40), (400, 225), (380, 425), (60, 445), (20, 255)],
           "kcn": [(495, 30), (950, 36), (960, 225), (690, 215), (495, 200)],
           "cho": [(510, 250), (650, 235), (705, 340), (620, 425), (505, 412)],
           "new": [(715, 245), (955, 255), (945, 440), (745, 445), (720, 350)],
           "ven": [(60, 475), (380, 455), (620, 462), (930, 472), (930, 596), (60, 596)]}
# claims
grid = {}
def _cells(x0, y0, x1, y1):
    for i in range(int(x0//24), int(x1//24)+1):
        for j in range(int(y0//24), int(y1//24)+1): yield (i, j)
def bb(cx, cy, w, d, rot):
    xs = []; ys = []
    for dx, dy in ((-w/2, -d/2), (w/2, -d/2), (w/2, d/2), (-w/2, d/2)):
        x, y = rp(cx, cy, dx, dy, rot); xs.append(x); ys.append(y)
    return min(xs), min(ys), max(xs), max(ys)
def claimed(r, pad=0.0):
    x0, y0, x1, y1 = r
    for c in _cells(x0-pad, y0-pad, x1+pad, y1+pad):
        for q in grid.get(c, ()):
            if x0-pad < q[2] and x1+pad > q[0] and y0-pad < q[3] and y1+pad > q[1]: return True
    return False
def claim(r):
    for c in _cells(*r): grid.setdefault(c, []).append(r)
def pts9(cx, cy, w, d, rot):
    hw, hd = w/2, d/2; return [rp(cx, cy, dx, dy, rot) for dx, dy in ((0, 0), (hw, hd), (-hw, hd), (hw, -hd), (-hw, -hd), (hw, 0), (-hw, 0), (0, hd), (0, -hd))]
def clear(cx, cy, w, d, rot=0, pg=None, riv=31, roads=True, pad=0.6):
    ps = pts9(cx, cy, w, d, rot)
    if pg and not all(pip(p, pg) for p in ps): return False
    if riv and any(dpoly(p, river_c) < riv for p in ps): return False
    if roads and any(dpoly(p, r['pl']) < r['cl'] for r in ROADS for p in ps): return False
    if any(p[1] > 600 for p in ps): return False
    return not claimed(bb(cx, cy, w, d, rot), pad)
def place(cx, cy, w, d, rot=0, **k):
    if not clear(cx, cy, w, d, rot, **k): return False
    claim(bb(cx, cy, w, d, rot)); return True
for px_, py_ in pins: claim((px_-26, py_-26, px_+26, py_+26))

# ---------- ground ----------
def ribbon(pl, w, z, m):
    bm = Bm(m); L = []; R = []
    for i, p in enumerate(pl):
        a = pl[max(i-1, 0)]; b = pl[min(i+1, len(pl)-1)]; dx, dy = b[0]-a[0], b[1]-a[1]; n = math.hypot(dx, dy); nx, ny = -dy/n, dx/n
        L.append(V(bm, p[0]+nx*w/2, p[1]+ny*w/2, z)); R.append(V(bm, p[0]-nx*w/2, p[1]-ny*w/2, z))
    for i in range(len(pl)-1): F(bm, L[i], R[i], R[i+1], L[i+1])
quad("land", -30, -30, 1030, 730, 0)
for k, pg in regions.items(): poly(k, pg, 0.01)
quad("sand", -30, 596, 1030, 608, 0.015)
quad("seaG", -30, 606, 1030, 730, 0.03)
# river: embankment, water, mouth
rb = [p for p in river if p[1] <= 604]; rw = [p for p in river if p[1] <= 620]
pass  # river is built as flattened bevelled curves at commit time (README path has tight bends where offset ribbons fold)
# roads
def road_lines(pl, off, w, z, dash, others):
    # sampled thin segments, skipping crossings with other roads
    pts = [];
    for i in range(len(pl)-1):
        a, b = pl[i], pl[i+1]; L = math.hypot(b[0]-a[0], b[1]-a[1]); n = max(1, int(L//4))
        for j in range(n): t = j/n; pts.append((a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t))
    pts.append(pl[-1])
    for i in range(len(pts)-1):
        if dash and (i//2) % 2: continue
        a, b = pts[i], pts[i+1]
        if any(dpoly(q, o['pl']) < o['hw']+2 for o in others for q in (a, b)): continue
        dx, dy = b[0]-a[0], b[1]-a[1]; n = math.hypot(dx, dy)
        if n == 0: continue
        nx, ny = -dy/n, dx/n
        bm = Bm("line")
        vs = [V(bm, a[0]+nx*(off-w/2), a[1]+ny*(off-w/2), z), V(bm, a[0]+nx*(off+w/2), a[1]+ny*(off+w/2), z),
              V(bm, b[0]+nx*(off+w/2), b[1]+ny*(off+w/2), z), V(bm, b[0]+nx*(off-w/2), b[1]+ny*(off-w/2), z)]
        F(bm, *vs)
for k, r in enumerate(ROADS):
    zk = k*0.003; others = [o for j, o in enumerate(ROADS) if j != k]
    if r['hw'] > 5:
        ribbon(r['pl'], r['hw']*2, 0.05+zk+0.04, "sidewalk"); ribbon(r['pl'], r['hw']*2-4, 0.06+zk+0.04, "asphalt")
        road_lines(r['pl'], 4.0, 0.45, 0.07+zk+0.04+0.02, False, others); road_lines(r['pl'], -4.0, 0.45, 0.07+zk+0.04+0.02, False, others)
        road_lines(r['pl'], 0, 0.5, 0.07+zk+0.04+0.02, True, others)
    else:
        ribbon(r['pl'], r['hw']*2, 0.05+zk+0.04, "sidewalk"); ribbon(r['pl'], r['hw']*2-2, 0.06+zk+0.04, "asphalt")
# bridges
for y0 in (236, 458.5):
    rx = riv_x(y0); L = 62
    box("bridge", rx, y0, L, 15, 0.16, 0); box("asphalt", rx, y0, L, 11, 0.012, 0.16)
    box("line", rx, y0, L, 0.5, 0.004, 0.172)
    for s_ in (-7, 7): box("rail", rx, y0+s_, L, 1.0, 0.14, 0.16)
    for s_ in (-L/2, L/2): box("rail", rx+s_, y0, 1.5, 15, 0.2, 0)
# ---------- gate area ----------
claim((540, 170, 650, 206))
GX, GY = 590, 186
quad("path", 566, 180, 650, 196, 0.02)   # forecourt (flat, no claim)
for sx in (-8, 8): box("wallw", GX+sx, GY, 3.2, 3.2, 1.0, 0)
box("amber", GX, GY, 21, 3.2, 0.2, 1.0)
for i in range(8): box("red" if i % 2 == 0 else "white", GX-7+i*2+1, GY+5, 2, 1.1, 0.05, 0.4)
box("wall1", GX+20, GY-2, 7, 6, 0.5); gable("roof1", GX+20, GY-2, 7, 6, 0.5, 0.2, ridge='x')
shops = [(552, 190, "stripeA", "white", "roof1"), (571, 190, "stripeB", "white", "jade"), (618, 190, "stripeA", "stripeB", "roof3")]
for sx, sy, ca, cb, rc in shops:
    box("wall1", sx, sy, 16, 10, 0.6); gable(rc, sx, sy, 16, 10, 0.6, 0.25, ridge='x', over=0.8)
    awning(sx, sy+8, 16, 6, 0.42, 8, ca, cb, h=0.06)
    box("wall2", sx-4, sy+12.5, 2.6, 1.8, 0.2); box("wall4", sx+3.5, sy+12.5, 2.6, 1.8, 0.16)
# ---------- RESIDENTIAL ----------
RES = regions["res"]
WALL = ["wall1", "wall2", "wall3", "wall4", "wall5"]; ROOF = ["roof1", "roof2", "roof3", "roof4"]
def tube(cx, cy, w, d):
    fl = random.choice([2, 2, 3, 3, 3, 4, 4, 5]); h = 0.4*fl+0.1
    box(random.choice(WALL), cx, cy, w, d, h)
    t = random.random()
    if t < 0.55: gable(random.choice(ROOF), cx, cy, w, d, h, 0.22+0.02*random.random(), ridge='y', over=0.8)
    else:
        for sx, sy, ww, dd in ((0, -d/2, w, 0.7), (0, d/2, w, 0.7)): box("rim", cx+sx, cy+sy, ww, dd, 0.08, h)
        box(random.choice(["conc", "conc2"]), cx, cy, w-0.4, d-1.4, 0.03, h)
        if t < 0.8: cyl("tank", cx+random.uniform(-1, 1), cy+random.uniform(-d/4, d/4), 1.7, 0.28, h, 8)
        else:
            for _ in range(3): box("plant", cx+random.uniform(-2, 2), cy+random.uniform(-d/3, d/3), 1.6, 1.6, 0.2, h)
y = 46.0; RD = 15.0; alleys = []
while y < 425:
    lanes = []
    for lx_ in sorted(random.uniform(40, 390) for _ in range(random.randint(3, 5))):
        if not lanes or lx_-lanes[-1] > 30: lanes.append(lx_)
    for rr in range(2):
        ry = y+rr*(RD+0.6)+RD/2+random.uniform(-0.6, 0.6); x = 22+random.uniform(0, 8); li = 0
        while x < 400:
            while li < len(lanes) and x >= lanes[li]-0.5:
                x += random.uniform(4, 6); li += 1
                if rr == 0: quad("path", lanes[li-1]-1, y, lanes[li-1]+6, y+2*RD+0.6, 0.022)
            w = random.uniform(6.2, 9.0); d = RD*random.uniform(0.9, 1.0)
            if place(x+w/2, ry, w, d, pg=RES, riv=31): tube(x+w/2, ry, w, d)
            x += w+0.5
    ay = y+2*RD+1.2; ah = random.uniform(5, 8); alleys.append((ay, ah)); y = ay+ah
for ay, ah in alleys:
    for ax in range(22, 400, 22):
        c = [(ax, ay), (ax+22, ay), (ax+22, ay+ah), (ax, ay+ah)]
        if all(pip(p, RES) for p in c) and all(dpoly(p, r['pl']) > 9 for r in ROADS for p in c) and all(dpoly(p, river_c) > 24 for p in c):
            quad("path", ax, ay, ax+22, ay+ah, 0.02)
            if random.random() < 0.25:
                tx, ty = ax+11, ay+ah/2
                if place(tx, ty, 6, 6, pg=RES, riv=26): tree(tx, ty, 0.8)
# ---------- KCN ----------
KCN = regions["kcn"]
poly("yard", [(500, 34), (944, 40), (954, 221), (690, 211), (500, 196)], 0.012)
trucks = 0
quad("lane", 503, 61, 940, 67, 0.02); quad("lane", 503, 93, 940, 99, 0.02)
for rowy in (48, 80, None):
    x = 504.0; tries_ = 0
    while (x < 945 if rowy else tries_ < 900):
        tries_ += 1
        if rowy: w = random.uniform(34, 50); d = random.uniform(22, 26); cx = x+w/2; cy = rowy
        else: w = random.uniform(24, 40); d = random.uniform(18, 24); cx = random.uniform(505, 945); cy = random.uniform(104, 205)
        x_ = x if rowy else cx-w/2
        r = random.random()
        if r < 0.14:
            if place(cx, cy, w, d, pg=KCN, riv=26):
                for i in range(3):
                    for j in range(2):
                        c0 = random.choice(["red", "blue", "jade", "amber", "brown", "white"])
                        for lv in range(random.choice([1, 2])): box(c0, x_+6+i*(w-12)/2, cy-d/4+j*d/2, 9.5, d/2-1, 0.26, lv*0.27)
        elif place(cx, cy, w, d, pg=KCN, riv=26):
            t = random.random(); hb = random.uniform(0.7, 0.95)
            wall = "wallg"
            if t < 0.45:
                box(wall, cx, cy, w, d, hb); rc = random.choice(["indroof"]*6+["jade", "amber"]); gable(rc, cx, cy, w, d, hb, 0.34, ridge='x', over=1.2)
            elif t < 0.75:
                box(wall, cx, cy, w, d, hb); saw("indroof", "glass", cx, cy, w, d, hb, 0.3, max(3, int(w//11)))
            else:
                box("wallw", cx, cy, w, d, hb+0.2); box("rim", cx, cy, w+0.8, d+0.8, 0.05, hb+0.2); box("conc", cx, cy, w-1, d-1, 0.03, hb+0.25)
                for k in range(3): box("vent", cx-w/4+k*w/4, cy, 3, 3, 0.2, hb+0.25)
            for k in range(3): box("bay", cx-w/4+k*w/4, cy+d/2+0.7, 6.5, 1.5, 0.3, 0)
            tx, ty = cx+random.uniform(-6, 6), cy+d/2+7.5
            if trucks < 3 and random.random() < (0.3 if rowy else 0.15) and w > 30 and place(tx+4, ty, 28, 8, pg=KCN, riv=26):
                trucks += 1
                box("white", tx, ty, 20, 6.5, 0.42, 0.03); box(random.choice(["red", "blue", "amber"]), tx+12.5, ty, 6.5, 6.2, 0.34, 0.03)
        if rowy: x += w+random.uniform(6, 11)
# truck on gate connector (rotated along y)
box("white", 590, 214, 6.5, 20, 0.42, 0.1); box("blue", 590, 227.5, 6.2, 6.5, 0.34, 0.1)
# ---------- NEW ----------
NEW = regions["new"]
PK = (830, 350, 72, 52); claim((PK[0]-PK[2]/2, PK[1]-PK[3]/2, PK[0]+PK[2]/2, PK[1]+PK[3]/2))
quad("park", PK[0]-PK[2]/2, PK[1]-PK[3]/2, PK[0]+PK[2]/2, PK[1]+PK[3]/2, 0.02)
poly("pond", [(PK[0]+17*math.cos(i*math.pi/8), PK[1]+9*math.sin(i*math.pi/8)) for i in range(16)], 0.03)
quad("path", PK[0]-PK[2]/2, PK[1]-1.5, PK[0]+PK[2]/2, PK[1]+1.5, 0.025); quad("path", PK[0]-1.5, PK[1]-PK[3]/2, PK[0]+1.5, PK[1]+PK[3]/2, 0.026)
for i in range(16):
    a = i*2*math.pi/16; tx, ty = PK[0]+30*math.cos(a), PK[1]+21*math.sin(a)
    if abs(tx-PK[0]) < 5 or abs(ty-PK[1]) < 4: continue
    tree(tx, ty, 1.0)
for gx in range(728, 950, 36):
    for gy in range(258, 440, 34):
        w = random.uniform(22, 29); d = random.uniform(19, 25); cx = gx+w/2; cy = gy+d/2
        if place(cx, cy, w, d, pg=NEW, riv=0):
            h = random.choice([1.2, 1.8, 2.4, 3.0, 3.4]); box(random.choice(["mid1", "mid2", "mid3", "mid4"]), cx, cy, w, d, h)
            box("rim", cx, cy, w+0.6, d+0.6, 0.07, h); box("conc", cx, cy, w-1.4, d-1.4, 0.03, h+0.01)
            box("vent", cx+random.uniform(-5, 5), cy+random.uniform(-4, 4), 5, 4, 0.25, h)
            if random.random() < 0.4: cyl("tank", cx-6, cy+4, 2, 0.3, h)
# ---------- VEN DO ----------
VEN = regions["ven"]
for cx0 in range(60, 930, 60):
    for cy0 in range(475, 596, 30):
        cx = cx0+30; cy = cy0+15
        if not clear(cx, cy, 58, 28, pg=VEN, riv=26): continue
        claim(bb(cx, cy, 58, 28, 0))
        if random.random() < 0.5:
            for i in range(4): quad(["f1", "f2", "f3", "f1"][i], cx0+1, cy0+1+i*7, cx0+59, cy0+7.6+i*7, 0.02)
        else:
            quad("garden", cx0+1, cy0+1, cx0+59, cy0+29, 0.02)
            for i in range(random.randint(2, 3)):
                hx = cx0+10+i*17+random.uniform(-2, 2); hy = cy+random.uniform(-3, 3)
                box(random.choice(WALL), hx, hy, 11, 8, 0.42); gable(random.choice(ROOF+["indroof"]), hx, hy, 11, 8, 0.42, 0.2, ridge='x', over=0.8)
            for _ in range(5): tree(cx0+random.uniform(4, 56), cy0+random.uniform(4, 26), random.uniform(0.7, 1.0))
# ---------- MARKET ----------
MX, MY = 575, 332
quad("plaza", MX-62, MY-50, MX+62, MY+50, 0.02) if all(pip(p, regions["cho"]) for p in ((MX-62, MY-50), (MX+62, MY-50), (MX+62, MY+50), (MX-62, MY+50))) else poly("plaza", [(515, 262), (645, 248), (690, 340), (615, 410), (515, 400)], 0.02)
claim((MX-26, MY-20, MX+26, MY+20))
box("wall1", MX, MY, 44, 28, 0.6); gable("hall", MX, MY, 44, 28, 0.6, 0.6, ridge='x', over=3)
box("wall1", MX, MY, 28, 44, 0.6); gable("hall", MX, MY, 28, 44, 0.6, 0.6, ridge='y', over=3)
box("ridge", MX, MY, 46, 1.6, 0.06, 1.2); box("ridge", MX, MY, 1.6, 46, 0.06, 1.2)
box("amber", MX, MY, 6, 6, 0.3, 1.2)
for i in range(18):
    a = i*2*math.pi/18; sx, sy = MX+52*math.cos(a), MY+42*math.sin(a)
    if not all(pip(p, regions["cho"]) for p in ((sx, sy), (sx+4, sy), (sx-4, sy))): continue
    rot = a+math.pi/2
    box("wall1", sx, sy, 8, 5, 0.3, 0, rot)
    awning(sx, sy, 9, 5.5, 0.33, 4, ["stripeA", "stripeB", "red"][i % 3], "white", rot)
# ---------- trees, boats, shore ----------
for i in range(0, len(river)-1, 7):
    p = river[i]
    if p[1] > 596: break
    q = river[min(i+1, len(river)-1)]; dx, dy = q[0]-p[0], q[1]-p[1]; n = math.hypot(dx, dy) or 1
    for sg in (-1, 1):
        tx, ty = p[0]+sg*(-dy/n)*27, p[1]+sg*(dx/n)*27
        if random.random() < 0.8 and place(tx, ty, 6, 6, riv=0, roads=True, pad=0): tree(tx, ty, random.uniform(0.9, 1.1))
for r in ROADS[:4]:
    pl = r['pl']; L = 0
    samples = []
    for i in range(len(pl)-1):
        a, b = pl[i], pl[i+1]; sl = math.hypot(b[0]-a[0], b[1]-a[1]); n = max(1, int(sl//21))
        for j in range(n):
            t = j/n; samples.append((a, b, t))
    for a, b, t in samples:
        dx, dy = b[0]-a[0], b[1]-a[1]; n = math.hypot(dx, dy); nx, ny = -dy/n, dx/n
        px_, py_ = a[0]+dx*t, a[1]+dy*t
        for sg in (-1, 1):
            tx, ty = px_+sg*nx*10.5+random.uniform(-2, 2)*(dx/n), py_+sg*ny*10.5+random.uniform(-2, 2)*(dy/n)
            if dpoly((tx, ty), river_c) < 26 or any(dpoly((tx, ty), o['pl']) < 12 for o in ROADS if o is not r): continue
            if not (-10 < tx < 1010 and -10 < ty < 600): continue
            if claimed((tx-3, ty-3, tx+3, ty+3)): continue
            claim((tx-3, ty-3, tx+3, ty+3)); tree(tx, ty, 0.9)
for by_, off in ((120, 4), (335, -5), (545, 3)):
    j = min(range(len(river)), key=lambda k: abs(river[k][1]-by_)); p = river[j]; q = river[j+1]
    ang = math.atan2(q[1]-p[1], q[0]-p[0])
    bx, byy = p[0]+off, p[1]
    box("brown", bx, byy, 5, 17, 0.1, 0.08, ang+math.pi/2); box("white" if off > 0 else "red", bx, byy, 4, 8, 0.09, 0.18, ang+math.pi/2)
# scatter trees outside regions
tries = 0
while tries < 420:
    tries += 1; x = random.uniform(0, 1000); y = random.uniform(0, 590)
    if any(pip((x, y), pg) for pg in regions.values()): continue
    if place(x, y, 6, 6, riv=26, pad=0.5): tree(x, y, random.uniform(0.8, 1.2))
# ---------- commit ----------
for n, bm in bufs.items():
    me = bpy.data.meshes.new(n); bm.to_mesh(me); bm.free()
    me.materials.append(mats["seaG" if n == "seaG" else n]); ob = bpy.data.objects.new(n, me); col.objects.link(ob)
def tube(name, pl, rad, z, m):
    cd = bpy.data.curves.new(name, 'CURVE'); cd.dimensions = '3D'; cd.bevel_depth = rad*U; cd.bevel_resolution = 6; cd.use_fill_caps = True
    sp = cd.splines.new('POLY'); sp.points.add(len(pl)-1)
    for i, (x, y) in enumerate(pl): sp.points[i].co = (x*U, (700-y)*U, 0, 1)
    cd.materials.append(mats[m]); ob = bpy.data.objects.new(name, cd); ob.location.z = z; ob.scale.z = 0.016; col.objects.link(ob)
tube("embankment", rb[::2], 22, 0.040, "embank"); tube("river", rw[::2], 18, 0.050, "riverw")
# camera, sun, world
cam = bpy.data.cameras.new("Cam"); cam.type = 'ORTHO'; cam.ortho_scale = 100.0; cam.clip_end = 200
co = bpy.data.objects.new("Camera", cam); sc.collection.objects.link(co); co.location = (50, 35, 60); co.rotation_euler = (0, 0, 0); sc.camera = co
sun = bpy.data.lights.new("Sun", 'SUN'); sun.energy = 2.2; sun.angle = math.radians(2.5); sun.color = (1, 0.96, 0.9)
so = bpy.data.objects.new("Sun", sun); sc.collection.objects.link(so); so.rotation_euler = (math.radians(30), math.radians(6), math.radians(-38))
w = bpy.data.worlds.new("W"); w.use_nodes = True; bg = w.node_tree.nodes["Background"]; bg.inputs[0].default_value = lin("#e3ebf0"); bg.inputs[1].default_value = 0.6; sc.world = w
sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
r = sc.render; r.resolution_x = 1600; r.resolution_y = 1120; r.resolution_percentage = 100; r.engine = 'CYCLES'
sc.cycles.samples = 64; sc.cycles.use_denoising = True; sc.cycles.device = 'CPU'
r.image_settings.file_format = 'PNG'; r.use_file_extension = True
r.filepath = r"I:\AnhTu\Side_Project\thuong-chien-dms\docs\design\assets\an-phu-map.png"
