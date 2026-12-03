"""Render the approved five-performer Blender scene in recoverable video segments."""

import argparse
from pathlib import Path
import sys

import bpy


def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("segments", type=Path)
    parser.add_argument("--samples", type=int, default=12)
    parser.add_argument("--chunk-size", type=int, default=300)
    parser.add_argument("--first", type=int, default=1)
    parser.add_argument("--last", type=int)
    return parser.parse_args(sys.argv[sys.argv.index("--") + 1:])


def main():
    args = arguments()
    scene = bpy.context.scene
    args.segments.mkdir(parents=True, exist_ok=True)
    first, last = args.first, args.last or scene.frame_end
    if not scene.frame_start <= first <= last <= scene.frame_end:
        raise ValueError("Requested range falls outside the performance")
    if args.samples < 1 or args.chunk_size < 1:
        raise ValueError("Sample and segment counts must be positive")
    scene.eevee.taa_render_samples = args.samples
    scene.render.image_settings.file_format = "FFMPEG"
    scene.render.ffmpeg.format = "MPEG4"
    scene.render.ffmpeg.codec = "H264"
    scene.render.ffmpeg.constant_rate_factor = "HIGH"
    scene.render.ffmpeg.audio_codec = "NONE"
    scene.render.use_file_extension = True
    scene.render.use_sequencer = False
    for start in range(first, last + 1, args.chunk_size):
        end = min(start + args.chunk_size - 1, last)
        target = (args.segments / f"{start:05d}-{end:05d}.mp4").resolve()
        if target.exists():
            print(f"SKIP {start} {end}", flush=True)
            continue
        temporary = str(target.with_name(f"rendering-{start:05d}-"))
        scene.frame_start, scene.frame_end = start, end
        scene.render.filepath = temporary
        print(f"START {start} {end}", flush=True)
        bpy.ops.render.render(animation=True)
        result = target.with_name(f"rendering-{start:05d}-{start:04d}-{end:04d}.mp4")
        result.replace(target)
        print(f"DONE {start} {end} {target.stat().st_size}", flush=True)


if __name__ == "__main__":
    main()
