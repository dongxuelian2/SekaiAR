"""Assemble the full Samsa render and verify its video and soundtrack clocks."""

import argparse
from array import array
from fractions import Fraction
import json
import math
from pathlib import Path
import re
import subprocess


def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("segments", type=Path, help="Directory of rendered segments, or one silent MP4.")
    parser.add_argument("audio", type=Path)
    parser.add_argument("movie", type=Path)
    parser.add_argument("--ffmpeg", default="ffmpeg")
    parser.add_argument("--ffprobe", default="ffprobe")
    parser.add_argument("--frames", type=int, default=6445)
    parser.add_argument("--resolution", type=int, nargs=2, default=(2560, 1440), metavar=("WIDTH", "HEIGHT"),
                        help="Expected width and height when assembling segmented renders.")
    return parser.parse_args()


def run(*command, **kwargs):
    return subprocess.run(command, check=True, **kwargs)


def probe(ffprobe, movie, *arguments):
    return json.loads(run(ffprobe, "-v", "error", *arguments, "-of", "json", str(movie),
                          capture_output=True).stdout)


def assemble(args, duration):
    if args.segments.is_file():
        video_input = ["-i", str(args.segments)]
    else:
        video_input = segment_input(args)
    temporary = args.movie.with_suffix(".checking.mp4")
    run(args.ffmpeg, "-v", "error", "-y", *video_input,
        "-i", str(args.audio), "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy",
        "-af", "apad", "-t", f"{float(duration):.9f}", "-c:a", "aac", "-b:a", "320k",
        "-movflags", "+faststart", str(temporary))
    return temporary


def segment_input(args):
    listing = args.segments / "concat.txt"
    paths = []
    expected = 1
    for path in sorted(args.segments.glob("*.mp4")):
        match = re.fullmatch(r"(\d{5})-(\d{5})\.mp4", path.name)
        if not match:
            continue
        start, end = map(int, match.groups())
        assert start == expected and end >= start, (path.name, expected)
        stream, = probe(args.ffprobe, path, "-select_streams", "v:0", "-show_streams")["streams"]
        assert int(stream["nb_frames"]) == end - start + 1, path.name
        assert (stream["width"], stream["height"], stream["r_frame_rate"]) == (*args.resolution, "30/1")
        paths.append(f"file '{path.name}'")
        expected = end + 1
    assert expected == args.frames + 1, (expected, args.frames)
    listing.write_text("\n".join(paths) + "\n", encoding="ascii")
    return ["-f", "concat", "-safe", "1", "-i", str(listing)]


def waveform(ffmpeg, path):
    raw = run(ffmpeg, "-v", "error", "-i", str(path),
              "-map", "0:a:0", "-ac", "1", "-ar", "6000", "-f", "s16le", "-",
              capture_output=True).stdout
    return array("h", raw)


def similarity(left, right):
    cross = sum(a * b for a, b in zip(left, right))
    energy = sum(v * v for v in left) * sum(v * v for v in right)
    return cross / math.sqrt(energy) if energy else 0


def audio_check(args, movie, duration):
    source_wave = waveform(args.ffmpeg, args.audio)
    movie_wave = waveform(args.ffmpeg, movie)
    common_samples = min(len(source_wave), len(movie_wave))
    full_correlation = similarity(source_wave[:common_samples], movie_wave[:common_samples])
    assert full_correlation > .97, full_correlation
    checks = []
    for at in (4, 53, 103, 153, 202, 210):
        start = at * 6000
        if start + 3180 >= min(len(source_wave), len(movie_wave)):
            break
        reference = source_wave[start:start + 2700]
        output = movie_wave[start - 240:start + 2940]
        reference_energy = sum(v * v for v in reference)

        def correlation(offset):
            sample = output[offset:offset + len(reference)]
            cross = sum(a * b for a, b in zip(reference, sample))
            return cross / math.sqrt(reference_energy * sum(v * v for v in sample))

        offset = max(range(480), key=correlation)
        lag, score = (offset - 240) / 6, correlation(offset)
        assert abs(lag) < 1 and score > .97, (at, lag, score)
        checks.append({"seconds": at, "lag_ms": lag, "correlation": score})
    source, = probe(args.ffprobe, args.audio, "-select_streams", "a:0", "-show_streams")["streams"]
    source_duration = float(source["duration"])
    tail_start = math.ceil((source_duration + .05) * 10) / 10
    tail_check = None
    if duration - tail_start >= .1:
        tail = movie_wave[round(tail_start * 6000):round((duration - .02) * 6000)]
        assert len(tail) >= (duration - tail_start - .03) * 6000 and max(abs(v) for v in tail) <= 3
        tail_check = tail_start
    return checks, full_correlation, source_duration, tail_check


def verify(args, movie, duration):
    streams = probe(args.ffprobe, movie, "-show_streams")["streams"]
    video, audio = streams
    assert video["codec_name"] == "h264" and audio["codec_name"] == "aac"
    assert abs(float(video["duration"]) - float(duration)) < 1e-6
    assert abs(float(audio["duration"]) - float(duration)) < .002
    assert float(video["start_time"]) == float(audio["start_time"]) == 0
    packets = probe(args.ffprobe, movie, "-select_streams", "v:0", "-show_packets",
                    "-show_entries", "packet=pts")["packets"]
    time_base = Fraction(video["time_base"])
    times = sorted(int(packet["pts"]) for packet in packets)
    assert len(times) == args.frames
    assert all(pts * time_base == Fraction(i, 30) for i, pts in enumerate(times))
    audio_checks, full_correlation, source_duration, tail_start = audio_check(args, movie, float(duration))
    decode = run(args.ffmpeg, "-hide_banner", "-loglevel", "info", "-xerror", "-nostats",
                 "-i", str(movie), "-vf", "blackdetect=d=0.10:pix_th=0.10:pic_th=0.98",
                 "-f", "null", "-", capture_output=True).stderr.decode(errors="replace")
    assert "black_start:" not in decode, decode
    return {
        "resolution": [video["width"], video["height"]],
        "duration_seconds": float(duration),
        "consecutive_video_frames": len(times),
        "video_and_audio_start_seconds": 0,
        "audio_sample_rate_hz": int(audio["sample_rate"]),
        "source_waveform_alignment": audio_checks,
        "full_source_waveform_correlation": full_correlation,
        "full_decode": "passed",
        "black_intervals_0_10s_or_longer": 0,
        "source_audio_stream_seconds": source_duration,
        "sampled_silence_from_seconds": tail_start,
    }


def main():
    args = arguments()
    duration = Fraction(args.frames, 30)
    movie = assemble(args, duration)
    report = verify(args, movie, duration)
    movie.replace(args.movie)
    args.movie.with_name("recording-verification.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
