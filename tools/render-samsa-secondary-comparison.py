"""Render paired front, side and rear clips from the actual delivered character GLBs."""

import argparse
import json
from pathlib import Path
import runpy
import sys

import bpy
from mathutils import Vector


RENDER = runpy.run_path(str(Path(__file__).with_name("render-kivicube-cast.py")))
ANGLE = {"front": (0, -4, .16), "side": (4, -.32, .21), "rear": (-1.8, 3.6, .18)}


def render_clip(model, phase, shots, directory, output):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = 8
    scene.render.resolution_x, scene.render.resolution_y = 448, 480
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "FFMPEG"
    scene.render.ffmpeg.format = "MPEG4"
    scene.render.ffmpeg.codec = "H264"
    scene.render.ffmpeg.constant_rate_factor = "HIGH"
    scene.render.ffmpeg.audio_codec = "NONE"
    scene.world = bpy.data.worlds.new("Secondary motion review")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes["Background"]
    background.inputs["Color"].default_value = (.032, .038, .061, 1)
    background.inputs["Strength"].default_value = .58
    RENDER["import_asset"](directory / f"{model}.glb", 0, 0, 0)
    for name, location, power, color, size in (
        ("Key", (-3, -4, 4), 430, (1, .92, .91), 4),
        ("Fill", (3, -1, 2.7), 220, (.74, .79, 1), 3),
        ("Back", (-1, 3, 3.7), 410, (.90, .81, 1), 3),
    ):
        RENDER["light"](scene, name, location, power, color, size)
    bpy.ops.object.camera_add()
    camera = scene.camera = bpy.context.object
    camera.data.type = "ORTHO"
    for shot in shots:
        view, focus, frame = (shot[key] for key in ("view", "focus", "frame"))
        center = Vector((0, 0, .66 if focus == "skirt" else 1.13))
        camera.location = center + Vector(ANGLE[view])
        camera.rotation_euler = (center - camera.location).to_track_quat("-Z", "Y").to_euler()
        camera.data.ortho_scale = shot.get("orthoScale", 1.38 if focus == "skirt" else 1.85)
        scene.frame_start, scene.frame_end = max(1, frame - 27), min(6445, frame + 32)
        scene.render.filepath = str((output / f"{shot['name']}-{phase}-").resolve())
        print(f"Comparison {shot['name']} {phase}: {scene.frame_start}–{scene.frame_end}", flush=True)
        bpy.ops.render.render(animation=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    parser.add_argument("shots", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    shots = json.loads(args.shots.read_text(encoding="utf-8"))
    args.output.mkdir(parents=True, exist_ok=True)
    for phase, directory in (("before", args.before), ("after", args.after)):
        for model in dict.fromkeys(row["model"] for row in shots):
            render_clip(model, phase, [row for row in shots if row["model"] == model], directory, args.output)


if __name__ == "__main__":
    main()
