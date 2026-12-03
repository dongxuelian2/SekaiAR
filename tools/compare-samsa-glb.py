"""Render the delivered GLBs before and after with locked poses, cameras and lights."""

import argparse
import json
from pathlib import Path
import runpy
import sys

import bpy
from mathutils import Vector


RENDER = runpy.run_path(str(Path(__file__).with_name("render-kivicube-cast.py")))
GROUP_SHOTS = (
    ("front-0350", 350, (0, -8.7, 2.8)),
    ("side-1815", 1815, (4.4, -7.6, 3.0)),
    ("low-pose-2582", 2582, (-3.8, -8.25, 3.15)),
    ("reach-5415", 5415, (2.8, -8.5, 3.1)),
)


def point_at(obj, target):
    obj.rotation_euler = (target - obj.location).to_track_quat("-Z", "Y").to_euler()


def shot(scene, camera, file, location, target, lens, size):
    camera.location = location
    point_at(camera, Vector(target))
    camera.data.lens = lens
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.filepath = str(file.resolve())
    bpy.ops.render.render(write_still=True)


def render_cast(directory, output, portrait_cameras):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = 16
    scene.view_settings.view_transform = "AgX"
    scene.render.image_settings.file_format = "PNG"
    scene.world = bpy.data.worlds.new("Nightcord comparison")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (.032, .025, .058, 1)
    background.inputs["Strength"].default_value = .72
    bpy.ops.object.camera_add()
    camera = scene.camera = bpy.context.object

    actors = {}
    placement = json.loads((directory / "placement.json").read_text(encoding="utf-8"))
    for row in placement["models"]:
        meshes, rigs = RENDER["import_asset"](directory / row["file"], *row["position"])
        actors[Path(row["file"]).stem] = (meshes, rigs)
    for name, xyz, power, tint, size in (
        ("Soft key", (0, -4, 5), 880, (1, .93, .91), 6.8),
        ("Lavender front", (-4, -1.6, 4.3), 340, (.68, .64, 1), 4.4),
        ("Magenta rim", (3, 2.9, 4.2), 610, (1, .31, .61), 3.8),
    ):
        RENDER["light"](scene, name, xyz, power, tint, size)
    group_lights = [obj for obj in scene.objects if obj.type == "LIGHT"]
    for name, frame, location in GROUP_SHOTS:
        scene.frame_set(frame)
        shot(scene, camera, output / f"{name}.png", location, (0, .18, 1.53), 40, (960, 540))

    scene.frame_set(350)
    for obj in group_lights:
        obj.hide_render = True
    portrait_lights = []
    for index, (power, tint, size) in enumerate((
        (150, (1, .94, .91), 2.3), (68, (.76, .80, 1), 2.5), (100, (.86, .70, 1), 1.8),
    )):
        RENDER["light"](scene, f"Portrait {index}", (0, -3, 4), power, tint, size)
        portrait_lights.append(bpy.data.objects[f"Portrait {index}"])
    for actor, (meshes, rigs) in actors.items():
        if not rigs:
            continue
        for other_meshes, _ in actors.values():
            for obj in other_meshes:
                obj.hide_render = obj not in meshes
        if actor not in portrait_cameras:
            rig, = rigs
            bone = rig.pose.bones[f"{actor}_head"]
            pose = rig.matrix_world.to_quaternion() @ bone.matrix.to_quaternion()
            forward = pose @ bone.bone.matrix_local.to_quaternion().inverted() @ Vector((0, -1, 0))
            side = forward.cross(Vector((0, 0, 1))).normalized()
            head = rig.matrix_world @ bone.head
            target = head + Vector((0, 0, -.024))
            portrait_cameras[actor] = (target + 1.19 * forward + Vector((0, 0, .08)), target, (
                head + forward * 2 - side * 1.5 + Vector((0, 0, 2)),
                head + forward * 1.5 + side * 1.3 + Vector((0, 0, .5)),
                head - forward * 1.5 + Vector((0, 0, 1.2)),
            ))
        location, target, lights = portrait_cameras[actor]
        for lamp, position in zip(portrait_lights, lights, strict=True):
            lamp.location = position
            point_at(lamp, target)
        shot(scene, camera, output / f"face-{actor}.png", location, target, 63, (420, 480))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("refined", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    cameras = {}
    for name, directory in (("before", args.baseline), ("after", args.refined)):
        output = args.output / name
        output.mkdir(parents=True, exist_ok=True)
        render_cast(directory, output, cameras)


if __name__ == "__main__":
    main()
