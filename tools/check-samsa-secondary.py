"""Compare exported Samsa skins and audit same-character contacts in Blender."""

import argparse
from copy import deepcopy
import hashlib
import json
from pathlib import Path
import runpy
import sys

import bpy
from mathutils.bvhtree import BVHTree
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from samsa_secondary_motion import BodyColliders, FPS, FRAMES, SecondaryRig, inverse, multiply, rotate


BAKE = runpy.run_path(str(Path(__file__).with_name("bake-samsa-secondary.py")))
RENDER = runpy.run_path(str(Path(__file__).with_name("render-kivicube-cast.py")))
LANDMARKS = (1, 350, 1794, 1815, 2580, 2582, 2585, 2587, 3545, 4675, 5415, 6445)
DEPTH_LIMIT = .005


def digest(data):
    return hashlib.sha256(data).hexdigest()


def fixed_signature(actor):
    doc = deepcopy(actor.doc)
    binary = actor.glb[1]

    def view_signature(index):
        view = doc["bufferViews"][index].copy()
        start = view.pop("byteOffset", 0)
        view["sha256"] = digest(binary[start:start + view["byteLength"]])
        return view

    def accessor_signature(index):
        item = deepcopy(doc["accessors"][index])
        if "bufferView" in item:
            item["bufferView"] = view_signature(item["bufferView"])
        if "sparse" in item:
            for field in ("indices", "values"):
                sparse = item["sparse"][field]
                sparse["bufferView"] = view_signature(sparse["bufferView"])
        return item

    dynamic = {actor.joints[joint] for group in actor.groups.values() for joint in group}
    for animation in doc["animations"]:
        for channel in animation["channels"]:
            sampler = animation["samplers"][channel["sampler"]]
            target = channel["target"]
            if target["node"] in dynamic and target["path"] == "rotation":
                del sampler["input"], sampler["output"]
            else:
                sampler["input"] = accessor_signature(sampler["input"])
                sampler["output"] = accessor_signature(sampler["output"])
    for skin in doc["skins"]:
        skin["inverseBindMatrices"] = accessor_signature(skin["inverseBindMatrices"])
    for mesh in doc["meshes"]:
        for primitive in mesh["primitives"]:
            primitive["indices"] = accessor_signature(primitive["indices"])
            for attrs in [primitive["attributes"], *primitive.get("targets", [])]:
                attrs.update({name: accessor_signature(i) for name, i in attrs.items()})
            # Re-normalized weights can differ by a few float32 ULPs across NumPy builds.
            for attribute in ("JOINTS_0", "WEIGHTS_0"):
                primitive["attributes"][attribute]["bufferView"].pop("sha256")
    for image in doc["images"]:
        image["bufferView"] = view_signature(image["bufferView"])
    for key in ("buffers", "bufferViews", "accessors"):
        del doc[key]
    return doc


def summarize_depth(depth):
    max_depth = depth.max(axis=1)
    return {
        "probes": depth.shape[1],
        "framesOver5mm": int(np.count_nonzero(max_depth > DEPTH_LIMIT)),
        "secondsOver5mm": round(float(np.count_nonzero(max_depth > DEPTH_LIMIT) / FPS), 3),
        "probeFramePairsOver5mm": int(np.count_nonzero(depth > DEPTH_LIMIT)),
        "sumOfDepthOver5mmMm": round(float((depth[depth > DEPTH_LIMIT] * 1000).sum()), 2),
        "p95FrameMaxMm": round(float(np.quantile(max_depth, .95) * 1000), 2),
        "worstFrame": 1 + int(np.argmax(max_depth)),
        "worstDepthMm": round(float(max_depth.max() * 1000), 2),
    }


