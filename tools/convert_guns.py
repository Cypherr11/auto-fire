# AUTO FIRE: Sketchfab gun GLBs -> web/models/w_<name>.glb, all in one convention:
#   barrel along -X (muzzle at min X), up = +Y, centred, length 1 m (the game scales per weapon), textures <= 512 px.
# Run: blender -b --factory-startup --python tools/convert_guns.py -- assets_in/guns web/models
# FLIP = guns whose automatic orientation came out wrong (checked by eye in the game)
import bpy, sys, os, math, mathutils

MAX_TEX, MAX_TRIS = 512, 9000
FLIP_X = set()      # muzzle detection picked the wrong end
FLIP_Y = {'dmr'}    # upside down
SINGLE = {'cutlass'}  # file holds several variants: keep only the biggest one
DROP = {'dmr': 'Cube.030'}  # loose parts to remove (the SVD's PSO scope sits a metre beside the rifle, rotated)
args = sys.argv[sys.argv.index('--') + 1:]
src, dst = os.path.abspath(args[0]), os.path.abspath(args[1])
for extra in args[2:]:
    k, v = extra.split('=')
    (FLIP_X if k == 'flipx' else FLIP_Y).update(v.split(','))

ONLY = os.environ.get('GUN')
for fn in sorted(os.listdir(src)):
    if not fn.endswith('.glb') or (ONLY and fn[:-4] != ONLY): continue
    name = fn[:-4]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(src, fn))
    meshes = [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith('Icosphere') and len(o.data.polygons) > 0]  # skip importer bone helpers
    if name in DROP:
        for o in [m for m in meshes if m.name.startswith(DROP[name])]: bpy.data.objects.remove(o, do_unlink=True)
        meshes = [m for m in bpy.data.objects if m.type == 'MESH' and not m.name.startswith('Icosphere') and len(m.data.polygons) > 0]
    for o in bpy.data.objects: o.select_set(o in meshes)
    if name in SINGLE:
        keep = max(meshes, key=lambda m: len(m.data.polygons))
        for o in meshes:
            if o is not keep: o.select_set(False)
        meshes = [keep]
    bpy.context.view_layer.objects.active = max(meshes, key=lambda m: len(m.data.polygons))
    for o in meshes:
        if o.data.users > 1: o.data = o.data.copy()  # shared mesh data can't be transformed in place
        for mod in list(o.modifiers):
            if mod.type == 'ARMATURE': o.modifiers.remove(mod)  # rigged guns: keep the rest pose
    # bake every parent transform into the meshes, then merge into one object
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(meshes) > 1: bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    for o in list(bpy.data.objects):
        if o != ob: bpy.data.objects.remove(o, do_unlink=True)
    vs = [v.co.copy() for v in ob.data.vertices]
    mn = mathutils.Vector([min(v[i] for v in vs) for i in range(3)]); mx = mathutils.Vector([max(v[i] for v in vs) for i in range(3)])
    size = mx - mn; axes = sorted(range(3), key=lambda i: -size[i])  # long, mid, short
    L, U, W = axes
    # muzzle = thinner end of the long axis (less stuff around it)
    def end_spread(sign):
        lim = (mx[L] - size[L] * 0.12) if sign > 0 else (mn[L] + size[L] * 0.12)
        pts = [v for v in vs if (v[L] >= lim if sign > 0 else v[L] <= lim)]
        if not pts: return 0
        return (max(p[U] for p in pts) - min(p[U] for p in pts)) * (max(p[W] for p in pts) - min(p[W] for p in pts))
    muzzle_pos = end_spread(+1) < end_spread(-1)
    # up = the side where the grip/magazine is NOT (more volume hangs below the bore)
    c = (mn + mx) / 2
    below = sum(1 for v in vs if v[U] < c[U]); above = len(vs) - below
    # build rotation: long axis -> -X (muzzle side), U -> +Y
    ex = mathutils.Vector((0, 0, 0)); ex[L] = -1 if muzzle_pos else 1  # direction that should become +X (towards the stock)
    ey = mathutils.Vector((0, 0, 0)); ey[U] = 1
    if name in FLIP_X: ex = -ex
    if name in FLIP_Y: ey = -ey
    # Blender is Z-up (the glTF exporter turns Blender Z into glTF Y), so 'up' must land on Blender Z
    ew = ey.cross(ex)
    R = mathutils.Matrix((ex, ew, ey))  # rows: new Blender x, y, z in old coords
    for v in ob.data.vertices: v.co = R @ (v.co - c)
    s = 1.0 / size[L]
    for v in ob.data.vertices: v.co *= s
    ob.data.update()
    # recalc normals + light decimation
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if tris > MAX_TRIS:
        mod = ob.modifiers.new('dec', 'DECIMATE'); mod.ratio = MAX_TRIS / tris
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for img in bpy.data.images:
        if img.size[0] > MAX_TEX or img.size[1] > MAX_TEX:
            k = MAX_TEX / max(img.size[0], img.size[1]); img.scale(max(1, int(img.size[0] * k)), max(1, int(img.size[1] * k)))
    out = os.path.join(dst, 'w_' + name + '.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=78, export_apply=True)
    print('GUN', name, 'tris', tris, 'size', [round(x, 3) for x in size], 'muzzle+', muzzle_pos, 'below/above', below, above, 'bytes', os.path.getsize(out))
