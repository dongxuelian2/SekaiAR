"""Offline skirt and hair constraints for the existing Samsa skin.

Coordinates are glTF world metres (+Y up, equivalent to Blender +Z).
"""

from dataclasses import dataclass

import numpy as np


FPS = 30
FRAMES = 6445
SUBSTEPS = 4
DT = 1 / (FPS * SUBSTEPS)
DOWN = np.array([0., -1., 0.])


def length(v):
    return np.sqrt(np.sum(v * v, axis=-1, keepdims=True))


def unit(v):
    return v / np.maximum(length(v), 1e-12)


def cross(a, b):
    return np.stack((a[..., 1] * b[..., 2] - a[..., 2] * b[..., 1],
                     a[..., 2] * b[..., 0] - a[..., 0] * b[..., 2],
                     a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]), axis=-1)


def rotate(q, v):
    tangent = 2 * cross(q[..., :3], v)
    return v + q[..., 3:] * tangent + cross(q[..., :3], tangent)


def multiply(a, b):
    av, bv = a[..., :3], b[..., :3]
    aw, bw = a[..., 3:], b[..., 3:]
    return np.concatenate((aw * bv + bw * av + cross(av, bv),
                           aw * bw - np.sum(av * bv, axis=-1, keepdims=True)), axis=-1)


def inverse(q):
    return q * np.array([-1., -1., -1., 1.])


def swing(start, end):
    a, b = unit(start), unit(end)
    real = 1 + np.sum(a * b, axis=-1, keepdims=True)
    tangent = cross(a, b)
    # Keep the 180-degree case defined even during a sudden reversal.
    axis = np.eye(3)[np.argmin(np.abs(a), axis=-1)]
    return unit(np.concatenate((np.where(real < 1e-8, cross(a, axis), tangent), real), axis=-1))


def slerp(a, b, blend):
    dot = np.sum(a * b, axis=-1, keepdims=True)
    b = np.where(dot < 0, -b, b)
    angle = np.arccos(np.clip(np.abs(dot), 0, 1))
    scale = np.sin(angle)
    curved = (a * np.sin((1 - blend) * angle) + b * np.sin(blend * angle)) / np.maximum(scale, 1e-10)
    return unit(np.where(scale > 1e-6, curved, a + (b - a) * blend))


@dataclass
class Probes:
    points: np.ndarray
    weights: np.ndarray


def spaced_probes(points, weights, count):
    """Deterministic farthest-point samples, independent of UV seam density."""
    if len(points) < count:
        return Probes(points, weights)
    chosen = [int(np.argmax(np.sum((points - points.mean(axis=0)) ** 2, axis=1)))]
    distances = np.full(len(points), np.inf)
    for _ in range(count - 1):
        distances = np.minimum(distances, np.sum((points - points[chosen[-1]]) ** 2, axis=1))
        chosen.append(int(np.argmax(distances)))
    return Probes(points[chosen], weights[chosen])


