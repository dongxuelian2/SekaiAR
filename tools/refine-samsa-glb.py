"""Restore matching source normals and tune portable materials within the current GLB budget."""

import argparse
import json
from pathlib import Path
import shutil
import struct

import numpy as np


CAST = ("ena", "mafuyu", "kanade", "mizuki", "miku")
COMPONENTS = {5121: "u1", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
COMPONENT_COUNTS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def read_glb(path):
    raw = path.read_bytes()
    header, version, size, json_size, chunk = struct.unpack_from("<4sIII4s", raw)
    if (header, version, size, chunk) != (b"glTF", 2, len(raw), b"JSON"):
        raise ValueError(f"Invalid GLB header: {path}")
    bin_size, chunk = struct.unpack_from("<I4s", raw, 20 + json_size)
    data = bytearray(raw[28 + json_size:])
    if chunk != b"BIN\x00" or bin_size != len(data):
        raise ValueError(f"Invalid GLB binary chunk: {path}")
    return json.loads(raw[20:20 + json_size]), data


def accessor(glb, index):
    doc, data = glb
    item = doc["accessors"][index]
    view = doc["bufferViews"][item["bufferView"]]
    components = COMPONENT_COUNTS[item["type"]]
    shape = (item["count"],) if components == 1 else (item["count"], components)
    if "sparse" in item or "byteStride" in view or view["buffer"] != 0:
        raise ValueError("Expected densely packed Blender accessors")
    return np.ndarray(shape, dtype=COMPONENTS[item["componentType"]], buffer=data,
                      offset=view.get("byteOffset", 0) + item.get("byteOffset", 0))


def restore_normals(baseline, reference, actor):
    restored = {}
    for mesh, source_mesh in zip(baseline[0]["meshes"], reference[0]["meshes"], strict=True):
        # The reference Miku body has a different decimation. The face is intact in both exports.
        if actor == "miku" and mesh["name"] == "miku_body":
            continue
        changed = 0
        for old, source in zip(mesh["primitives"], source_mesh["primitives"], strict=True):
            old_corners = accessor(baseline, old["indices"])
            source_corners = accessor(reference, source["indices"])
            old_attrs, source_attrs = old["attributes"], source["attributes"]
            for attribute in ("POSITION", "TEXCOORD_0"):
                if not np.array_equal(accessor(baseline, old_attrs[attribute])[old_corners],
                                      accessor(reference, source_attrs[attribute])[source_corners]):
                    raise ValueError(f"{mesh['name']} has nonmatching {attribute} corners")
            normals = accessor(baseline, old_attrs["NORMAL"])
            source_normals = accessor(reference, source_attrs["NORMAL"])[source_corners]
            average = np.zeros_like(normals, dtype=np.float64)
            np.add.at(average, old_corners, source_normals)
            lengths = np.linalg.norm(average, axis=1)
            used = lengths > 1e-8
            replacement = average[used] / lengths[used, None]
            changed += int(np.count_nonzero(np.linalg.norm(replacement - normals[used], axis=1) > 1e-5))
            normals[used] = replacement
        restored[mesh["name"]] = changed
    return restored


def tune_materials(doc):
    for material in doc["materials"]:
        pbr = material["pbrMetallicRoughness"]
        base = pbr.get("baseColorTexture")
        if base:
            image = doc["images"][doc["textures"][base["index"]]["source"]]["name"].lower()
            if image.startswith("tex_eye"):
                roughness, fill = .72, .37
            elif "tex_face" in image or "tex_chr" in image:
                roughness, fill = .83, .24
            elif "hair" in image or "tails" in image:
                roughness, fill = .66, .20
            elif material.get("alphaMode") == "BLEND":
                roughness, fill = .86, .28
            else:
                roughness, fill = .79, .19
            pbr["roughnessFactor"] = roughness
            material["emissiveFactor"] = [fill] * 3
        if "extensions" in material:
            material["extensions"].pop("KHR_materials_specular", None)
            if not material["extensions"]:
                del material["extensions"]
    for key in ("extensionsUsed", "extensionsRequired"):
        if "KHR_materials_specular" in doc.get(key, ()):
            doc[key].remove("KHR_materials_specular")
            if not doc[key]:
                del doc[key]


def encode_glb(doc, data):
    content = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    content += b" " * (-len(content) % 4)
    return (struct.pack("<4sIII4s", b"glTF", 2, 28 + len(content) + len(data), len(content), b"JSON")
            + content + struct.pack("<I4s", len(data), b"BIN\x00") + data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("reference", type=Path, help="The existing Blender --high-detail export.")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.output.resolve() in (args.baseline.resolve(), args.reference.resolve()):
        parser.error("Use a separate output directory")
    args.output.mkdir(parents=True, exist_ok=True)
    report = {}
    for actor in CAST:
        filename = f"{actor}.glb"
        old = args.baseline / filename
        glb = read_glb(old)
        restored = restore_normals(glb, read_glb(args.reference / filename), actor)
        tune_materials(glb[0])
        result = encode_glb(*glb)
        initial_size = old.stat().st_size
        if len(result) > initial_size:
            raise ValueError(f"{filename} exceeds its {initial_size}-byte budget")
        (args.output / filename).write_bytes(result)
        report[filename] = {"beforeBytes": initial_size, "afterBytes": len(result),
                            "updatedVertexNormals": restored}
    for filename in ("stage.glb", "placement.json"):
        shutil.copyfile(args.baseline / filename, args.output / filename)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