def timeline(actor, probes):
    world, origins = actor.forward(actor.rotations, actor.translations)
    deltas = multiply(world, inverse(actor.rest_rotations))
    result, traces = {}, {}
    for kind, samples in probes.items():
        points, joints, weights = (np.array([actor.primitives[p][key][v] for p, v in samples])
                                   for key in ("points", "joints", "weights"))
        levers = points[:, None] - actor.rest_positions[joints]
        colliders = BodyColliders(actor, kind)
        skinned = origins[:, joints] + rotate(deltas[:, joints], levers)
        skinned = np.sum(weights[..., None] * skinned, axis=2)
        depths = np.stack([colliders.contacts(mesh, colliders.pose(pose, rotation))[0].max(axis=1)
                           for mesh, pose, rotation in zip(skinned, origins, deltas, strict=True)])
        traces[kind] = depths
        result[kind] = summarize_depth(np.maximum(0, depths))
        if kind == "hair":
            rig = SecondaryRig(actor, kind, actor.probes(kind, 80))
            directions = rotate(deltas[:, rig.joints], rig.bind_direction)
            cosine_up = directions[..., 1] / rig.radius[:, 0]
            result[kind]["tipDirections"] = {
                actor.roles[j]: {"maxUpDirection": round(float(cosine_up[:, i].max()), 4),
                                 "peakUpFrame": int(np.argmax(cosine_up[:, i])) + 1,
                                 "framesAboveHorizontal": int(np.count_nonzero(cosine_up[:, i] > 0)),
                                 "framesAboveUpDot0_20": int(np.count_nonzero(cosine_up[:, i] > .20))}
                for i, j in enumerate(rig.joints)
            }
    head = actor.index["head"]
    head_steps = np.abs(np.sum(world[1:, head] * world[:-1, head], axis=-1))
    result["fastestHeadTurnFrame"] = int(np.argmin(head_steps)) + 2
    return result, traces


def audit_probes(actor, kind):
    points, references = [], []
    for index, primitive in enumerate(actor.primitives):
        match, _ = actor.motion_region(primitive, kind)
        points.extend(primitive["points"][match])
        references.extend((index, vertex) for vertex in np.flatnonzero(match))
    samples = BAKE["spaced_probes"](np.array(points), np.array(references), 168)
    return samples.weights


def select_frames(traces, rapid, hair_peaks):
    frames = set(LANDMARKS)
    for levels in traces:
        for series in levels.values():
            ordering = np.argsort(-series.max(axis=1))
            chosen = []
            for index in ordering:
                frame = int(index) + 1
                if all(abs(frame - other) > 1.2 * FPS for other in chosen):
                    chosen.append(frame)
                if len(chosen) == 3:
                    break
            for frame in chosen:
                frames.update(range(max(1, frame - 3), min(FRAMES, frame + 3) + 1))
    frames.update(range(max(1, rapid - 3), min(FRAMES, rapid + 3) + 1))
    for peak in hair_peaks:
        frames.update(range(max(1, peak - 3), min(FRAMES, peak + 3) + 1))
    return sorted(frames)


