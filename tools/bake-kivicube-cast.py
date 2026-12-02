"""Bake the existing Samsa performance to five original-proportion character GLBs."""

import argparse
from array import array
import json
import math
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Quaternion, Vector
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parent))
from kivicube_cast_geometry import MIKU_HEAD_KEYS, build_layout, make_performer, source_data, smoothstep


FPS, FIRST, LAST = 30, 1, 6445
DECK, MINIATURE = .80, .018
CAST = (
    ("ena", -2.45, .10, -2, 7),
    ("mafuyu", -1.26, 1.32, 2, 4),
    ("kanade", 0, -.62, 0, 0),
    ("mizuki", 1.26, 1.32, -3, -4),
    ("miku", 2.45, .10, 3, -7),
)
NEXT = {"arm":"forearm","forearm":"hand","hand":"middle","thigh":"shin","shin":"foot"}


def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cast", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--cache", type=Path, help="Optional local evaluated motion cache.")
    parser.add_argument("--only", choices=[model for model,*_ in CAST])
    parser.add_argument("--high-detail", action="store_true", help="Write a local source-normal reference with larger texture and triangle limits.")
    return parser.parse_args(sys.argv[sys.argv.index("--")+1:])


def read_motion(scene, rig, mesh, cache):
    mapping = {role:source for role,(_,_,source) in build_layout("kanade").items() if source}
    mapping.update({f"hair_{side}{i}":f"tail_{n}.{side.upper()}"
                    for side in ("l","r") for i,n in enumerate((2,7))})
    joints = {role:rig.pose.bones[name] for role,name in mapping.items() if name in rig.pose.bones}
    if len(joints) != len(mapping):
        raise RuntimeError(f"Missing source roles: {sorted(set(mapping)-set(joints))}")
    if cache and cache.is_file():
        data = json.loads(cache.read_text(encoding="utf-8"))
        if len(data["frames"]) != LAST or set(data["rest"]) != set(joints):
            raise RuntimeError("The cached motion does not match the expected source rig and timeline.")
        return data
    unbind = {role:bone.bone.matrix_local.to_quaternion().inverted() for role,bone in joints.items()}
    rest = {role:list(bone.bone.head_local) for role,bone in joints.items()}
    rest_hips = Vector(rest["hips"])
    shape_blocks = mesh.data.shape_keys.key_blocks
    frames = []
    scene.frame_end = max(scene.frame_end,LAST)
    for frame in range(FIRST,LAST+1):
        scene.frame_set(frame)
        rotations = {role:list(bone.matrix.to_quaternion()@unbind[role]) for role,bone in joints.items()}
        offset = list(joints["hips"].head-rest_hips)
        face = {role:max(0,min(1,shape_blocks[name].value)) for role,name in MIKU_HEAD_KEYS.items()}
        frames.append((rotations,offset,face))
        if frame % 1200 == 0:
            print(f"Evaluated original Blender frame {frame}/{LAST}",flush=True)
    data = {"rest":rest,"frames":frames}
    if cache:
        cache.parent.mkdir(parents=True,exist_ok=True)
        cache.write_text(json.dumps(data,separators=(",",":")),encoding="utf-8")
    return data


