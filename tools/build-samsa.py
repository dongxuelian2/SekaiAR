"""Build the local Samsa Blender project from the verified stage and authorized inputs."""

import argparse
import math
from pathlib import Path
import sys
import unicodedata

import bpy
from mathutils import Vector


SCALE = 0.08
FPS = 30
DECK_HEIGHT = 1.6
VIEW_TARGET = (0, 0.8, 2.45)
CAMERA_RIG = (
    ("Front", (0, -5.8, 3.15), 46),
    ("Left", (-4.8, -4.5, 3.45), 42),
    ("Side", (5.7, -1.0, 3.25), 40),
    ("Back", (2.7, 3.75, 3.5), 32),
    ("High", (-2.4, -1.8, 7.4), 38),
)
REQUIRED_BONES = ("上半身2", "左腕捩", "右腕捩", "左手捩", "右手捩", "左親指0", "右親指0")


def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stage", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--stage-only", action="store_true")
    parser.add_argument("--model", type=Path)
    parser.add_argument("--motion", type=Path)
    parser.add_argument("--audio", type=Path)
    parser.add_argument("--mmd-tools", default="bl_ext.user_default.mmd_tools")
    parser.add_argument("--demo-output", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    if args.stage_only:
        if any((args.model, args.motion, args.audio, args.demo_output)):
            parser.error("--stage-only accepts the stage and blend output alone")
    elif not all((args.model, args.motion, args.audio, args.demo_output)):
        parser.error("the performance requires --model, --motion, --audio and --demo-output")

    for path in (args.stage, args.model, args.motion, args.audio):
        if path is not None and not path.is_file():
            parser.error(f"file missing: {path}")
    if args.output.suffix.lower() != ".blend":
        parser.error("--output must use .blend")
    if args.demo_output and args.demo_output.suffix.lower() != ".mp4":
        parser.error("--demo-output must use .mp4")
    for path in (args.output, args.demo_output):
        if path and path.exists():
            parser.error(f"output already exists: {path}")
    return args


def point_at(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat("-Z", "Y").to_euler()


def add_area(scene, name, position, color, power, size):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = power
    data.color = color
    data.shape = "DISK"
    data.size = size
    light = bpy.data.objects.new(name, data)
    scene.collection.objects.link(light)
    light.location = position
    point_at(light, VIEW_TARGET)


def import_stage(scene, path):
    before = set(scene.objects)
    result = bpy.ops.import_scene.gltf(filepath=str(path.resolve()))
    if "FINISHED" not in result:
        raise RuntimeError("Blender could not import the Samsa stage")
    meshes = [obj for obj in set(scene.objects) - before if obj.type == "MESH"]
    if not any(obj.name.startswith("concert-stage_deck") for obj in meshes):
        raise RuntimeError("The verified concert deck is missing from the imported stage")
    print(f"Imported {len(meshes)} stage meshes")

    scene.world = bpy.data.worlds.new("Night sky")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get("Background")
    background.inputs["Color"].default_value = (0.08, 0.045, 0.14, 1)
    background.inputs["Strength"].default_value = 0.35

    add_area(scene, "Key", (1.2, -5.0, 6.2), (0.84, 0.76, 1.0), 1150, 5)
    add_area(scene, "Fill", (-5.8, -1.1, 4.2), (0.38, 0.52, 1.0), 580, 4)
    add_area(scene, "Rim", (1.7, 3.2, 5.7), (0.91, 0.30, 0.58), 1250, 3.5)

    cameras = []
    for name, position, lens in CAMERA_RIG:
        data = bpy.data.cameras.new(name)
        data.lens = lens
        camera = bpy.data.objects.new(name, data)
        scene.collection.objects.link(camera)
        camera.location = position
        point_at(camera, VIEW_TARGET)
        cameras.append(camera)
    scene.camera = cameras[0]
    return cameras


def import_actor(scene, args):
    try:
        result = bpy.ops.preferences.addon_enable(module=args.mmd_tools)
    except RuntimeError as error:
        raise RuntimeError(f"Install MMD Tools 4.5.14 ({args.mmd_tools}) before importing the actor") from error
    if "FINISHED" not in result:
        raise RuntimeError(f"Enable MMD Tools 4.5.14 ({args.mmd_tools}) before importing the actor")
    before = set(scene.objects)
    scene.frame_set(1)
    model = bpy.ops.mmd_tools.import_model(filepath=str(args.model.resolve()), scale=SCALE)
    objects = set(scene.objects) - before
    roots = [obj for obj in objects if getattr(obj, "mmd_type", None) == "ROOT"]
    rigs = [obj for obj in objects if obj.type == "ARMATURE"]
    if "FINISHED" not in model or len(roots) != 1 or len(rigs) != 1:
        raise RuntimeError("The model must import as one MMD character with an armature")

    root, rig = roots[0], rigs[0]
    names = {unicodedata.normalize("NFKC", bone.mmd_bone.name_j) for bone in rig.pose.bones}
    missing = [name for name in REQUIRED_BONES if name not in names]
    if missing:
        raise RuntimeError(f"The Samsa release requires these bones: {', '.join(missing)}")

    bpy.ops.object.select_all(action="DESELECT")
    root.select_set(True)
    bpy.context.view_layer.objects.active = root
    motion = bpy.ops.mmd_tools.import_vmd(
        filepath=str(args.motion.resolve()), scale=SCALE, margin=0, bone_mapper="PMX",
        update_scene_settings=False,
    )
    action = rig.animation_data.action if rig.animation_data else None
    if "FINISHED" not in motion or action is None or action.frame_range[1] <= 1:
        raise RuntimeError("The imported VMD did not produce a body action")
    shape_keys = [obj.data.shape_keys for obj in objects if obj.type == "MESH" and obj.data.shape_keys]
    morph_actions = [keys.animation_data.action for keys in shape_keys if keys.animation_data]
    if not any(action and action.frame_range[1] > 1 for action in morph_actions):
        raise RuntimeError("The imported VMD did not produce a shape-key action")
    root.location.z += DECK_HEIGHT
    return action.frame_range[1]


def add_sound(scene, audio):
    editor = scene.sequence_editor_create()
    strip = editor.strips.new_sound("Samsa", str(audio.resolve()), channel=1, frame_start=1)
    scene.frame_end = strip.frame_final_end - 1
    scene.use_audio = True
    scene.sync_mode = "AUDIO_SYNC"
    return scene.frame_end


def author_demo(scene, args, cameras):
    demo = scene.copy()
    demo.name = "Samsa - Multi-angle"
    demo.use_fake_user = True
    # The demo scene shares the performance objects and owns its camera cuts.
    demo.sequence_editor_clear()
    demo.render.use_sequencer = False
    for fraction, index in ((0, 0), (0.15, 1), (0.31, 2), (0.46, 3), (0.58, 0), (0.72, 4), (0.85, 1), (0.94, 0)):
        frame = round(1 + (demo.frame_end - 1) * fraction)
        marker = demo.timeline_markers.new(cameras[index].name, frame=frame)
        marker.camera = cameras[index]
    demo.render.filepath = str(args.demo_output.resolve())
    demo.render.image_settings.file_format = "FFMPEG"
    demo.render.ffmpeg.format = "MPEG4"
    demo.render.ffmpeg.codec = "H264"
    demo.render.ffmpeg.audio_codec = "NONE"
    demo["render_purpose"] = "Multi-angle recording"
    demo.frame_set(1)


def set_free_view(camera):
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                space = area.spaces.active
                space.overlay.show_overlays = False
                space.shading.type = "MATERIAL"
                space.shading.use_scene_lights = True
                space.shading.use_scene_world = True
                space.region_3d.view_location = VIEW_TARGET
                space.region_3d.view_distance = 8.5
                space.region_3d.view_rotation = camera.rotation_euler.to_quaternion()
                space.region_3d.view_perspective = "PERSP"


def main():
    args = arguments()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "Samsa - Stage preparation" if args.stage_only else "Samsa - Free view"
    scene.unit_settings.system = "METRIC"
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = 8
    scene.render.fps = FPS
    scene.render.fps_base = 1
    scene.frame_start = 1
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100

    cameras = import_stage(scene, args.stage)
    if not args.stage_only:
        action_end = import_actor(scene, args)
        audio_end = add_sound(scene, args.audio)
        difference = (audio_end - action_end) / FPS
        print(f"Body action ends at frame {action_end:.1f}; audio ends at frame {audio_end}")
        if abs(difference) > 4 or not math.isfinite(difference):
            raise RuntimeError("The VMD and soundtrack do not span the same song cut")
        scene.frame_end = max(audio_end, math.ceil(action_end))
        args.demo_output.parent.mkdir(parents=True, exist_ok=True)
        author_demo(scene, args, cameras)
        credits = bpy.data.texts.new("Credits")
        credits.write(
            "Samsa / ザムザ - teniwoha\n"
            "Choreography and performance - ひかる\n"
            "Motion capture and VMD - mobiusP\n"
            "Stage - tevy, Concert Stage v1, CC0\n"
            "Performer model - REMmaple, REM-style Nightcord Hatsune Miku\n"
            "Character design - CFM, SEGA, Colorful Palette\n"
            "Recording - teniwoha, published Samsa instrumental\n"
        )

    scene.frame_set(1)
    set_free_view(cameras[0])
    bpy.ops.file.pack_all()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(args.output.resolve()), check_existing=False)


if __name__ == "__main__":
    main()
