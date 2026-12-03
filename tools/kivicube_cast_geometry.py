"""Build portable meshes and rigs from the original Samsa and third-anniversary assets."""

from collections import defaultdict
import math
import re

import bpy
from mathutils import Matrix, Vector


SIDES = ("l", "r")
FINGERS = {"thumb": "親指１", "index": "人指１", "middle": "中指１", "ring": "薬指１", "pinky": "小指１"}
SKIRT_NAMES = {"front": "Center", "left": "Left_S", "back": "Back", "right": "Right_S"}
MIKU_HEAD_KEYS = {
    "blink": "まばたき", "wink_l": "ウィンク", "wink_r": "ウィンク右", "smile": "笑い",
    "a": "あ", "i": "い", "u": "う", "e": "え", "o": "お", "brow": "困る",
}


def build_layout(model):
    native = {
        "anchor": (None, None, None),
        "hips": ("anchor", "Hip", "下半身"),
        "waist": ("hips", "Waist", "腰"),
        "spine": ("waist", "Spine", "上半身2"),
        "chest": ("spine", "Chest", "上半身3"),
        "neck": ("chest", "Neck", "首"),
        "head": ("neck", "Head", "頭"),
    }
    for side in SIDES:
        eng, jp = ("Left" if side == "l" else "Right"), side.upper()
        for label, parent, target, source in (
            ("collar", "chest", "Shoulder", "肩"),
            ("arm", f"collar_{side}", "Arm", "腕軸D"),
            ("forearm", f"arm_{side}", "Elbow", "ひじ軸D"),
            ("hand", f"forearm_{side}", "Wrist", "手首"),
            ("thigh", "hips", "Thigh", "足D"),
            ("shin", f"thigh_{side}", "Knee", "ひざD"),
            ("foot", f"shin_{side}", "Ankle", "足首D"),
            ("toe", f"foot_{side}", "Toe", "足先EX"),
        ):
            native[f"{label}_{side}"] = (parent, f"{eng}_{target}", f"{source}.{jp}")
        for finger, source in FINGERS.items():
            if model == "miku" and finger == "pinky":
                continue
            native[f"{finger}_{side}"] = (f"hand_{side}", f"{eng}_{finger.title()}_01", f"{source}.{jp}")
    for i, (key, name) in enumerate(SKIRT_NAMES.items()):
        native[f"skirt_{key}"] = ("hips", f"EX_{name}_skirt_01", f"スカート_3_{i * 5}")
    return native


def source_data(scene):
    rig, = (o for o in scene.objects if o.type == "ARMATURE")
    mesh, = (o for o in scene.objects if o.type == "MESH" and o.data.shape_keys
             and "mmd_sdef_c" in o.data.shape_keys.key_blocks)
    return rig, mesh


def import_section(path):
    before = set(bpy.context.scene.objects)
    if "FINISHED" not in bpy.ops.wm.collada_import(filepath=str(path.resolve()), import_units=True):
        raise RuntimeError(f"Collada import failed: {path}")
    added = set(bpy.context.scene.objects) - before
    bpy.context.view_layer.update()
    rig, = (o for o in added if o.type == "ARMATURE")
    meshes = sorted((o for o in added if o.type == "MESH"), key=lambda o: o.name)
    return rig, meshes, added


def world_rest(rig, name, transform):
    bone = rig.data.bones[name]
    return transform @ rig.matrix_world @ bone.matrix_local, max(.012, bone.length * transform.to_scale().x)


def smoothstep(value):
    value = max(0, min(1, value))
    return value * value * (3 - 2 * value)


def hair_roles(model, head_rig, transform):
    if model == "miku":
        return {
            f"hair_{side}{i}": ("head" if i == 0 else f"hair_{side}{i-1}", f"tail_{n}.{side.upper()}")
            for side in SIDES for i, n in enumerate((2, 7))
        }
    candidates = []
    for bone in head_rig.data.bones:
        if bone.name.startswith("EX_") and "hair" in bone.name.lower():
            pos = (transform @ head_rig.matrix_world @ bone.head_local)
            candidates.append((bone.name, pos))
    if not candidates:
        return {}
    selected = {}
    for role, selector in (
        ("hair_l", lambda name: "left" in name.lower() and ("bs_" in name.lower() or "s_" in name.lower())),
        ("hair_r", lambda name: "right" in name.lower() and ("bs_" in name.lower() or "s_" in name.lower())),
        ("hair_b", lambda name: "back" in name.lower() or "tail" in name.lower()),
    ):
        choices = [(name, position) for name, position in candidates if selector(name)]
        if choices:
            # Use a proximal bend pivot for each preserved hair mass.
            name, _ = max(choices, key=lambda item: item[1].z)
            selected[role] = ("head", name)
    return selected