def curve(action, path, components):
    for index, samples in enumerate(components):
        values = array("f")
        if max(samples)-min(samples) < 1e-7:
            values.extend((FIRST,samples[0],LAST,samples[-1]))
        else:
            for frame,value in enumerate(samples,FIRST):
                values.extend((frame,value))
        channel = action.fcurves.new(path,index=index)
        channel.keyframe_points.add(len(values)//2)
        channel.keyframe_points.foreach_set("co",values)
        for point in channel.keyframe_points:
            point.interpolation = "LINEAR"
        channel.update()


def bind_action(obj, action):
    animation = obj.animation_data_create()
    animation.action = action
    animation.action_slot = action.slots[0]


def formation(index, t):
    start,end,role = next(((a,b,c) for a,b,c in (
        (10,27,2),(28,47,1),(53,66,4),(83,101,0),(106,124,3),
        (141,158,1),(161,178,4),(180,202,2)) if a<t<b),(0,0,-1))
    lead = smoothstep(min((t-start)/2,(end-t)/2)) if role == index else 0
    gathering = smoothstep(min((t-61)/3,(83-t)/3)) + smoothstep(min((t-174)/3,(201-t)/3))
    return lead, gathering


def aim_fix(role, source_rest, dest_rest, strength=1):
    label, sep, side = role.partition("_")
    nxt = NEXT.get(label)
    if not nxt or not sep:
        return Quaternion()
    target = nxt+"_"+side
    before = Vector(source_rest[target])-Vector(source_rest[role])
    after = dest_rest[target]-dest_rest[role]
    return Quaternion().slerp(after.rotation_difference(before),strength)


def shoe_points(body, rig, model):
    groups = {group.index:group.name for group in body.vertex_groups}
    samples = {}
    for side in ("l","r"):
        foot, toe = f"foot_{side}", f"toe_{side}"
        for role in (foot,toe):
            label = f"{model}_{role}"
            selected = [vert.co.copy() for vert in body.data.vertices
                        if any(groups[g.group] == label and g.weight > .48 for g in vert.groups)]
            if selected:
                low = sorted(selected,key=lambda p:p.z)[:max(4,len(selected)//8)]
                points = [min(low,key=lambda p:p.y),max(low,key=lambda p:p.y),min(low,key=lambda p:p.z)]
                samples[role] = [point-rig.data.bones[label].head_local for point in points]
    return samples


def floor_vertices(body, model, bone_order):
    lookup = {role:i for i,role in enumerate(bone_order)}
    groups = {g.index:lookup[g.name.removeprefix(f"{model}_")] for g in body.vertex_groups}
    vertices = np.zeros((len(body.data.vertices),4,4),dtype=np.float32)
    indices = np.zeros((len(body.data.vertices),4),dtype=np.intp)
    for i, vertex in enumerate(body.data.vertices):
        kept = sorted(((groups[g.group],g.weight) for g in vertex.groups if g.weight>0),
                      key=lambda pair: -pair[1])[:4]
        if not kept:
            kept = [(lookup["hips"],1)]
        sum_weights = sum(weight for _,weight in kept)
        for j,(joint,weight) in enumerate(kept):
            indices[i,j] = joint
            vertices[i,j,:] = (*vertex.co,1)
            vertices[i,j,:] *= weight/sum_weights
    return vertices,indices


def geometry_floor(points, indices, world, posed_heads, rest, heads):
    z_rows = []
    for role in heads:
        rot = (world[role]@rest[role].inverted()).to_matrix()
        z_rows.append((*rot[2],posed_heads[role].z-(rot@heads[role]).z))
    matrices = np.array(z_rows,dtype=np.float32)
    return float(np.einsum("nij,nij->n",points,matrices[indices]).min())


def bake(rig, body, face, motion, index, spec):
    model,x,_,phase,yaw_degrees = spec
    bones = {bone.name.removeprefix(f"{model}_"):bone for bone in rig.pose.bones}
    heads = {role:bone.bone.head_local for role,bone in bones.items()}
    rest = {role:bone.bone.matrix_local.to_quaternion() for role,bone in bones.items()}
    parents = {role:bone.parent.name.removeprefix(f"{model}_") for role,bone in bones.items() if bone.parent}
    rel = {role:rest[parent].inverted()@rest[role] for role,parent in parents.items()}
    from_parent = {role:rest[parent].inverted()@(heads[role]-heads[parent]) for role,parent in parents.items()}
    correction = {role:aim_fix(role,motion["rest"],heads,.93 if role.startswith(("arm_","forearm_","hand_")) else .60)
                  if model!="miku" else Quaternion() for role in parents}
    movement = {role:[] for role in parents}
    locations, expression = [], {key:[] for key in MIKU_HEAD_KEYS}
    corrections = []
    vertices, vertex_joints = floor_vertices(body,model,heads)
    sole_samples = shoe_points(body,rig,model)
    if not sole_samples:
        raise RuntimeError(f"{model}: missing sole references")
    for i in range(LAST):
        t = i/FPS
        leader, compact = formation(index,t)
        shift = min(LAST-1,max(0,i+phase))
        rotations,offset,shapes = motion["frames"][shift]
        yaw = Quaternion((0,0,1),math.radians(yaw_degrees)+.06*math.sin(t/14+index*.8))
        world = {"anchor":rest["anchor"]}
        posed_heads = {"anchor":heads["anchor"]}
        for role,parent in parents.items():
            parent_q = world[parent]
            posed_heads[role] = posed_heads[parent]+parent_q@from_parent[role]
            if role.startswith("skirt_"):
                angle = {"front":0,"left":-math.pi/2,"back":math.pi,"right":math.pi/2}[role.split("_")[1]]
                axis = Vector((math.cos(angle),math.sin(angle),0))
                directions = []
                for side in ("l","r"):
                    q = Quaternion(rotations[f"thigh_{side}"])
                    step = q@Vector((0,0,-1))
                    outward = Vector((math.sin(angle),-math.cos(angle),0))
                    directions.append(max(0,step.dot(outward)))
                tilt = -.80*max(directions)+.06*math.sin(7.5*t+angle)
                if model=="miku":
                    captured = yaw@Quaternion(rotations[role])@rest[role]
                    inherited = parent_q@rel[role]
                    desired = (Quaternion(yaw@axis,tilt)@inherited).slerp(captured,.21)
                else:
                    desired = Quaternion(yaw@axis,tilt)@parent_q@rel[role]
            elif role.startswith("hair_") and model!="miku":
                axis = Vector((1,.13,.31))
                tilt = .10*math.sin(t*6.4+index)+.035*math.sin(t*11.2+index)
                desired = Quaternion(yaw@axis,tilt)@parent_q@rel[role]
            else:
                source = Quaternion(rotations[role])
                if model!="miku" and role.partition("_")[0] in {"thumb","index","middle","ring","pinky"}:
                    side = role[-1]
                    wrist = Quaternion(rotations[f"hand_{side}"])
                    # Transport the finger curl from the source A pose into the target wrist plane.
                    differential = wrist.inverted()@source
                    fix = correction[f"hand_{side}"]
                    desired = yaw@wrist@fix@Quaternion().slerp(fix.inverted()@differential@fix,.78)@rest[role]
                else:
                    desired = yaw@source@correction[role]@rest[role]
            world[role] = desired
            result = (parent_q@rel[role]).inverted()@desired
            result.normalize()
            if movement[role] and movement[role][-1].dot(result)<0:
                result.negate()
            movement[role].append(result)
        floor = min((posed_heads[role]+world[role]@(rest[role].inverted()@point)).z
                    for role,points in sole_samples.items() for point in points)
        travel = Vector((
            .25*math.tanh(offset[0]) - x*(.062*compact),
            .30*math.tanh(offset[1]) - .22*leader,
            -floor + max(0,offset[2]-.10)*.16 + .006,
        ))
        locations.append(travel)
        if i%2==0:
            minimum = geometry_floor(vertices,vertex_joints,world,posed_heads,rest,heads)
            corrections.append(max(0,.006-minimum-travel.z))
        for key,value in shapes.items():
            gain = (.72+.23*leader) if key in "aiueo" and model!="miku" else 1
            expression[key].append(value*gain)

    # Carry clearance over neighboring frames so contact corrections do not snap.
    for i, travel in enumerate(locations):
        half = i/2
        sample_index = i//2
        local = range(max(0,sample_index-2),min(len(corrections),sample_index+4))
        clearance = max(0,max(corrections[j]-.023*abs(half-j) for j in local))
        if i%2 and sample_index+1<len(corrections):
            clearance = max(clearance,min(corrections[sample_index],corrections[sample_index+1]))
        travel.z += clearance
        locations[i] = rest["hips"].inverted()@travel

    action = bpy.data.actions.new(f"{model}_body_motion")
    for role, series in movement.items():
        bone = bones[role]
        bone.rotation_mode = "QUATERNION"
        curve(action,bone.path_from_id("rotation_quaternion"),list(zip(*series)))
    curve(action,bones["hips"].path_from_id("location"),list(zip(*locations)))
    bind_action(rig,action)
    key_data = face.data.shape_keys
    face_action = bpy.data.actions.new(f"{model}_face_motion")
    for key,samples in expression.items():
        curve(face_action,key_data.key_blocks[f"{model}_{key}"].path_from_id("value"),[samples])
    bind_action(key_data,face_action)


def export_actor(scene, target, rig, meshes, model):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in [rig,*meshes]:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = rig
    scene.frame_set(FIRST)
    clip = f"{model}_samsa"
    result = bpy.ops.export_scene.gltf(
        filepath=str(target.resolve()),export_format="GLB",use_selection=True,
        export_animations=True,export_animation_mode="ACTIVE_ACTIONS",
        export_nla_strips_merged_animation_name=clip,export_anim_slide_to_zero=True,
        export_frame_range=True,export_force_sampling=False,export_optimize_animation_size=True,
        export_optimize_animation_keep_anim_armature=False,export_morph_normal=False,
        export_influence_nb=4,export_image_format="AUTO",export_image_quality=92,
    )
    if "FINISHED" not in result:
        raise RuntimeError(f"GLB export failed: {model}")
    promote_skin_nodes(target)
    print(f"EXPORTED {target.name} {target.stat().st_size} bytes",flush=True)
    return clip


def promote_skin_nodes(path):
    """Keep skinned meshes at scene root, with their identity armature container beside them."""
    raw = path.read_bytes()
    json_size = struct.unpack_from("<I",raw,12)[0]
    document = json.loads(raw[20:20+json_size])
    nodes = document.get("nodes",[])
    scene = document["scenes"][document.get("scene",0)]
    transform = {"matrix","translation","rotation","scale"}
    promoted = []
    for root in scene["nodes"]:
        container = nodes[root]
        children = container.get("children",[])
        skinned = [i for i in children if "skin" in nodes[i]]
        if not skinned:
            continue
        if transform.intersection(container) or any(transform.intersection(nodes[i]) for i in skinned):
            raise RuntimeError(f"{path.name}: expected identity transforms on skinned mesh containers.")
        container["children"] = [i for i in children if i not in skinned]
        promoted.extend(skinned)
    if not promoted:
        return
    scene["nodes"].extend(promoted)
    content = json.dumps(document,ensure_ascii=False,separators=(",",":")).encode("utf-8")
    content += b" " * (-len(content)%4)
    tail = raw[20+json_size:]
    header = struct.pack("<4sIII4s",b"glTF",2,20+len(content)+len(tail),len(content),b"JSON")
    path.write_bytes(header+content+tail)


def main():
    args = arguments()
    source = bpy.context.scene
    orig_rig,orig_mesh = source_data(source)
    motion = read_motion(source,orig_rig,orig_mesh,args.cache)
    source.frame_set(FIRST)
    args.output.mkdir(parents=True,exist_ok=True)
    clean = bpy.data.scenes.new("Kivicube cast export")
    bpy.context.window.scene = clean
    clean.render.fps = FPS
    clean.frame_start,clean.frame_end = FIRST,LAST
    rows = []
    for index,spec in enumerate(CAST):
        model,x,y,_,_ = spec
        if args.only and model!=args.only:
            continue
        rig,body,face,_,_ = make_performer(model,args.cast/model,orig_rig,orig_mesh,args.high_detail)
        bake(rig,body,face,motion,index,spec)
        clip = export_actor(clean,args.output/f"{model}.glb",rig,(body,face),model)
        rows.append({"file":f"{model}.glb","clip":clip,"position":[x,DECK,-y]})
        for obj in (body,face,rig):
            bpy.data.objects.remove(obj,do_unlink=True)
    if args.only:
        return
    rows.insert(0,{"file":"stage.glb","position":[0,0,0]})
    for row in rows:
        row["rotation"] = [0,0,0]
        row["scale"] = [1,1,1]
        row["miniature_position"] = [round(value*MINIATURE,6) for value in row["position"]]
        row["miniature_scale"] = [MINIATURE]*3
    manifest = {"fps":FPS,"duration":(LAST-FIRST)/FPS,"units":"metres","up":"Y",
                "front":"+Z","audio":"samsa.mp3","audioCutSeconds":212.479,
                "marker":"nightcord-marker.jpg","markerPrintedWidthMetres":.18,
                "trigger":"扫描识别到","trackingLost":"扫描识别丢失","models":rows}
    (args.output/"placement.json").write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")


if __name__ == "__main__":
    main()
