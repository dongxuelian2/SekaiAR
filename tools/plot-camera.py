"""Plot the evidence emitted by check-camera.mjs and the Chromium gesture test."""
import csv
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

import matplotlib.pyplot as plt


root = Path(sys.argv[1] if len(sys.argv) > 1 else 'artifacts/camera-direction')
with (root / 'camera-curves.csv').open(newline='') as file:
    groups = defaultdict(list)
    for row in csv.DictReader(file):
        if row['mode'] == 'baked' and row['aspect'] == '390x844' and row['zoom'] == '2.15000':
            groups[row['actor'].removesuffix('.glb')].append(row)

metrics = [
    ('x', 'Camera X (m)', '#5936a3'),
    ('speed', 'Speed (m/s)', '#253b91'),
    ('acceleration', 'Acceleration (m/s²)', '#ab4657'),
    ('angularSpeed', 'Angular speed (°/s)', '#356a63'),
    ('actorScreenX', 'Actor X (screen NDC)', '#694087'),
]
figure, axes = plt.subplots(len(groups), len(metrics), figsize=(18, 9.5), sharex=True, layout='constrained')
for (actor, rows), row_axes in zip(groups.items(), axes):
    times = [float(row['s']) for row in rows]
    row_axes[0].set_ylabel(actor.title())
    for axis, (key, title, color) in zip(row_axes, metrics):
        values = [float(row[key]) for row in rows]
        axis.plot(times, values, color=color, linewidth=0.85)
        axis.grid(alpha=0.18)
        if row_axes[0] is axes[0][0]:
            axis.set_title(title, fontsize=10)
        if key == 'actorScreenX':
            axis.set_ylim(-0.52, 0.52)
        elif key == 'angularSpeed':
            axis.set_ylim(-0.1, max(0.2, max(values) * 1.1))
        if row_axes[0] is axes[-1][0]:
            axis.set_xlabel('Performance time (s)')
figure.suptitle('Samsa · five complete focus shots at maximum zoom (portrait)')
figure.savefig(root / 'focus-curves.png', dpi=145)
plt.close(figure)

browser = root / 'browser-frames.json'
if browser.exists():
    frames = json.loads(browser.read_text(encoding='utf-8'))
    zero = frames[0]['now']
    times = [(frame['now'] - zero) / 1000 for frame in frames]
    speed = [0.0]
    acceleration = [0.0]
    angular = [0.0]
    previous_speed = [0.0, 0.0, 0.0]
    previous_midpoint = 0.0
    for previous, current in zip(frames, frames[1:]):
        dt = max((current['now'] - previous['now']) / 1000, 0.001)
        opening = previous['openingProgress'] < 1
        if opening:
            velocity = [(x - y) / dt for x, y in zip(current['position'], previous['position'])]
            angular_rate = math.hypot(current['yaw'] - previous['yaw'], current['pitch'] - previous['pitch']) / dt
        else:
            velocity = current['velocity']
            angular_rate = math.hypot(current['yawRate'], current['pitchRate'])
        midpoint = (current['now'] - zero) / 1000 - (dt / 2 if opening else 0)
        speed.append(math.hypot(*velocity))
        acceleration.append(math.dist(velocity, previous_speed) / max(0.001, midpoint - previous_midpoint))
        angular.append(math.degrees(angular_rate))
        previous_speed = velocity
        previous_midpoint = midpoint
    figure, axes = plt.subplots(4, 1, figsize=(13, 9), sharex=True, layout='constrained')
    for position, axis in enumerate('XYZ'):
        axes[0].plot(times, [frame['position'][position] for frame in frames], label=axis, linewidth=1)
    axes[0].legend(loc='upper right', ncol=3)
    for axis, label, values in zip(axes, ['Position (m)', 'Speed (m/s)', 'Acceleration (m/s²)', 'Angular speed (°/s)'],
                                   [None, speed, acceleration, angular]):
        if values is not None:
            axis.plot(times, values, linewidth=1, color='#5936a3')
        axis.set_ylabel(label)
        axis.grid(alpha=0.18)
    axes[-1].set_xlabel('Browser time from first recognition (s)')
    figure.suptitle('Camera through opening, manual input, focus switches and marker reacquisition')
    figure.savefig(root / 'browser-curves.png', dpi=145)