def make_rig(model, body, head, transform):
    layout = build_layout(model)
    data = bpy.data.armatures.new(f"{model}_skin")
    rig = bpy.data.objects.new(f"{model}_rig", data)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    for role, (parent, target, source) in layout.items():
        bone = data.edit_bones.new(f"{model}_{role}")
        native = source if model == "miku" else target
        if native and native in body.data.bones:
            bone.matrix, bone.length = world_rest(body, native, transform)
        elif role.startswith("skirt_"):
            axis = {"front": (0,-.11), "left": (.14,0), "back": (0,.11), "right": (-.14,0)}
            hip = transform @ body.matrix_world @ body.data.bones["Hip"].head_local
            x, y = axis[role.split("_")[-1]]
            bone.head = hip + Vector((x,y,.025))
            bone.tail = bone.head + Vector((0,0,-.10))
        elif role == "anchor":
            bone.head = (0,0,0)
            bone.tail = (0,0,.12)
        else:
            raise RuntimeError(f"{model} is missing the required joint {native}")
        if parent:
            bone.parent = data.edit_bones[f"{model}_{parent}"]
    hair = hair_roles(model,head,transform)
    for role, (parent, native) in hair.items():
        bone = data.edit_bones.new(f"{model}_{role}")
        bone.matrix, bone.length = world_rest(head,native,transform)
        bone.parent = data.edit_bones[f"{model}_{parent}"]
    bpy.ops.object.mode_set(mode="OBJECT")
    if len(data.bones) > 40:
        raise RuntimeError(f"{model} has {len(data.bones)} joints")
    return rig, layout, hair


def convert_texture(image, max_side):
    if image is None:
        return None
    width, height = image.size
    if min(width, height) == 0:
        raise RuntimeError(f"Missing texture: {image.filepath}")
    target = tuple(2 ** min(int(math.log2(max_side)), round(math.log2(i))) for i in (width, height))
    if target != (width, height):
        image.scale(*target)
    image.file_format = "PNG"
    image.pack()
    return image


def texture_material(name, image, alpha, max_side):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    graph = mat.node_tree
    shader = graph.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (.55,.46,.48,1)
    shader.inputs["Roughness"].default_value = .86
    shader.inputs["Specular IOR Level"].default_value = .18
    if image:
        texture = graph.nodes.new("ShaderNodeTexImage")
        texture.image = convert_texture(image, max_side)
        graph.links.new(texture.outputs["Color"], shader.inputs["Base Color"])
        graph.links.new(texture.outputs["Color"], shader.inputs["Emission Color"])
        shader.inputs["Emission Strength"].default_value = .32
        if alpha:
            graph.links.new(texture.outputs["Alpha"], shader.inputs["Alpha"])
    mat.use_backface_culling = False
    return mat


def materials_for(model, meshes, texture_side):
    converted = {}
    table = {}
    ids = {mat for obj in meshes for mat in obj.data.materials if mat}
    for old in sorted(ids, key=lambda mat: mat.name):
        label = old.name.lower()
        if model == "miku" and ("◆" in old.name or "tear" in label or label in {"nose_sl","eyeball sl","eyeball sr"}):
            table[old] = None
            continue
        nodes = [node for node in old.node_tree.nodes if node.type == "TEX_IMAGE" and node.image]
        node = next((n for n in nodes if n.name == "mmd_base_tex"), None) if model == "miku" else next(iter(nodes),None)
        image = node.image if node else None
        alpha = any(piece in label for piece in ("eyelash","eyebrow","ehl")) if model != "miku" else (
            label in {"eyelash","eyelash2","hl","brow"})
        is_face = ("tex_face" in image.name.lower()) if model == "miku" and image else (
            model != "miku" and not any(token in label for token in ("_hair","_acc","_bdy")))
        key = (image, alpha)
        if key not in converted:
            converted[key] = texture_material(f"{model}_surface_{len(converted)+1}", image, alpha, texture_side)
        table[old] = (converted[key], is_face, label)
    return table


def rig_weights(model, bones, weights, layout, hair):
    def skirt_role(name):
        if model == "miku":
            index = int(name.rsplit("_",1)[1])
            return "skirt_" + tuple(SKIRT_NAMES)[round(index/5)%4]
        sector = "back" if "Back" in name or "BS_" in name else "front" if "Center" in name or "CS_" in name else (
            "left" if "Left" in name else "right")
        return f"skirt_{sector}"

    exact = {entry[2 if model=="miku" else 1]: role for role,entry in layout.items()}
    exact.update({entry[1]: role for role,entry in hair.items()})
    results = {}
    for name in weights:
        bone = bones.get(name)
        if not bone:
            continue
        if name in exact:
            results[name] = exact[name]
            continue
        if "skirt" in name.lower() or "スカート" in name:
            results[name] = skirt_role(name)
            continue
        if ("hair" in name.lower() or "tail" in name.lower()) and hair:
            filtered = {role: item for role,item in hair.items() if bones.get(item[1])}
            if filtered:
                results[name] = min(filtered, key=lambda role: (bones[filtered[role][1]].head_local-bone.head_local).length_squared)
                continue
        side = "l" if name.endswith(".L") or name.startswith("Left") else "r"
        if model=="miku" and ("腕捩" in name or "腕軸" in name):
            results[name] = f"arm_{side}"
            continue
        if model=="miku" and ("手捩" in name or "ひじ" in name and "D" not in name):
            results[name] = f"forearm_{side}"
            continue
        while bone and bone.name not in exact:
            bone = bone.parent
        results[name] = exact[bone.name] if bone else "hips"
    return results