def mesh_regions(actor, obj):
    obj.data.calc_loop_triangles()
    verts = obj.data.vertices
    points = np.empty(len(verts) * 3, dtype=np.float32)
    verts.foreach_get("co", points)
    # Imported GLB coordinates are transformed to Blender's +Z up.
    local = points.reshape(-1, 3)[:, [0, 2, 1]] * [1, 1, -1]
    triangles = np.array([tuple(face.vertices) for face in obj.data.loop_triangles], dtype=np.int32)
    names = [group.name.removeprefix(actor.name + "_") for group in obj.vertex_groups]
    face = "_face" in obj.name
    masks = {}
    for category, prefixes in {
        "skirt": ("skirt_",),
        "hair": ("hair_",),
        "legs": ("thigh_", "shin_", "hips"),
        "torso": ("arm_", "collar_", "chest", "spine", "waist", "neck", "hips"),
        "head": ("head",),
    }.items():
        indices = {i for i, name in enumerate(names) if name.startswith(prefixes)}
        weights = np.array([sum(item.weight for item in vertex.groups if item.group in indices)
                            for vertex in verts])
        mask = weights >= (.25 if category in ("skirt", "hair") else .62)
        if category == "skirt":
            hips = actor.rest_positions[actor.index["hips"]]
            mask &= local[:, 1] <= hips[1] + (-.151 if actor.name == "miku" else .025)
        if category == "hair":
            roots = [j for j in actor.groups["hair"] if actor.parents[j] not in actor.groups["hair"]]
            distance = np.linalg.norm(local[:, None] - actor.rest_positions[roots], axis=-1).min(axis=1)
            mask &= (distance >= .062)
        if category in ("legs", "torso"):
            secondary = {i for i, name in enumerate(names) if name.startswith(("hair_", "skirt_"))}
            mask &= np.array([all(item.weight < .16 for item in vertex.groups if item.group in secondary)
                              for vertex in verts])
        if (face and category != "head") or (not face and category == "head"):
            mask[:] = False
        keep = mask[triangles].all(axis=1)
        if actor.name == "miku" and category == "hair":
            material = actor.doc["materials"][3]["name"]
            allowed = {index for index, slot in enumerate(obj.material_slots)
                       if slot.material and slot.material.name.split(".")[0] == material}
            keep &= [obj.data.polygons[loop.polygon_index].material_index in allowed
                     for loop in obj.data.loop_triangles]
        masks[category] = triangles[keep]
    return masks


def mesh_overlap(garment, body):
    garment_points, garment_faces = garment
    body_points, body_faces = body
    if len(garment_faces) == 0 or len(body_faces) == 0:
        return (0, 0, 0.)
    garment_bvh = BVHTree.FromPolygons(garment_points, garment_faces, all_triangles=True)
    body_bvh = BVHTree.FromPolygons(body_points, body_faces, all_triangles=True)
    overlap = garment_bvh.overlap(body_bvh)
    unique = sorted({i for i, _ in overlap})
    touched = garment_points[garment_faces[unique]]
    areas = .5 * np.linalg.norm(np.cross(touched[:, 1] - touched[:, 0], touched[:, 2] - touched[:, 0]), axis=1)
    return len(overlap), len(unique), float(areas.sum() * 10000)


