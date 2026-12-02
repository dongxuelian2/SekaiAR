"""Reopen a delivered Kivicube package in Blender and record its stage and GLB clips."""

import argparse
import itertools
import json
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from bpy_extras.object_utils import world_to_camera_view


def config():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("delivery",type=Path)
    parser.add_argument("blend",type=Path)
    parser.add_argument("--silent-video",type=Path)
    parser.add_argument("--inspect",type=Path,help="Output directory for contact-sheet frames and measurements.")
    parser.add_argument("--render",action="store_true")
    return parser.parse_args(sys.argv[sys.argv.index("--")+1:])


def import_asset(path, x, y, z):
    before = set(bpy.context.scene.objects)
    if "FINISHED" not in bpy.ops.import_scene.gltf(filepath=str(path.resolve()),import_pack_images=True):
        raise RuntimeError(f"Could not reopen {path}")
    added = set(bpy.context.scene.objects)-before
    armatures = [obj for obj in added if obj.type=="ARMATURE"]
    meshes = [obj for obj in added if obj.type=="MESH" and (not armatures or
              any(modifier.type=="ARMATURE" and modifier.object in armatures for modifier in obj.modifiers))]
    if armatures and len(meshes)!=2:
        raise RuntimeError(f"{path.name} should reopen as exactly two skinned meshes.")
    roots = [obj for obj in [*meshes,*armatures,*[obj for obj in added if obj.type=="EMPTY"]]
             if obj.parent is None]
    for obj in roots:
        obj.location += Vector((x,-z,y))
    if not meshes:
        raise RuntimeError(f"{path.name} contains no mesh.")
    return meshes, armatures


def light(scene, name, xyz, intensity, color, size):
    data = bpy.data.lights.new(name,"AREA")
    data.energy, data.color, data.shape, data.size = intensity,color,"DISK",size
    data.specular_factor = .22
    data.use_shadow_jitter = False
    obj = bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    obj.location = xyz
    obj.rotation_euler = (Vector((0,0,1.6))-obj.location).to_track_quat("-Z","Y").to_euler()


def make_camera(scene):
    camera = bpy.data.cameras.new("Free camera")
    rig = bpy.data.objects.new("Free camera",camera)
    scene.collection.objects.link(rig)
    scene.camera = rig
    camera.lens = 40
    camera.clip_end = 80
    shots = (
        (0,-6,8.2,2.86), (17,0,7.8,2.76), (37,24,8.2,3.03),
        (58,27,8.7,3.38), (71,16,8.4,3.05), (87,-16,8.1,2.92),
        (104,-26,8.65,3.38), (120,-29,8.86,3.64), (135,-20,8.0,3.05),
        (154,10,7.85,2.88), (170,23,8.6,3.50), (183,29,8.9,3.87),
        (198,12,8.3,3.17), (215,0,8.04,3.08),
    )
    rig.rotation_mode = "QUATERNION"
    for seconds,heading,radius,z in shots:
        angle = math.radians(heading)
        rig.location = (radius*math.sin(angle),-radius*math.cos(angle)-.29,z)
        target = Vector((0,.27,1.52))
        rig.rotation_quaternion = (target-rig.location).to_track_quat("-Z","Y")
        frame = seconds*scene.render.fps+1
        rig.keyframe_insert("location",frame=frame)
        rig.keyframe_insert("rotation_quaternion",frame=frame)
    return rig


def field_bounds(points):
    return [(min(values),max(values)) for values in zip(*points)]


def overlap(a,b):
    return [min(hi,other_hi)-max(lo,other_lo) for (lo,hi),(other_lo,other_hi) in zip(a,b)]


def origins(actors, depsgraph):
    result = {}
    for model, (_,armatures) in actors.items():
        armature, = armatures
        rig = armature.evaluated_get(depsgraph)
        for role in ("hips","head","hand_l","hand_r","foot_l","foot_r"):
            bone = rig.pose.bones[f"{model}_{role}"]
            result[model,role] = rig.matrix_world @ bone.head
    return result


def geometry(meshes, depsgraph):
    points, faces = [], []
    for mesh in meshes:
        evaluated = mesh.evaluated_get(depsgraph)
        data = evaluated.to_mesh()
        start = len(points)
        points.extend(evaluated.matrix_world@vertex.co for vertex in data.vertices)
        faces.extend(tuple(start+i for i in polygon.vertices) for polygon in data.polygons)
        evaluated.to_mesh_clear()
    return points, faces