class BodyColliders:
    """Capsules follow body bones; ellipsoids follow torso/head frames."""

    def __init__(self, actor, kind):
        index = actor.index
        rest = actor.rest_positions
        capsules, ellipsoids = [], []

        def capsule(a, b, start, end, r0, r1):
            first, second = index[a], index[b]
            vector = rest[second] - rest[first]
            capsules.append((first, second, vector * start, vector * (end - 1), r0, r1))

        def ellipsoid(role, center, radii):
            ellipsoids.append((index[role], center, radii))

        if kind == "skirt":
            for side in ("l", "r"):
                large = actor.name == "miku"
                capsule("thigh_" + side, "shin_" + side, .08, .96,
                        .079 if large else .067, .050 if large else .046)
                capsule("shin_" + side, "foot_" + side, .0, .65, .050, .039)
            if actor.name == "miku":
                ellipsoid("hips", (0, -.151, -.008), (.124, .074, .083))
            else:
                ellipsoid("hips", (0, -.042, -.001), (.104, .060, .074))
        else:
            for side in ("l", "r"):
                # The shoulder and upper sleeve move with the arm.
                capsule("arm_" + side, "forearm_" + side, 0, .76, .052, .035)
            head_axes = (.089, .101, .091) if actor.name == "miku" else (.074, .095, .078)
            ellipsoid("head", (0, .080, .013), head_axes)
            ellipsoid("neck", (0, -.022, .008), (.052, .077, .050))
            ellipsoid("chest", (0, .054, .012), (.108, .112, .080))
            ellipsoid("spine", (0, -.043, .008), (.105, .144, .076))
            ellipsoid("hips", (0, -.021, .004), (.115, .090, .088))
        self.first = np.array([row[0] for row in capsules])
        self.second = np.array([row[1] for row in capsules])
        # Offsets are in bind-world axes; pose deltas rotate them with the driver.
        self.offset_a = np.array([row[2] for row in capsules])
        self.offset_b = np.array([row[3] for row in capsules])
        self.radii = np.array([row[4:] for row in capsules])
        self.carrier = np.array([row[0] for row in ellipsoids])
        self.offsets = np.array([row[1] for row in ellipsoids])
        self.axes = np.array([row[2] for row in ellipsoids])

    def pose(self, positions, deltas):
        starts = positions[self.first] + rotate(deltas[self.first], self.offset_a)
        ends = positions[self.second] + rotate(deltas[self.second], self.offset_b)
        rotation = deltas[self.carrier]
        centers = positions[self.carrier] + rotate(rotation, self.offsets)
        return starts, ends, centers, rotation

    def contacts(self, points, pose, outward=None, back_hair=None):
        starts, ends, centers, rotation = pose
        axis = ends - starts
        delta = points[:, None] - starts
        tangent = np.clip(np.sum(delta * axis, axis=-1) /
                          np.maximum(np.sum(axis * axis, axis=-1), 1e-12), 0, 1)
        normal = delta - tangent[..., None] * axis
        distance = length(normal)[..., 0]
        radius = self.radii[:, 0] + tangent * (self.radii[:, 1] - self.radii[:, 0])
        penetration = radius - distance
        normal = unit(normal)
        if outward is not None:
            # Keep an emerging knee on the inside of the same cloth panel.
            # The radial projection is limited to the cross-section of the capsule.
            radial = outward[:, None]
            radial_axis = np.sum(axis * radial, axis=-1)
            cross_axis = axis - radial_axis[..., None] * radial
            radial_delta = np.sum(delta * radial, axis=-1)
            cross_delta = delta - radial_delta[..., None] * radial
            section = np.clip(np.sum(cross_delta * cross_axis, axis=-1) /
                              np.maximum(np.sum(cross_axis ** 2, axis=-1), 1e-12), 0, 1)
            across = cross_delta - section[..., None] * cross_axis
            offset = radial_delta - section * radial_axis
            section_radius = self.radii[:, 0] + section * (self.radii[:, 1] - self.radii[:, 0])
            squared = section_radius ** 2 - np.sum(across ** 2, axis=-1)
            directional = np.sqrt(np.maximum(0, squared)) - offset
            select = (squared > .00008) & (offset > -.055) & (directional > penetration)
            if back_hair is not None:
                select &= back_hair[:, None]
            penetration = np.where(select, directional, penetration)
            normal = np.where(select[..., None], radial, normal)
        local = rotate(inverse(rotation), points[:, None] - centers)
        scaled = local / self.axes
        ellipsoid_distance = length(scaled)[..., 0]
        ellipsoid_depth = (1 - ellipsoid_distance) * np.min(self.axes, axis=-1)
        ellipsoid_normal = rotate(rotation, unit(scaled / self.axes))
        if back_hair is not None:
            direction = rotate(inverse(rotation), outward[:, None]) / self.axes
            limit = np.sum(direction ** 2, axis=-1)
            offset = np.sum(direction * scaled, axis=-1)
            determinant = offset ** 2 + limit * (1 - ellipsoid_distance ** 2)
            exit_distance = (np.sqrt(np.maximum(determinant, 0)) - offset) / limit
            torso = np.arange(len(self.axes)) >= 2
            select = (back_hair[:, None] & torso & (determinant > 0)
                      & (offset / limit > -.077) & (exit_distance > ellipsoid_depth))
            ellipsoid_depth = np.where(select, exit_distance, ellipsoid_depth)
            ellipsoid_normal = np.where(select[..., None], outward[:, None], ellipsoid_normal)
        return (np.concatenate((penetration, ellipsoid_depth), axis=1),
                np.concatenate((normal, ellipsoid_normal), axis=1))


