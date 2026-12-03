"""Fit the verified tevy stage to Kivicube's model budget."""

import argparse
from pathlib import Path
import sys

import bpy
from mathutils import Matrix


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(args.source.resolve()))
    pieces = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if not any("stage_deck" in piece.name for piece in pieces):
        raise RuntimeError("Expected the tevy Concert Stage deck.")

    transform = Matrix.Diagonal((.49, .52, .50, 1))
    bpy.ops.object.select_all(action="DESELECT")
    for piece in pieces:
        piece.data = piece.data.copy()
        piece.data.transform(transform @ piece.matrix_world)
        piece.parent = None
        piece.matrix_world = Matrix.Identity(4)
        piece.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    bpy.ops.object.join()
    stage = bpy.context.object
    stage.name = "nightcord_stage"
    stage.data.name = "nightcord_stage_mesh"
    simplify = stage.modifiers.new("Mobile stage LOD", "DECIMATE")
    simplify.ratio = .46
    simplify.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=simplify.name)
    textures = set()
    for i, material in enumerate(stage.data.materials, 1):
        material.name = f"stage_surface_{i}"
        for node in material.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image:
                textures.add(node.image)
    for i, image in enumerate(sorted(textures, key=lambda texture: texture.name), 1):
        width, height = image.size
        while max(width, height) > 1024:
            width, height = width // 2, height // 2
        image.scale(width, height)
        image.name = f"stage_texture_{i}"
        image.file_format = "PNG"
        image.pack()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(args.output.resolve()), export_format="GLB", use_selection=True,
        export_animations=False, export_tangents=True, export_image_format="AUTO",
    )


if __name__ == "__main__":
    main()
