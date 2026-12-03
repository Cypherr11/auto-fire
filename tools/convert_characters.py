# AUTO FIRE asset pipeline: Mixamo character + animation FBX files  ->  one phone-friendly .glb per character.
#
# Run (Blender 4.1):
#   "C:\Program Files\Blender Foundation\Blender 4.1\blender.exe" -b --factory-startup --python tools/convert_characters.py -- assets_in web/models
#
# Input:  assets_in/characters/*.fbx   (Mixamo, "With Skin", T-pose)
#         assets_in/anims/*.fbx        (Mixamo, "Without Skin", same skeleton)  -> clip name = file name
# Output: web/models/op_<name>.glb     (mesh decimated to ~MAX_TRIS, textures <= MAX_TEX px, all clips embedded)
import bpy, sys, os, re

MAX_TRIS = 14000
MAX_TEX = 1024
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['assets_in', 'web/models']
src, dst = os.path.abspath(args[0]), os.path.abspath(args[1])
os.makedirs(dst, exist_ok=True)

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def import_fbx(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path, automatic_bone_orientation=False, ignore_leaf_bones=True)
    return [o for o in bpy.data.objects if o not in before]

def clip_name(fn):
    n = os.path.splitext(os.path.basename(fn))[0]
    return re.sub(r'[^A-Za-z0-9]+', '_', n).strip('_')

anim_files = sorted(f for f in os.listdir(os.path.join(src, 'anims')) if f.lower().endswith('.fbx')) if os.path.isdir(os.path.join(src, 'anims')) else []
for cf in sorted(os.listdir(os.path.join(src, 'characters'))):
    if not cf.lower().endswith('.fbx'):
        continue
    clear()
    objs = import_fbx(os.path.join(src, 'characters', cf))
    arm = next((o for o in objs if o.type == 'ARMATURE'), None)
    meshes = [o for o in objs if o.type == 'MESH']
    if not arm:
        print('!! no armature in', cf); continue
    # 1) animations: import each, move its action onto our armature as an NLA track
    arm.animation_data_create()
    for af in anim_files:
        new = import_fbx(os.path.join(src, 'anims', af))
        a2 = next((o for o in new if o.type == 'ARMATURE'), None)
        if a2 and a2.animation_data and a2.animation_data.action:
            act = a2.animation_data.action
            act.name = clip_name(af)
            tr = arm.animation_data.nla_tracks.new(); tr.name = act.name
            tr.strips.new(act.name, int(act.frame_range[0]), act)
            act.use_fake_user = True
        for o in new:
            bpy.data.objects.remove(o, do_unlink=True)
    arm.animation_data.action = None
    # 2) decimate to the triangle budget
    tris = sum(len(m.data.polygons) * 2 for m in meshes)
    if tris > MAX_TRIS:
        ratio = MAX_TRIS / tris
        for m in meshes:
            mod = m.modifiers.new('dec', 'DECIMATE'); mod.ratio = ratio
            bpy.context.view_layer.objects.active = m
            bpy.ops.object.modifier_apply(modifier=mod.name)
    # 3) shrink textures
    for img in bpy.data.images:
        if img.size[0] > MAX_TEX or img.size[1] > MAX_TEX:
            s = MAX_TEX / max(img.size[0], img.size[1])
            img.scale(int(img.size[0] * s), int(img.size[1] * s))
    # 4) export
    out = os.path.join(dst, 'op_' + clip_name(cf).lower() + '.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS',
                              export_image_format='JPEG', export_jpeg_quality=80, export_skins=True, export_apply=False)
    print('wrote', out, 'clips:', [t.name for t in arm.animation_data.nla_tracks])
