# AUTO FIRE asset pipeline (Blender 4.1)
#   characters: assets_in/characters/*.fbx -> web/models/op_<name>.glb   (mesh + skeleton, decimated, textures shrunk)
#   animations: assets_in/anims/**/*.fbx    -> web/models/anims.glb       (one shared clip library, Mixamo skeleton)
# Run:
#   "C:\Program Files\Blender Foundation\Blender 4.1\blender.exe" -b --factory-startup --python tools/convert_characters.py -- assets_in web/models
import bpy, sys, os, re

MAX_POLYS = 8000      # per character (phones)
MAX_TEX = 512
# clip name in the game  <-  file (relative to assets_in/anims)
CLIPS = {
    'idle': 'pro_rifle/idle.fbx', 'aim': 'pro_rifle/idle aiming.fbx',
    'walk': 'pro_rifle/walk forward.fbx', 'walk_back': 'pro_rifle/walk backward.fbx', 'walk_left': 'pro_rifle/walk left.fbx', 'walk_right': 'pro_rifle/walk right.fbx',
    'run': 'pro_rifle/run forward.fbx', 'run_back': 'pro_rifle/run backward.fbx', 'run_left': 'pro_rifle/run left.fbx', 'run_right': 'pro_rifle/run right.fbx',
    'sprint': 'pro_rifle/sprint forward.fbx',
    'crouch': 'pro_rifle/idle crouching.fbx', 'crouch_aim': 'pro_rifle/idle crouching aiming.fbx', 'crouch_walk': 'pro_rifle/walk crouching forward.fbx',
    'jump_up': 'pro_rifle/jump up.fbx', 'jump_loop': 'pro_rifle/jump loop.fbx', 'jump_down': 'pro_rifle/jump down.fbx',
    'death': 'pro_rifle/death from the front.fbx', 'death_back': 'pro_rifle/death from the back.fbx',
    'fire': 'fire_rifle.fbx', 'reload': 'reload_rifle.fbx', 'slide': 'slide.fbx', 'prone': 'prone_idle.fbx', 'crawl': 'prone_forward.fbx',
    'throw': 'throw_grenade.fbx', 'hit': 'hit_reaction.fbx',
    'pistol_idle': 'pistol_anims/pistol idle.fbx', 'pistol_run': 'pistol_anims/pistol run.fbx', 'pistol_walk': 'pistol_anims/pistol walk.fbx',
}
IN_PLACE = {'slide', 'walk', 'walk_back', 'walk_left', 'walk_right', 'run', 'run_back', 'run_left', 'run_right', 'sprint', 'crouch_walk', 'crawl', 'pistol_run', 'pistol_walk', 'death', 'death_back', 'jump_up', 'jump_loop', 'jump_down'}

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['assets_in', 'web/models']
src, dst = os.path.abspath(args[0]), os.path.abspath(args[1])
os.makedirs(dst, exist_ok=True)

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def import_fbx(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path, ignore_leaf_bones=True)
    return [o for o in bpy.data.objects if o not in before]

def shrink_images():
    for img in bpy.data.images:
        if img.size[0] > MAX_TEX or img.size[1] > MAX_TEX:
            s = MAX_TEX / max(img.size[0], img.size[1])
            img.scale(max(1, int(img.size[0] * s)), max(1, int(img.size[1] * s)))

# ---------------------------------------------------------------- characters
for cf in sorted(os.listdir(os.path.join(src, 'characters'))):
    if not cf.lower().endswith('.fbx'):
        continue
    clear()
    objs = import_fbx(os.path.join(src, 'characters', cf))
    arm = next((o for o in objs if o.type == 'ARMATURE'), None)
    meshes = [o for o in objs if o.type == 'MESH']
    if not arm:
        print('!! no armature in', cf); continue
    if arm.animation_data: arm.animation_data.action = None
    for a in list(bpy.data.actions): bpy.data.actions.remove(a)
    polys = sum(len(m.data.polygons) for m in meshes)
    if polys > MAX_POLYS:
        for m in meshes:
            mod = m.modifiers.new('dec', 'DECIMATE'); mod.ratio = MAX_POLYS / polys
            bpy.context.view_layer.objects.active = m
            bpy.ops.object.modifier_apply(modifier=mod.name)
    shrink_images()
    out = os.path.join(dst, 'op_' + re.sub(r'[^a-z0-9]+', '_', cf[:-4].lower()) + '.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=False, export_skins=True,
                              export_image_format='JPEG', export_jpeg_quality=75)
    print('CHAR', out, 'polys', sum(len(m.data.polygons) for m in meshes), 'bytes', os.path.getsize(out))

# ---------------------------------------------------------------- shared animation library
clear()
base = next((f for f in sorted(os.listdir(os.path.join(src, 'characters'))) if f.lower().endswith('.fbx')), None)
objs = import_fbx(os.path.join(src, 'characters', base))
arm = next(o for o in objs if o.type == 'ARMATURE')
for o in objs:
    if o.type == 'MESH': bpy.data.objects.remove(o, do_unlink=True)
if arm.animation_data: arm.animation_data.action = None
for a in list(bpy.data.actions): bpy.data.actions.remove(a)
arm.animation_data_create()
hips = next(b.name for b in arm.pose.bones if b.name.lower().endswith('hips'))
for name, rel in CLIPS.items():
    p = os.path.join(src, 'anims', rel)
    if not os.path.exists(p):
        print('!! missing', rel); continue
    new = import_fbx(p)
    a2 = next((o for o in new if o.type == 'ARMATURE'), None)
    act = a2.animation_data.action if a2 and a2.animation_data else None
    if act:
        act.name = name
        if name in IN_PLACE:  # the game moves the player; keep only the up/down bob of the hips
            for fc in list(act.fcurves):
                if fc.data_path == f'pose.bones["{hips}"].location' and fc.array_index in (0, 2):
                    v0 = fc.keyframe_points[0].co[1] if len(fc.keyframe_points) else 0
                    for k in fc.keyframe_points: k.co[1] = v0; k.handle_left[1] = v0; k.handle_right[1] = v0
        tr = arm.animation_data.nla_tracks.new(); tr.name = name
        tr.strips.new(name, int(act.frame_range[0]), act)
        act.use_fake_user = True
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
arm.animation_data.action = None
out = os.path.join(dst, 'anims.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS',
                          export_frame_step=2, export_optimize_animation_size=True, export_skins=True)
print('ANIMS', out, 'clips', [t.name for t in arm.animation_data.nla_tracks], 'bytes', os.path.getsize(out))