class SecondaryRig:
    def __init__(self, actor, kind, probes):
        self.kind = kind
        self.joints = actor.groups[kind]
        self.parent = actor.parents[self.joints]
        self.host = actor.index["hips" if kind == "skirt" else "head"]
        self.chest = actor.index["chest"]
        self.bind_positions = actor.rest_positions[self.joints]
        joint_map = {j: i for i, j in enumerate(self.joints)}
        self.chain_parent = [joint_map.get(p) for p in self.parent]
        self.links = [(i, other) for i, other in enumerate(self.chain_parent) if other is not None]
        self.probes = probes
        self.weights = probes.weights
        self.levers = probes.points[:, None] - self.bind_positions
        self.host_offset = probes.points - actor.rest_positions[self.host]
        self.fixed_weight = 1 - self.weights.sum(axis=1)
        if kind == "skirt":
            self.outward = unit(self.host_offset * [1., 0., 1.])
            self.back_hair = None
            sides = {"front": 0, "left": 1, "back": 2, "right": 3}
            order = np.array([sides[actor.roles[i].removeprefix("skirt_")] for i in self.joints])
            adjacent = np.argsort(order)
            self.neighbors = adjacent[(order[:, None] + [1, 3]) % 4]
            panel = unit((self.bind_positions - actor.rest_positions[self.host]) * [1., 0., 1.])
            self.hinge_axes = cross(DOWN, panel)
            self.flare_limit = .70 if actor.name == "miku" else .94
            self.seam_limit = .37 if actor.name == "miku" else .49
        else:
            # For hair that starts behind the shoulders, keep contact on their
            # outside instead of allowing the nearest projection through the chest.
            self.outward = unit(self.host_offset * [.72, 0., 1.])
            self.back_hair = self.host_offset[:, 2] < -.067
        directions = []
        for i, lever in enumerate(self.levers.transpose(1, 0, 2)):
            if i in self.chain_parent:
                vector = self.bind_positions[self.chain_parent.index(i)] - self.bind_positions[i]
            else:
                strongest = self.weights[:, i].max()
                if strongest <= 1e-6:
                    directions.append(.10 * DOWN)
                    continue
                available = self.weights[:, i] > .27
                if not np.any(available):
                    available = self.weights[:, i] >= .65 * strongest
                distance = length(lever)[:, 0]
                tips = available & (distance >= np.quantile(distance[available], .69))
                vector = np.average(lever[tips], axis=0, weights=self.weights[tips, i])
            directions.append(vector)
        self.bind_direction = np.array(directions)
        self.radius = length(self.bind_direction)
        self.long = self.radius[:, 0] > .235
        self.contacts = BodyColliders(actor, kind)
        # Allow mesh contact near the fixed roots. A coarse rig cannot move those seams.
        if kind == "skirt":
            self.margin = .004
        else:
            self.margin = .003
        self.previous = None

    def reconstruct(self, heads, inherited, directions, targets):
        cosine = np.cos(np.deg2rad(np.where(self.long, 72, 20))) if self.kind == "hair" else .19
        target = unit(targets - heads)
        rest = unit(directions)
        parallel = np.sum(target * rest, axis=-1, keepdims=True)
        tangent = unit(target - parallel * rest)
        cosine = np.broadcast_to(np.atleast_1d(cosine), (len(heads),))[:, None]
        target = np.where(parallel < cosine, cosine * rest + np.sqrt(1 - cosine ** 2) * tangent, target)
        if self.kind == "hair":
            # Long tresses can lift, but can't lock upright through a head turn.
            too_high = self.long[:, None] & (target[:, 1:2] > .16)
            capped = unit(target * [1., 0., 1.]) * np.sqrt(1 - .16 ** 2) + [0., .16, 0.]
            target = np.where(too_high, capped, target)
        return multiply(swing(rest, target), inherited), heads + target * self.radius

    def fit(self, heads, inherited, directions, targets):
        if self.kind == "skirt":
            natural = unit(directions)
            target = unit(targets - heads)
            axes = self.axes
            sine = np.sum(cross(natural, target) * axes, axis=-1)
            cosine = np.sum(natural * target, axis=-1) - (
                np.sum(natural * axes, axis=-1) * np.sum(target * axes, axis=-1))
            angles = np.clip(np.arctan2(sine, cosine), -.13, self.flare_limit)
            # Neighboring sectors share fabric along their edges. Limit
            # the hinge-angle gap without blocking the adjacent lifted hem.
            for _ in range(2):
                angles = np.maximum(angles, angles[self.neighbors].max(axis=1) - self.seam_limit)
            half = angles[:, None] / 2
            adjustment = np.concatenate((axes * np.sin(half), np.cos(half)), axis=-1)
            return multiply(adjustment, inherited), heads + rotate(adjustment, directions)
        world, tips = self.reconstruct(heads, inherited, directions, targets)
        for child, parent in self.links:
            heads[child] = tips[parent]
            inherited[child] = world[parent]
            directions[child] = rotate(world[parent], self.bind_direction[child])
        if self.links:
            world, tips = self.reconstruct(heads, inherited, directions, targets)
        return world, tips

    def step(self, positions, deltas, iterations=2, settled=False):
        heads = positions[self.joints].copy()
        inherited = deltas[self.parent].copy()
        natural = rotate(inherited, self.bind_direction)
        if self.previous is None:
            self.previous = heads + natural
            self.velocity = np.zeros_like(self.previous)
        restoring = 110 if self.kind == "skirt" else np.where(self.long[:, None], 30, 95)
        drag = 10 if self.kind == "skirt" else 8.5
        self.velocity *= np.exp(-drag * DT)
        gravity = (7.6 if self.kind == "skirt" else 9.81) * DOWN
        # Softer angular springs for long hair preserve lag as the head moves.
        acceleration = restoring * (heads + natural - self.previous) + gravity
        predicted = self.previous + self.velocity * DT + acceleration * DT ** 2
        follow = deltas[self.host]
        if self.kind == "skirt":
            self.axes = rotate(follow, self.hinge_axes)
        world, tips = self.fit(heads, inherited, natural, predicted)
        fixed = positions[self.host] + rotate(follow, self.host_offset)
        outward = rotate(follow if self.kind == "skirt" else deltas[self.chest], self.outward)
        body = self.contacts.pose(positions, deltas)
        for _ in range(iterations):
            # Project actual skin samples, including weights from neighboring panels.
            contributions = rotate(world, self.levers)
            points = np.sum(self.weights[..., None] * (heads + contributions), axis=1)
            points += self.fixed_weight[:, None] * fixed
            depths, normals = self.contacts.contacts(points, body, outward, self.back_hair)
            most = depths.argmax(axis=1)
            depth = depths[np.arange(len(points)), most] + self.margin
            active = depth > 0
            if not np.any(active):
                break
            normal = normals[np.arange(len(points)), most][active]
            arms = cross(contributions[active], normal[:, None]) * self.weights[active, :, None]
            if self.kind == "skirt":
                arms = self.axes * np.sum(arms * self.axes, axis=-1, keepdims=True)
            for child, parent in self.links:
                arms[:, parent] += (cross(points[active] - heads[parent], normal)
                                    * self.weights[active, child, None])
            magnitude = np.sum(arms ** 2, axis=(1, 2)) + .0025
            correction = np.sum(arms * (depth[active] / magnitude)[:, None, None], axis=0)
            density = np.sum(self.weights[active] > .12, axis=0)[:, None]
            correction /= np.maximum(1, .42 * density)
            correction *= np.minimum(1, .21 / np.maximum(length(correction), 1e-12))
            projected = tips + cross(correction, tips - heads)
            for child, parent in self.links:
                projected[child] += projected[parent] - tips[parent]
            world, tips = self.fit(heads, inherited, natural, projected)
        displacement = tips - self.previous
        self.previous = tips
        if settled:
            self.velocity.fill(0)
        else:
            # Position constraints dissipate contact error without storing a bounce.
            self.velocity = displacement / DT
            self.velocity *= np.minimum(1, 3.2 / np.maximum(length(self.velocity), 1e-12))
        return world