class MeshParts:
    def __init__(self):
        self.coords, self.faces, self.uv, self.weights, self.shapes = [], [], [], [], []
        self.labels, self.slots = [], []
        self.normals = []

    def append(self, obj, table, transform, remap, face, key_blocks, preserve_normals):
        matrix = transform @ obj.matrix_world
        data = obj.data
        shape_set = [(role, key_blocks[name]) for role,name in MIKU_HEAD_KEYS.items()] if key_blocks and face else []
        uv_layer = data.uv_layers.active
        if preserve_normals:
            normal_layer = data.corner_normals
            normal_transform = matrix.to_3x3().inverted().transposed()
        seen = {}
        for polygon in data.polygons:
            material = table.get(data.materials[polygon.material_index])
            if material is None or material[1] != face:
                continue
            converted, _, label = material
            if converted not in self.slots:
                self.slots.append(converted)
            self.labels.append(label)
            face_indices = []
            for loop_id, vertex_id in zip(polygon.loop_indices,polygon.vertices):
                if vertex_id not in seen:
                    seen[vertex_id] = len(self.coords)
                    v = data.vertices[vertex_id]
                    self.coords.append(matrix@v.co)
                    merged = defaultdict(float)
                    for g in v.groups:
                        role = remap.get(obj.vertex_groups[g.group].name)
                        if role is not None and g.weight > 0:
                            merged[role] += g.weight
                    chosen = sorted(merged.items(),key=lambda item: -item[1])[:4]
                    total = sum(weight for _,weight in chosen)
                    fallback = "head" if face else "hips"
                    self.weights.append([(role,weight/total) for role,weight in chosen] if total > 0 else [(fallback,1)])
                    self.shapes.append({role:matrix@block.data[vertex_id].co for role,block in shape_set})
                face_indices.append(seen[vertex_id])
                self.uv.append(tuple(uv_layer.data[loop_id].uv) if uv_layer else (0,0))
                if preserve_normals:
                    self.normals.append(tuple((normal_transform @ normal_layer[loop_id].vector).normalized()))
            self.faces.append((face_indices,self.slots.index(converted)))

    def finish(self, rig, label, model):
        data = bpy.data.meshes.new(f"{model}_{label}")
        data.from_pydata(self.coords, [], [f for f,_ in self.faces])
        data.update()
        obj = bpy.data.objects.new(data.name,data)
        bpy.context.collection.objects.link(obj)
        obj.parent = rig
        for mat in self.slots:
            data.materials.append(mat)
        data.uv_layers.new().data.foreach_set("uv",[c for uv in self.uv for c in uv])
        for polygon, (_,material) in zip(data.polygons,self.faces):
            polygon.material_index = material
            polygon.use_smooth = True
        if self.normals:
            data.normals_split_custom_set(self.normals)
        groups = {role:obj.vertex_groups.new(name=f"{model}_{role}") for role in
                  sorted({role for pairs in self.weights for role,_ in pairs})}
        for i,pairs in enumerate(self.weights):
            for role,weight in pairs:
                groups[role].add([i],weight,"REPLACE")
        obj.modifiers.new("Skin","ARMATURE").object = rig
        return obj


