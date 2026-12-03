"""Join locked-camera secondary-motion renders and export an audit contact sheet."""

import argparse
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from PIL import Image, ImageDraw, ImageFont


def run(*command, **kwargs):
    return subprocess.run(command, check=True, **kwargs)


def frames(ffprobe, clip):
    result = run(ffprobe, "-v", "error", "-select_streams", "v:0", "-show_entries",
                 "stream=nb_frames,r_frame_rate,width,height", "-of", "json", str(clip),
                 capture_output=True)
    stream, = json.loads(result.stdout)["streams"]
    assert stream["r_frame_rate"] == "30/1"
    return int(stream["nb_frames"]), stream["width"], stream["height"]


def label_panel(path, caption):
    labels = Image.new("RGBA", (896, 552))
    draw = ImageDraw.Draw(labels)
    draw.rectangle((0, 0, 896, 43), fill="#141823")
    draw.rectangle((0, 524, 896, 552), fill="#141823")
    title = ImageFont.load_default(size=21)
    draw.text((18, 10), "BEFORE", fill="white", font=title)
    draw.text((466, 10), "AFTER", fill="white", font=title)
    draw.text((18, 529), caption, fill="#d9deeb", font=ImageFont.load_default(size=14))
    labels.save(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("renders", type=Path)
    parser.add_argument("shots", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--ffmpeg", default="ffmpeg")
    parser.add_argument("--ffprobe", default="ffprobe")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    shots = json.loads(args.shots.read_text(encoding="utf-8-sig"))
    settings = ["-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart"]
    recording_args = [args.ffmpeg, "-hide_banner", "-loglevel", "error", "-y"]
    panels, records = [], []
    for shot in shots:
        name, frame = shot["name"], shot["frame"]
        left, = args.renders.glob(f"{name}-before-*.mp4")
        right, = args.renders.glob(f"{name}-after-*.mp4")
        expected = (min(6445, frame + 32) - max(1, frame - 27) + 1, 448, 480)
        assert frames(args.ffprobe, left) == frames(args.ffprobe, right) == expected, name
        caption = f"{shot['model'].upper()}  /  {shot['focus']}  /  {shot['view']}  /  frame {frame}"
        clip = args.output / f"{name}.mp4"
        with TemporaryDirectory(dir=args.output) as temporary:
            labels = Path(temporary) / "labels.png"
            label_panel(labels, caption)
            filters = "[0:v][1:v]hstack,pad=896:552:0:44:0x141823[panels];[panels][2:v]overlay"
            run(*recording_args, "-i", str(left), "-i", str(right), "-i", str(labels),
                "-filter_complex", filters, "-an", *settings, str(clip))
        png = args.output / f"{name}.png"
        at = frame - max(1, frame - 27)
        run(*recording_args, "-i", str(clip), "-vf", f"select=eq(n\\,{at})", "-frames:v", "1", str(png))
        panels.append(png)
        records.append(dict(shot, seconds=(frame - 1) / 30, comparativeClip=clip.name, still=png.name,
                            firstFrame=max(1, frame - 27), lastFrame=min(6445, frame + 32),
                            frames=expected[0]))

    listing = args.output / "concat.txt"
    listing.write_text("".join(f"file '{row['comparativeClip']}'\n" for row in records), encoding="ascii")
    combined = args.output / "secondary-motion-before-after.mp4"
    run(*recording_args, "-f", "concat", "-safe", "1", "-i", str(listing), "-c", "copy",
        "-movflags", "+faststart", str(combined))
    assert frames(args.ffprobe, combined) == (sum(row["frames"] for row in records), 896, 552)
    listing.unlink()
    sheet = Image.new("RGB", (1356, 421 * ((len(panels) + 1) // 2)), "#141823")
    for i, panel in enumerate(panels):
        with Image.open(panel) as source:
            sheet.paste(source.resize((672, 414), Image.Resampling.LANCZOS),
                        (3 + i % 2 * 678, 3 + i // 2 * 421))
    sheet.save(args.output / "secondary-motion-contact-sheet.jpg", quality=94)
    (args.output / "shots.json").write_text(json.dumps(records, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
