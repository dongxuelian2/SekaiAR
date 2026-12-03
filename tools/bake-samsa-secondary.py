"""Rebake secondary rotation tracks in finished GLBs, retaining the original skin and dance."""

import argparse
from copy import deepcopy
import json
from pathlib import Path
import runpy
import shutil

import numpy as np

from samsa_secondary_motion import (BodyColliders, FPS, FRAMES, SUBSTEPS, SecondaryRig,
                                    inverse, multiply, rotate, slerp, spaced_probes, unit)


GLB = runpy.run_path(str(Path(__file__).with_name("refine-samsa-glb.py")))
CAST = GLB["CAST"]
TIME = np.arange(FRAMES) / FPS
KEY_ERROR_DEGREES = .34
FINISHED_BUDGETS = dict(zip(CAST, (5419084, 5485112, 5475936, 5272948, 9901584), strict=True))


class Actor:
    def __init__(self, path):
        self.name = path.stem
        self.glb = GLB["read_glb"](path)
        self.doc, _ = self.glb
        skin, = self.doc["skins"]
        self.joints = skin["joints"]
        self.nodes = [self.doc["nodes"][i] for i in self.joints]
        self.roles = [entry["name"].removeprefix(self.name + "_") for entry in self.nodes]
        self.index = {name: i for i, name in enumerate(self.roles)}
        self.groups = {kind: [i for i, name in enumerate(self.roles) if name.startswith(kind + "_")]
                       for kind in ("skirt", "hair")}
        parents = {child: i for i, entry in enumerate(self.nodes) for child in entry.get("children", [])}
        self.parents = np.array([parents.get(node, -1) for node in self.joints])
        if np.any(self.parents >= np.arange(len(self.joints))):
            raise ValueError(f"{path}: joints must be parent-first")
        rotations = np.array([n.get("rotation", [0, 0, 0, 1]) for n in self.nodes])
        translations = np.array([n.get("translation", [0, 0, 0]) for n in self.nodes])
        if any("matrix" in n or not np.allclose(n.get("scale", [1, 1, 1]), 1, atol=1e-6)
               for n in self.nodes):
            raise ValueError(f"{path}: expected rigid joints")
        self.rest_rotations, self.rest_positions = self.forward(unit(rotations), translations)
        self.bind = self.access(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
        if not np.allclose(self.rest_positions, np.linalg.inv(self.bind)[:, :3, 3], atol=3e-5):
            raise ValueError(f"{path}: rest and inverse bind disagree")
        self.rotations = np.broadcast_to(rotations, (FRAMES, *rotations.shape)).copy()
        self.translations = np.broadcast_to(translations, (FRAMES, *translations.shape)).copy()
        animation, = self.doc["animations"]
        self.samplers = {}
        for channel in animation["channels"]:
            node = channel["target"]["node"]
            path_kind = channel["target"]["path"]
            if node not in self.joints:
                continue
            sampler_index = channel["sampler"]
            sampler = animation["samplers"][sampler_index]
            if sampler.get("interpolation", "LINEAR") != "LINEAR":
                raise ValueError("Expected linear glTF motion")
            joint = self.joints.index(node)
            t = self.access(sampler["input"])
            values = self.access(sampler["output"])
            hi = np.clip(np.searchsorted(t, TIME, side="right"), 1, len(t) - 1)
            lo = hi - 1
            fraction = np.clip((TIME - t[lo]) / (t[hi] - t[lo]), 0, 1)[:, None]
            if path_kind == "rotation":
                self.rotations[:, joint] = slerp(unit(values[lo]), unit(values[hi]), fraction)
                self.samplers[joint] = sampler_index
            elif path_kind == "translation":
                self.translations[:, joint] = values[lo] + fraction * (values[hi] - values[lo])
            else:
                raise ValueError(f"Unexpected joint track: {path_kind}")
        self.primitives = []
        for mesh in self.doc["meshes"]:
            for primitive in mesh["primitives"]:
                attributes = primitive["attributes"]
                self.primitives.append({
                    "face": mesh["name"].endswith("_face"),
                    "material": primitive["material"],
                    "points": self.access(attributes["POSITION"]),
                    "joints": self.access(attributes["JOINTS_0"]),
                    "weights": self.access(attributes["WEIGHTS_0"]),
                    "triangles": self.access(primitive["indices"]).reshape(-1, 3),
                })

    def access(self, index):
        return GLB["accessor"](self.glb, index)

    def forward(self, rotation, translation):
        world, origin = rotation.copy(), translation.copy()
        for joint, parent in enumerate(self.parents):
            if parent >= 0:
                world[..., joint, :] = multiply(world[..., parent, :], rotation[..., joint, :])
                origin[..., joint, :] = (origin[..., parent, :]
                                         + rotate(world[..., parent, :], translation[..., joint, :]))
        return world, origin

    def body_poses(self):
        # Sample the original curves at substeps, before forward kinematics.
        ticks = np.arange((FRAMES - 1) * SUBSTEPS + 1)
        lo = ticks // SUBSTEPS
        hi = np.minimum(lo + 1, FRAMES - 1)
        mix = (ticks % SUBSTEPS)[:, None, None] / SUBSTEPS
        rotation = slerp(self.rotations[lo], self.rotations[hi], mix)
        position = self.translations[lo] + mix * (self.translations[hi] - self.translations[lo])
        world, origins = self.forward(rotation, position)
        return world, origins, multiply(world, inverse(self.rest_rotations))

    def influence(self, primitive, joints):
        matches = primitive["joints"][..., None] == np.asarray(joints)
        return np.sum(matches * primitive["weights"][..., None], axis=1)

    def motion_region(self, primitive, kind):
        groups = self.groups[kind]
        weights = self.influence(primitive, groups)
        score = weights.sum(axis=1)
        points = primitive["points"]
        if kind == "skirt":
            hips = self.rest_positions[self.index["hips"]]
            attachment = points[:, 1] > hips[1] + (-.151 if self.name == "miku" else .025)
        else:
            rest = self.rest_positions[groups]
            first = [self.parents[joint] not in groups for joint in groups]
            near = np.linalg.norm(points[:, None] - rest[first], axis=-1).min(axis=1)
            attachment = near < .062
            # On Miku the separate bangs primitive is bound to the proximal
            # ponytail joints as well. It is outside the contact region.
            if self.name == "miku" and primitive["material"] != 3:
                attachment = np.ones(len(points), dtype=bool)
        return (score >= .25) & ~attachment, weights

    def probes(self, kind, count):
        positions, influences = [], []
        for primitive in self.primitives:
            use, weights = self.motion_region(primitive, kind)
            positions.extend(primitive["points"][use])
            influences.extend(weights[use])
        return spaced_probes(np.array(positions), np.array(influences), count)


def anchor_hair_roots(actor):
    """Blend the scalp back to head skinning while keeping the loose ends mobile."""
    if actor.name == "mafuyu":
        return
    head = actor.index["head"]
    hair = actor.groups["hair"]
    for primitive in actor.primitives:
        points, joints, weights = (primitive[key] for key in ("points", "joints", "weights"))
        moved = np.isin(joints, hair) & (weights > 0)
        if actor.name == "miku":
            if primitive["material"] == 3:
                roots = [joint for joint in hair if actor.parents[joint] not in hair]
                distance = np.linalg.norm(points[:, None] - actor.rest_positions[roots], axis=-1).min(axis=1)
                blend = np.clip((.178 - distance) / .106, 0, 1)
                pin = blend ** 2 * (3 - 2 * blend)
            else:
                pin = np.ones(len(points))
        elif actor.name == "kanade":
            above = points[:, 1] - actor.rest_positions[head, 1]
            blend = np.clip((above + .235) / .165, 0, 1)
            pin = blend ** 2 * (3 - 2 * blend)
        else:
            above = points[:, 1] - actor.rest_positions[head, 1]
            blend = np.clip((above + .117) / .112, 0, 1)
            pin = .94 * blend ** 2 * (3 - 2 * blend)
        for vertex in np.flatnonzero(np.any(moved, axis=1) & (pin > 1e-5)):
            row_j, row_w = joints[vertex], weights[vertex]
            original = row_w.copy()
            transferred = float(row_w[moved[vertex]].sum() * pin[vertex])
            row_w[moved[vertex]] *= 1 - pin[vertex]
            head_slot = np.flatnonzero(row_j == head)
            available = np.flatnonzero(row_w < 1e-8)
            if len(head_slot):
                slot = head_slot[0]
            elif len(available):
                slot = available[0]
            else:
                row_w[:] = original
                continue
            row_j[slot] = head
            row_w[slot] += transferred
            row_w /= row_w.sum()
            row_j[row_w == 0] = 0


def continuous(quaternions):
    flips = np.sum(quaternions[:-1] * quaternions[1:], axis=-1) < 0
    signs = np.cumprod(np.r_[1, np.where(flips, -1, 1)])
    return quaternions * signs[:, None]


def solve(actor, kinds=("skirt", "hair")):
    world, positions, deltas = actor.body_poses()
    output = {}
    for kind, samples in (("skirt", 84), ("hair", 80)):
        if kind not in kinds:
            continue
        rig = SecondaryRig(actor, kind, actor.probes(kind, samples))
        print(f"{actor.name}: solving {kind} through {FRAMES} frames", flush=True)
        for _ in range(90):
            rig.step(positions[0], deltas[0], settled=True)
        track = np.empty((FRAMES, len(rig.joints), 4))
        for tick, (body_positions, body_deltas) in enumerate(zip(positions, deltas, strict=True)):
            result = rig.step(body_positions, body_deltas)
            if tick % SUBSTEPS == 0:
                solved = multiply(result, actor.rest_rotations[rig.joints])
                parents = world[tick, rig.parent].copy()
                for child, parent in rig.links:
                    parents[child] = solved[parent]
                track[tick // SUBSTEPS] = unit(multiply(inverse(parents), solved))
        output.update({joint: continuous(track[:, i]) for i, joint in enumerate(rig.joints)})
    return output


def error_degrees(actual, predicted):
    # Chord length retains precision for close rotations.
    same_sign = np.copysign(1., np.sum(actual * predicted, axis=-1, keepdims=True))
    return np.rad2deg(4 * np.arcsin(np.clip(np.linalg.norm(actual - predicted * same_sign, axis=-1) / 2, 0, 1)))


def reduce_track(quaternions, tolerance):
    keep = [0, FRAMES - 1]
    pending = [(0, FRAMES - 1)]
    while pending:
        first, last = pending.pop()
        if last - first < 2:
            continue
        factor = ((TIME[first + 1:last] - TIME[first]) / (TIME[last] - TIME[first]))[:, None]
        error = error_degrees(quaternions[first + 1:last],
                              slerp(quaternions[first], quaternions[last], factor))
        largest = int(np.argmax(error))
        if error[largest] > tolerance:
            cut = first + 1 + largest
            keep.append(cut)
            pending.extend(((first, cut), (cut, last)))
    return np.array(sorted(keep))


def write_tracks(actor, tracks):
    doc = deepcopy(actor.doc)
    animation, = doc["animations"]
    old_data = actor.glb[1]
    old_accessors = doc["accessors"]
    old_views = doc["bufferViews"]
    data, accessors, views = bytearray(), [], []
    view_ids, accessor_ids = {}, {}

    def add_view(raw, info):
        data.extend(b"\x00" * (-len(data) % 4))
        views.append(dict(info, byteOffset=len(data), byteLength=len(raw)))
        data.extend(raw)
        return len(views) - 1

    def copy_view(old):
        if old not in view_ids:
            info = old_views[old]
            start = info.get("byteOffset", 0)
            view_ids[old] = add_view(old_data[start:start + info["byteLength"]], info)
        return view_ids[old]

    def copy_accessor(old):
        if old not in accessor_ids:
            info = deepcopy(old_accessors[old])
            if "bufferView" in info:
                info["bufferView"] = copy_view(info["bufferView"])
            if "sparse" in info:
                for field in ("indices", "values"):
                    sparse = info["sparse"][field]
                    sparse["bufferView"] = copy_view(sparse["bufferView"])
            accessors.append(info)
            accessor_ids[old] = len(accessors) - 1
        return accessor_ids[old]

    def track_accessor(values, kind):
        view = add_view(values.astype("<f4").tobytes(), {"buffer": 0})
        info = {"bufferView": view, "componentType": 5126, "count": len(values), "type": kind}
        if kind == "SCALAR":
            info.update(min=[float(values[0])], max=[float(values[-1])])
        accessors.append(info)
        return len(accessors) - 1

    by_sampler = {}
    for joint in tracks:
        if joint in actor.samplers:
            index = actor.samplers[joint]
        else:
            # The source exporter can omit a joint whose raw rotation is constant.
            index = len(animation["samplers"])
            animation["samplers"].append({})
            animation["channels"].append({"sampler": index, "target": {
                "node": actor.joints[joint], "path": "rotation"}})
        by_sampler[index] = joint
    stats = {}
    time_accessors = {}
    for i, sampler in enumerate(animation["samplers"]):
        if i not in by_sampler:
            sampler["input"] = copy_accessor(sampler["input"])
            sampler["output"] = copy_accessor(sampler["output"])
            continue
        joint = by_sampler[i]
        original_keys = old_accessors[sampler["input"]]["count"] if "input" in sampler else 0
        dense = tracks[joint]
        tolerance = KEY_ERROR_DEGREES
        if actor.name == "miku":
            # Spend more keys on the long ends than on the much shorter cloth sectors.
            tolerance = 1.40 if actor.roles[joint].startswith("skirt_") else .70
        keep = reduce_track(dense, tolerance * .995)
        key_times = TIME[keep].astype("<f4")
        key_rotations = unit(dense[keep].astype("<f4").astype(float))
        hi = np.clip(np.searchsorted(key_times, TIME, side="right"), 1, len(keep) - 1)
        lo = hi - 1
        mix = np.clip((TIME - key_times[lo]) / (key_times[hi] - key_times[lo]), 0, 1)[:, None]
        error = error_degrees(dense, slerp(key_rotations[lo], key_rotations[hi], mix))
        maximum = float(error.max())
        if maximum > tolerance:
            raise RuntimeError(f"{actor.roles[joint]} key error {maximum} exceeds {tolerance}")
        time_key = keep.tobytes()
        if time_key not in time_accessors:
            time_accessors[time_key] = track_accessor(key_times, "SCALAR")
        sampler["input"] = time_accessors[time_key]
        sampler["output"] = track_accessor(key_rotations, "VEC4")
        stats[actor.roles[joint]] = {"beforeKeys": original_keys, "afterKeys": len(keep),
                                     "maxKeyErrorDegrees": round(maximum, 6)}

    for skin in doc["skins"]:
        skin["inverseBindMatrices"] = copy_accessor(skin["inverseBindMatrices"])
    for mesh in doc["meshes"]:
        for primitive in mesh["primitives"]:
            primitive["indices"] = copy_accessor(primitive["indices"])
            for attrs in [primitive["attributes"], *primitive.get("targets", [])]:
                attrs.update({name: copy_accessor(i) for name, i in attrs.items()})
    for image in doc["images"]:
        image["bufferView"] = copy_view(image["bufferView"])
    data.extend(b"\x00" * (-len(data) % 4))
    doc["accessors"], doc["bufferViews"] = accessors, views
    doc["buffers"][0]["byteLength"] = len(data)
    return GLB["encode_glb"](doc, data), stats


def bake_actor(path, size_limit, preserve_key_budget=True):
    actor = Actor(path)
    anchor_hair_roots(actor)
    result, channels = write_tracks(actor, solve(actor))
    old_keys = sum(entry["beforeKeys"] for entry in channels.values())
    new_keys = sum(entry["afterKeys"] for entry in channels.values())
    if len(result) > size_limit or (preserve_key_budget and new_keys > old_keys):
        raise RuntimeError(f"{actor.name}: secondary animation exceeds its byte or key budget")
    return result, channels


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path, help="Directory containing the finished actor GLBs")
    parser.add_argument("output", type=Path)
    parser.add_argument("report", type=Path)
    parser.add_argument("--actor", choices=CAST, action="append")
    args = parser.parse_args()
    if args.output.resolve() == args.baseline.resolve():
        parser.error("Bake into a separate directory")
    args.output.mkdir(parents=True, exist_ok=True)
    stats = {}
    for name in args.actor or CAST:
        original = args.baseline / f"{name}.glb"
        before = original.stat().st_size
        result, channels = bake_actor(original, before)
        (args.output / original.name).write_bytes(result)
        stats[name] = {"beforeBytes": before, "afterBytes": len(result), "channels": channels}
        print(f"{name}: {before:,} → {len(result):,} bytes", flush=True)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(stats, indent=2) + "\n", encoding="utf-8")
    if not args.actor:
        for name in ("stage.glb", "placement.json"):
            shutil.copy2(args.baseline / name, args.output / name)


if __name__ == "__main__":
    main()
