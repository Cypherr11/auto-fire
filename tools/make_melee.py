# Builds the street melee weapons from scratch (no downloads, all our own art):
#   web/models/w_bottle.glb  — broken beer bottle: green glass, jagged shards, torn label, held by the neck
#   web/models/w_plank.glb   — "2 by 2" hardwood plank: wood grain + end grain, tape grip, rusty nails, splintered tip
# Same convention as tools/convert_guns.py: the striking end points along -X, up is Blender +Z (glTF +Y), centred.
# Run:  blender -b --factory-startup --python tools/make_melee.py -- <out_dir>
import bpy, bmesh, math, random, sys, os
import numpy as np
from mathutils import Vector, Matrix

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'web/models'
TEX = 256  # texture size: small, phones load it fast

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def make_image(name, rgb):  # rgb: HxWx3 float 0..1 -> packed Blender image (exported as JPEG)
    h, w, _ = rgb.shape
    img = bpy.data.images.new(name, w, h, alpha=False)
    px = np.ones((h, w, 4), dtype=np.float32); px[..., :3] = np.clip(rgb, 0, 1)
    img.pixels.foreach_set(px.ravel()); img.pack()
    return img

def material(name, color=(1, 1, 1), rough=0.6, metal=0.0, image=None, alpha=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if image is not None:
        t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = image
        m.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha; m.blend_method = 'BLEND'
    return m

def obj_from_bmesh(name, bm, mat=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    if mat: me.materials.append(mat)
    for p in me.polygons: p.use_smooth = True
    return o

def lathe(profile, seg, jag=None):
    """Rings along X. profile = [(x, radius), ...]. jag(i_ring, angle) -> extra x offset (for the broken end)."""
    bm = bmesh.new(); rings = []
    for i, (x, r) in enumerate(profile):
        ring = []
        for j in range(seg):
            a = 2 * math.pi * j / seg
            dx = jag(i, j, a) if jag else 0
            ring.append(bm.verts.new((x + dx, r * math.cos(a), r * math.sin(a))))
        rings.append(ring)
    uv = bm.loops.layers.uv.new()
    for i in range(len(rings) - 1):
        for j in range(seg):
            f = bm.faces.new((rings[i][j], rings[i][(j + 1) % seg], rings[i + 1][(j + 1) % seg], rings[i + 1][j]))
            for lp, (u, v) in zip(f.loops, ((j / seg, i), ((j + 1) / seg, i), ((j + 1) / seg, i + 1), (j / seg, i + 1))):
                lp[uv].uv = (u, v / (len(rings) - 1))
    return bm, rings

def export(path, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
                              export_image_format='JPEG', export_jpeg_quality=80, export_yup=True)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs)
    print('MELEE', os.path.basename(path), 'tris', tris, 'bytes', os.path.getsize(path))

# ------------------------------------------------------------------ broken bottle
def bottle():
    reset(); random.seed(7)
    L = 0.235  # a full 60cl bottle is ~0.29 m; ~5 cm of the body is smashed off
    # profile from the lip (+X, the handle) to the broken body (-X)
    prof = [(0.5, 0.0135), (0.49, 0.0142), (0.475, 0.0142), (0.47, 0.0125), (0.40, 0.0118), (0.30, 0.0125),
            (0.22, 0.016), (0.14, 0.024), (0.07, 0.0295), (0.02, 0.031), (-0.5, 0.031)]
    prof = [(x * L - 0.0, r) for x, r in prof]
    seg = 28
    # jagged break: a few long dagger shards + small chips, only on the last ring
    spikes = {3: 0.055, 11: 0.035, 19: 0.07, 24: 0.025}
    def jag(i, j, a):
        if i != len(prof) - 1: return 0
        d = min((min(abs(j - k), seg - abs(j - k)), h) for k, h in spikes.items())
        spike = d[1] * max(0, 1 - d[0] / 2.2)
        return 0.045 - spike - random.uniform(0, 0.008)  # +x = shorter; minus = shard sticks out forward
    bm, rings = lathe(prof, seg, jag)
    # glass thickness
    green = material('BottleGlass', (0.015, 0.13, 0.04), rough=0.06, alpha=0.86)
    body = obj_from_bmesh('Bottle', bm, green)
    sol = body.modifiers.new('thick', 'SOLIDIFY'); sol.thickness = 0.0028; sol.offset = -1
    # paper label, torn where the glass broke
    lab_img = np.zeros((TEX // 2, TEX, 3), np.float32)
    yy, xx = np.mgrid[0:TEX // 2, 0:TEX] / np.array([TEX // 2, TEX])[:, None, None]
    lab_img[:] = (0.86, 0.80, 0.62)
    lab_img[(yy > 0.32) & (yy < 0.68)] = (0.72, 0.09, 0.08)       # red band
    star = (np.abs(xx * 4 % 1 - 0.5) < 0.12) & (np.abs(yy - 0.5) < 0.12)
    lab_img[star] = (0.95, 0.85, 0.25)                             # gold mark
    lab_img *= (0.9 + 0.1 * np.random.default_rng(1).random(lab_img.shape[:2]))[..., None]
    label = material('Label', image=make_image('label', lab_img), rough=0.85)
    lprof = [(0.02 * L, 0.0316), (-0.24 * L, 0.0316)]
    lbm, lr = lathe(lprof, seg, lambda i, j, a: (random.uniform(0.0, 0.03) if i == 1 else 0))
    lab = obj_from_bmesh('Label', lbm, label)
    # neck foil remnant
    foil = material('Foil', (0.75, 0.62, 0.2), rough=0.35, metal=0.8)
    fbm, _ = lathe([(0.5 * L, 0.0146), (0.40 * L, 0.0129)], seg)
    fo = obj_from_bmesh('Foil', fbm, foil)
    export(os.path.join(OUT, 'w_bottle.glb'), [body, lab, fo])

# ------------------------------------------------------------------ 2 by 2 plank
def wood_textures():
    rng = np.random.default_rng(3)
    # side grain: long streaks along u (the plank's length), wavy, with a knot
    h, w = TEX, TEX
    v, u = np.mgrid[0:h, 0:w] / np.array([h, w])[:, None, None]
    wave = v * 38 + np.sin(u * 7 + v * 3) * 0.9 + np.sin(u * 23) * 0.25
    kx, ky = 0.62, 0.45; kd = np.hypot((u - kx) * 3.2, (v - ky) * 1.6)
    wave += np.exp(-kd * 6) * 6 * np.sin(kd * 40)  # the grain swirls around a knot
    rings = 0.5 + 0.5 * np.sin(wave * 2 * np.pi * 0.5)
    base = np.array([0.46, 0.29, 0.15]); dark = np.array([0.22, 0.12, 0.05])
    side = base * (1 - rings[..., None] * 0.45) + dark * rings[..., None] * 0.45
    side *= (0.88 + 0.12 * rng.random((h, w)))[..., None]
    side[kd < 0.035] = dark * 0.6                                   # knot core
    side *= (1 - 0.25 * np.clip(1 - u * 6, 0, 1))[..., None]        # grimy where it's held
    # end grain: growth rings
    yy, xx = np.mgrid[0:h, 0:w] / np.array([h, w])[:, None, None]
    rr = np.hypot(xx + 0.3, yy - 0.2) * 22 + rng.random((h, w)) * 0.6
    end = base * 1.1 * (1 - (0.5 + 0.5 * np.sin(rr * 2 * np.pi))[..., None] * 0.35)
    return make_image('wood_side', side), make_image('wood_end', end)

def plank():
    reset(); random.seed(11)
    L, T = 0.72, 0.048  # 2" x 2" street plank, ~72 cm
    side_img, end_img = wood_textures()
    wood = material('WoodSide', image=side_img, rough=0.8)
    endm = material('WoodEnd', image=end_img, rough=0.9)
    bm = bmesh.new(); uv = bm.loops.layers.uv.new()
    # body as a box made of slices so the far end can be splintered
    n = 12; xs = [L / 2 - L * i / n for i in range(n + 1)]
    h = T / 2; corners = [(-h, -h), (h, -h), (h, h), (-h, h)]
    rings = []
    for i, x in enumerate(xs):
        ring = []
        for (y, z) in corners:
            dx = 0
            if i == n: dx = random.uniform(0.0, 0.035)  # torn, uneven end
            ring.append(bm.verts.new((x + dx, y, z)))
        rings.append(ring)
    for i in range(n):
        for j in range(4):
            f = bm.faces.new((rings[i][j], rings[i][(j + 1) % 4], rings[i + 1][(j + 1) % 4], rings[i + 1][j]))
            f.material_index = 0
            for lp, (uu, vv) in zip(f.loops, ((i / n, j / 4), (i / n, (j + 1) / 4), ((i + 1) / n, (j + 1) / 4), ((i + 1) / n, j / 4))):
                lp[uv].uv = (uu, vv)
    for ring, rev in ((rings[0], False), (rings[-1], True)):
        f = bm.faces.new(list(reversed(ring)) if not rev else ring); f.material_index = 1
        for lp, (uu, vv) in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): lp[uv].uv = (uu, vv)
    # splinters: thin slivers sticking out of the broken end
    for k in range(7):
        y, z = random.uniform(-h, h), random.uniform(-h, h)
        if random.random() < 0.5: y = random.choice((-h, h)) * 0.97
        else: z = random.choice((-h, h)) * 0.97
        ln, wd = random.uniform(0.03, 0.07), random.uniform(0.003, 0.006)
        x0 = -L / 2 + 0.01
        v0 = bm.verts.new((x0, y - wd, z)); v1 = bm.verts.new((x0, y + wd, z)); v2 = bm.verts.new((x0 - ln, y + random.uniform(-0.01, 0.01), z + random.uniform(-0.006, 0.006)))
        v3 = bm.verts.new((x0, y, z + wd * (1 if z < 0 else -1)))
        for tri in ((v0, v1, v2), (v1, v3, v2), (v3, v0, v2)):
            f = bm.faces.new(tri); f.material_index = 1
    bm.normal_update()
    body = obj_from_bmesh('Plank', bm, wood); body.data.materials.append(endm)
    for p in body.data.polygons: p.use_smooth = False
    bev = body.modifiers.new('bev', 'BEVEL'); bev.width = 0.003; bev.segments = 1; bev.limit_method = 'ANGLE'
    objs = [body]
    # black insulating-tape grip on the handle end
    tape = material('Tape', (0.03, 0.03, 0.035), rough=0.45)
    tb, _ = lathe([(L / 2 - 0.01, h * 1.22), (L / 2 - 0.19, h * 1.22)], 4)
    tp = obj_from_bmesh('Tape', tb, tape); tp.rotation_euler.x = math.pi / 4; objs.append(tp)
    for p in tp.data.polygons: p.use_smooth = False
    # rusty nails hammered through the business end
    rust = material('Rust', (0.42, 0.2, 0.08), rough=0.7, metal=0.65)
    for k, (x, side) in enumerate(((-0.26, 1), (-0.2, -1), (-0.31, -1), (-0.15, 1))):
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.0055, depth=T + 0.1, location=(x, 0, 0))
        nail = bpy.context.object; nail.rotation_euler = (0, 0, 0) if k % 2 == 0 else (math.pi / 2, 0, 0)
        nail.location = (x, random.uniform(-0.01, 0.01) if k % 2 == 0 else side * 0.02, side * 0.02 if k % 2 == 0 else random.uniform(-0.01, 0.01))
        nail.rotation_euler.y += random.uniform(-0.25, 0.25); nail.data.materials.append(rust)
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.012, depth=0.004)
        head = bpy.context.object; head.data.materials.append(rust)
        head.parent = nail; head.location = (0, 0, -(T + 0.1) / 2 + 0.025)
        objs += [nail, head]
    export(os.path.join(OUT, 'w_plank.glb'), objs)

which = os.environ.get('MELEE', 'all')
if which in ('all', 'bottle'): bottle()
if which in ('all', 'plank'): plank()