def add_face_motion(model, face, obj):
    if model == "miku":
        obj.shape_key_add(name="Basis")
        for role in MIKU_HEAD_KEYS:
            target = obj.shape_key_add(name=f"{model}_{role}")
            for i, shape in enumerate(face.shapes):
                target.data[i].co = shape[role]
        return

    region = defaultdict(set)
    for (indices,_), label in zip(face.faces,face.labels):
        region[label.split(".")[0]].update(indices)
    eye = set().union(*(ids for name,ids in region.items() if "_eye_" in name or "_ehl_" in name))
    lashes = set().union(*(ids for name,ids in region.items() if "_eyelash_" in name))
    brow = set().union(*(ids for name,ids in region.items() if "_eyebrow_" in name))
    skin = set().union(*(ids for name,ids in region.items() if re.fullmatch(r"mtl_chr_(00)?",name)))
    if not eye or not skin:
        raise RuntimeError(f"{model} face has no eye or skin material regions")
    center_x = (min(face.coords[i].x for i in eye)+max(face.coords[i].x for i in eye))/2
    eye_z = (min(face.coords[i].z for i in eye)+max(face.coords[i].z for i in eye))/2
    mouth_z = eye_z-.069
    near_mouth = {i for i in skin if abs(face.coords[i].x-center_x)<.038 and
                  abs(face.coords[i].z-mouth_z)<.028 and face.coords[i].y<-.012}
    if len(near_mouth) < 12:
        front = sorted((face.coords[i].y for i in skin if abs(face.coords[i].x-center_x)<.04 and
                        abs(face.coords[i].z-mouth_z)<.030))
        if front:
            near_mouth = {i for i in skin if abs(face.coords[i].x-center_x)<.04 and
                          abs(face.coords[i].z-mouth_z)<.030 and face.coords[i].y<front[0]+.034}
    print(f"FACE {model}: eye z={eye_z:.3f}, mouth z={mouth_z:.3f}, {len(near_mouth)} mouth vertices", flush=True)
    obj.shape_key_add(name="Basis")
    for role in ("blink","wink_l","wink_r","smile","a","i","u","e","o","brow"):
        key = obj.shape_key_add(name=f"{model}_{role}")
        if role.startswith(("blink","wink")):
            for i in eye | lashes:
                co = face.coords[i]
                selected = role == "blink" or (co.x > center_x) == (role == "wink_l")
                if selected:
                    key.data[i].co.z = eye_z-.007 + .07*(co.z-eye_z)
                    if i in eye:
                        key.data[i].co.y += .025
        elif role == "brow":
            for i in brow:
                co = face.coords[i]
                key.data[i].co.z += max(0,.01-.26*abs(co.x-center_x))
        else:
            width, opening = {"a":(1.04,.018), "i":(1.19,.008), "u":(.79,.008),
                              "e":(1.10,.012), "o":(.84,.016), "smile":(1.17,.005)}[role]
            for i in near_mouth:
                co = face.coords[i]
                dx, dz = co.x-center_x, co.z-mouth_z
                strength = (1-smoothstep(abs(dx)/.038))*(1-smoothstep(abs(dz)/.03))
                key.data[i].co.x += (width-1)*dx*strength
                key.data[i].co.z += math.copysign(opening,dz)*strength
                if role == "smile":
                    key.data[i].co.z += .19*abs(dx)*strength


def make_performer(model, input_path, source_rig, source_mesh, high_detail=False):
    if model == "miku":
        body, head = source_rig, source_rig
        meshes = [source_mesh]
        sources = set()
        transform = Matrix.Translation(-body.matrix_world.translation)
    else:
        body_path, = input_path.rglob("mdl_bdy_*.dae")
        head_path, = input_path.rglob("mdl_chr_*.dae")
        body, body_meshes, body_objects = import_section(body_path)
        head, head_meshes, head_objects = import_section(head_path)
        meshes, sources = body_meshes + head_meshes, body_objects | head_objects
        bounds = [o.matrix_world @ Vector(v) for o in body_meshes for v in o.bound_box]
        floor = min(v.z for v in bounds)
        transform = Matrix.Scale(1.59,4) @ Matrix.Translation((0,0,-floor))
    rig, layout, hair = make_rig(model,body,head,transform)
    table = materials_for(model,meshes,2048 if high_detail else 1024)
    body_parts, face_parts = MeshParts(), MeshParts()
    for obj in meshes:
        bones = (head if obj.parent == head else body).data.bones
        remap = rig_weights(model,bones,[g.name for g in obj.vertex_groups],layout,hair)
        key_blocks = obj.data.shape_keys.key_blocks if obj.data.shape_keys else None
        body_parts.append(obj,table,transform,remap,False,key_blocks,high_detail)
        face_parts.append(obj,table,transform,remap,True,key_blocks,high_detail)
    body_obj, face_obj = body_parts.finish(rig,"body",model), face_parts.finish(rig,"face",model)
    add_face_motion(model,face_parts,face_obj)
    if model == "miku":
        bpy.context.view_layer.objects.active = body_obj
        simplify = body_obj.modifiers.new("Mobile body LOD","DECIMATE")
        face_obj.data.calc_loop_triangles()
        body_obj.data.calc_loop_triangles()
        triangle_budget = 49_500 if high_detail else 45_000
        available = triangle_budget-len(face_obj.data.loop_triangles)
        simplify.ratio = min(1,available/len(body_obj.data.loop_triangles))
        simplify.use_collapse_triangulate = True
        bpy.ops.object.modifier_move_up(modifier=simplify.name)
        bpy.ops.object.modifier_apply(modifier=simplify.name)
    for obj in sources:
        bpy.data.objects.remove(obj,do_unlink=True)
    return rig, body_obj, face_obj, layout, hair