def inspect(scene, actors, output):
    output.mkdir(parents=True,exist_ok=True)
    role_ranges = {}
    minimum_pair = [float("inf"),None]
    maximum_step = [0,None]
    rendered = []
    contacts, overlaps = [], 0
    outside_camera = []
    floor_range = {model:[math.inf,-math.inf] for model in actors}
    shots = {1,350,1125,1815,2640,3545,4650,5415,5930,6445}
    previous = {}
    for frame in range(1,scene.frame_end+1):
        scene.frame_set(frame)
        depsgraph = bpy.context.evaluated_depsgraph_get()
        positions = origins(actors,depsgraph)
        for role, value in positions.items():
            state = role_ranges.setdefault("/".join(role),[[math.inf,-math.inf] for _ in range(3)])
            for axis, position in enumerate(value):
                state[axis][0] = min(state[axis][0],position)
                state[axis][1] = max(state[axis][1],position)
            if role in previous:
                step = (value-previous[role]).length
                if step > maximum_step[0]:
                    maximum_step = [step,[frame,*role]]
        previous = positions
        for left,right in itertools.combinations(actors,2):
            for l,r in itertools.product(("hand_l","hand_r","head"),repeat=2):
                distance = (positions[left,l]-positions[right,r]).length
                if distance < minimum_pair[0]:
                    minimum_pair = [distance,[frame,left,l,right,r]]
        if frame%37 == 1 or frame in shots:
            actor_bounds = {}
            current = {}
            trees = {}
            for model,(meshes,_) in actors.items():
                points, faces = geometry(meshes,depsgraph)
                current[model] = points,faces
                box = field_bounds(points)
                actor_bounds[model] = box
                z = box[2][0]
                floor_range[model][0] = min(floor_range[model][0],z)
                floor_range[model][1] = max(floor_range[model][1],z)
                corners = (Vector(p) for p in itertools.product(*box))
                if any(not (-.02 <= p.x <= 1.02 and -.02 <= p.y <= 1.02)
                       for p in (world_to_camera_view(scene,scene.camera,v) for v in corners)):
                    outside_camera.append([frame,model])
            for left,right in itertools.combinations(actors,2):
                touching = overlap(actor_bounds[left],actor_bounds[right])
                if min(touching) >= 0:
                    overlaps += 1
                    for model in (left,right):
                        if model not in trees:
                            trees[model] = BVHTree.FromPolygons(*current[model],all_triangles=True)
                    if trees[left].overlap(trees[right]):
                        contacts.append([frame,left,right])
        if frame in shots:
            out = output/f"reimport-{frame:04}.png"
            scene.render.image_settings.file_format = "PNG"
            scene.render.filepath = str(out.resolve())
            bpy.ops.render.render(write_still=True)
            rendered.append(out.name)
    report = {
        "evaluatedFrames":scene.frame_end, "reimportedActors":list(actors),
        "closestCrossActorHeadOrHandMetres":minimum_pair,
        "maximumAdjacentLandmarkDeltaMetres":maximum_step,
        "meshBoxOverlapCount":overlaps,"meshIntersectionSamples":contacts,"framingWarnings":outside_camera,
        "lowestVertexRangeMetres":floor_range,
        "landmarkBounds":role_ranges,"renderedFrames":rendered,
    }
    (output/"playback.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")


def main():
    args = config()
    manifest = json.loads((args.delivery/"placement.json").read_text(encoding="utf-8"))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "Samsa - Exported five"
    scene.render.fps = manifest["fps"]
    scene.frame_start,scene.frame_end = 1,1+round(manifest["duration"]*scene.render.fps)
    actors = {}
    for row in manifest["models"]:
        meshes,armatures = import_asset(args.delivery/row["file"],*row["position"])
        if row.get("clip"):
            actors[Path(row["file"]).stem] = meshes,armatures
    make_camera(scene)
    scene.world = bpy.data.worlds.new("Nightcord sky")
    scene.world.use_nodes = True
    sky = scene.world.node_tree.nodes["Background"]
    sky.inputs["Color"].default_value = (.023,.015,.05,1)
    sky.inputs["Strength"].default_value = .72
    scene.view_settings.view_transform = "Standard"
    light(scene,"Soft key",(0,-4,5),780,(.91,.83,1),6.8)
    light(scene,"Lavender front",(-4,-1.6,4.3),340,(.65,.57,1),4.4)
    light(scene,"Magenta rim",(3,2.9,4.2),610,(1,.31,.61),3.8)
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = 8 if args.inspect else 4
    scene.render.resolution_x,scene.render.resolution_y = 960,540
    scene.render.resolution_percentage = 100
    scene.render.use_sequencer = False
    scene.sequence_editor_create().strips.new_sound(
        "Samsa",str((args.delivery/manifest["audio"]).resolve()),channel=1,frame_start=1)
    scene.sync_mode = "AUDIO_SYNC"
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=="VIEW_3D":
                view = area.spaces.active
                view.overlay.show_overlays = False
                view.region_3d.view_location = (0,.27,1.52)
                view.region_3d.view_rotation = Vector((0,1,-.25)).to_track_quat("-Z","Y")
                view.region_3d.view_distance = 8
                view.shading.type = "MATERIAL"
    scene.frame_set(1)
    bpy.ops.file.pack_all()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(args.blend.resolve()))
    if args.inspect:
        inspect(scene,actors,args.inspect)
    if args.render:
        if not args.silent_video:
            raise RuntimeError("--render requires --silent-video")
        scene.render.image_settings.file_format = "FFMPEG"
        scene.render.ffmpeg.format = "MPEG4"
        scene.render.ffmpeg.codec = "H264"
        scene.render.ffmpeg.audio_codec = "NONE"
        scene.render.filepath = str(args.silent_video.resolve())
        bpy.ops.render.render(animation=True)


if __name__ == "__main__":
    main()