def reimported_mesh_check(directory, actor, frames, reference=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    meshes, _ = RENDER["import_asset"](directory / f"{actor.name}.glb", 0, 0, 0)
    meshes.sort(key=lambda mesh: mesh.name)
    topology = []
    for mesh in meshes:
        data = np.empty(len(mesh.data.vertices) * 3, dtype=np.float32)
        mesh.data.vertices.foreach_get("co", data)
        mesh.data.calc_loop_triangles()
        triangles = np.array([tuple(f.vertices) for f in mesh.data.loop_triangles], dtype=np.int32)
        topology.append((data, triangles))
    offsets = np.cumsum([0, *(len(obj.data.vertices) for obj in meshes)])
    if reference is None:
        regions = [mesh_regions(actor, mesh) for mesh in meshes]
        faces = {role: np.concatenate([region[role] + offset for region, offset in zip(regions, offsets)])
                 for role in regions[0]}
    else:
        expected, faces = reference
        matches = all(points.shape == original_points.shape
                      and np.allclose(points, original_points, atol=1e-6, rtol=0)
                      and np.array_equal(triangles, original_triangles)
                      for (points, triangles), (original_points, original_triangles)
                      in zip(topology, expected, strict=True))
        if not matches:
            raise RuntimeError(f"{actor.name}: reimported topology changed")
    comparisons = (("skirt", "legs"), ("hair", "torso"), ("hair", "head"))
    if min(map(len, faces.values())) == 0:
        raise RuntimeError(f"Empty mesh verification region: {actor.name} {[(k, len(v)) for k, v in faces.items()]}")
    reduce = {}
    for frame in frames:
        scene.frame_set(frame)
        depsgraph = bpy.context.evaluated_depsgraph_get()
        points = np.empty((offsets[-1], 3), dtype=np.float32)
        for mesh, start, end in zip(meshes, offsets[:-1], offsets[1:], strict=True):
            evaluated = mesh.evaluated_get(depsgraph)
            evaluated.data.vertices.foreach_get("co", points[start:end].ravel())
            world = np.asarray(evaluated.matrix_world)
            points[start:end] = points[start:end] @ world[:3, :3].T + world[:3, 3]
        for a, b in comparisons:
            pairs, touched, area = mesh_overlap((points, faces[a]), (points, faces[b]))
            reduce.setdefault(f"{a}/{b}", []).append({"frame": frame, "trianglePairs": pairs,
                                                      "movingTriangles": touched,
                                                      "movingAreaCm2": round(area, 3)})
    return ({
        "regionTriangles": {key: len(value) for key, value in faces.items()},
        "contacts": {
            label: {"framesWithIntersection": sum(row["trianglePairs"] > 0 for row in details),
                    "sumIntersectingAreaCm2": round(sum(row["movingAreaCm2"] for row in details), 3),
                    "worst": max(details, key=lambda row: row["movingAreaCm2"]),
                    "byFrame": details}
            for label, details in reduce.items()
        }
    }, (topology, faces))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("final", type=Path)
    parser.add_argument("report", type=Path)
    parser.add_argument("--actor", choices=BAKE["CAST"], action="append")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    report = {
        "frames": FRAMES, "fps": FPS,
        "proxyDepthThresholdMm": DEPTH_LIMIT * 1000,
        "proxyMethod": "Identical spaced GLB skin samples against character-local moving capsules and ellipsoids.",
        "meshMethod": "Blender-reimported posed triangles, classified by joint weights outside attachment zones. "
                      "Area is the sum of full moving triangles touched, not intersection volume.",
        "models": {},
    }
    for name in args.actor or BAKE["CAST"]:
        before, after = (BAKE["Actor"](folder / f"{name}.glb") for folder in (args.baseline, args.final))
        expected = BAKE["Actor"](args.baseline / f"{name}.glb")
        BAKE["anchor_hair_roots"](expected)
        weights_match = all(
            np.allclose(a["weights"], b["weights"], atol=1e-6, rtol=0)
            and np.all((a["joints"] == b["joints"]) | (np.maximum(a["weights"], b["weights"]) <= 1e-6))
            for a, b in zip(expected.primitives, after.primitives, strict=True)
        )
        if not weights_match or fixed_signature(expected) != fixed_signature(after):
            raise RuntimeError(f"{name}: geometry, materials, skin or primary animation changed")
        print(f"{name}: checking same-character contacts", flush=True)
        probes = {kind: audit_probes(before, kind) for kind in before.groups}
        baseline, old_trace = timeline(before, probes)
        final, new_trace = timeline(after, probes)
        hair_peaks = [max(row["hair"]["tipDirections"].values(),
                          key=lambda result: result["maxUpDirection"])["peakUpFrame"]
                      for row in (baseline, final)]
        frames = select_frames((old_trace, new_trace), baseline["fastestHeadTurnFrame"], hair_peaks)
        before_mesh, regions = reimported_mesh_check(args.baseline, before, frames)
        after_mesh, _ = reimported_mesh_check(args.final, before, frames, regions)
        anchored = sum(np.count_nonzero(np.any(a["weights"] != b["weights"], axis=1))
                       for a, b in zip(before.primitives, after.primitives, strict=True))
        row = {"timeline": {"before": baseline, "after": final}, "meshFrames": frames,
               "mesh": {"before": before_mesh, "after": after_mesh},
               "primaryAndGeometryIdentical": True, "hairVerticesReweighted": anchored}
        report["models"][name] = row
        print(json.dumps({"actor": name, **row["timeline"]}, ensure_ascii=False), flush=True)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
