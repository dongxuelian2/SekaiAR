"""Match the full SEKAI soundtrack to the existing Samsa choreography clock."""

import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess

import numpy as np


RATE = 6000
EXPORT_RATE = 48000
LANDMARKS = (2, 8, 20, 38, 57, 76, 95, 114, 133, 152, 171, 190, 203, 208)
DURATION = 6445 / 30
BYTE_BUDGET = 6_801_505


def run(ffmpeg, *command, capture=False):
    return subprocess.run([ffmpeg, "-v", "error", "-xerror", *command],
                          check=True, capture_output=capture).stdout


def decode(ffmpeg, path, rate, band=None):
    filters = ["-af", band] if band else []
    raw = run(ffmpeg, "-i", str(path), "-map", "0:a:0", "-ac", "1", *filters,
              "-ar", str(rate), "-f", "f32le", "-", capture=True)
    return np.frombuffer(raw, dtype="<f4").astype(np.float64)


def match(reference, candidate, search_seconds):
    result = []
    for seconds in LANDMARKS:
        position = seconds * RATE
        window = reference[position:position + 3 * RATE]
        radius = round(search_seconds * RATE)
        start = max(0, position - radius)
        region = candidate[start:position + len(window) + radius]
        nfft = 1 << (len(window) + len(region) - 2).bit_length()
        cross = np.fft.irfft(np.fft.rfft(region, nfft) * np.fft.rfft(window[::-1], nfft), nfft)
        energy = np.r_[0, np.cumsum(region * region)]
        divisor = np.sqrt(np.dot(window, window) * np.maximum(1e-20, energy[len(window):] - energy[:-len(window)]))
        correlations = cross[len(window) - 1:len(region)] / divisor
        best = int(np.argmax(correlations))
        result.append({"referenceSeconds": seconds, "offsetSamplesAt6000Hz": start + best - position,
                       "correlation": round(float(correlations[best]), 6)})
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("instrumental", type=Path)
    parser.add_argument("vocal", type=Path)
    parser.add_argument("mp3", type=Path)
    parser.add_argument("report", type=Path)
    parser.add_argument("--ffmpeg", default="ffmpeg")
    args = parser.parse_args()
    band = "highpass=f=850,lowpass=f=2500"
    reference = decode(args.ffmpeg, args.instrumental, RATE, band)
    source = decode(args.ffmpeg, args.vocal, RATE, band)
    landmarks = match(reference, source, 7)
    offsets = [r["offsetSamplesAt6000Hz"] for r in landmarks]
    offset = int(np.median(offsets))
    if max(abs(lag - offset) for lag in offsets) > round(.01 * RATE) or min(
            row["correlation"] for row in landmarks) < .075:
        raise ValueError(f"The full vocal take does not match a constant offset: {landmarks}")

    samples = offset * (EXPORT_RATE // RATE)
    unfiltered = decode(args.ffmpeg, args.vocal, EXPORT_RATE)
    if samples >= 0:
        # Permit trimming only the silent video lead-in. Reject an audible introduction.
        if np.max(np.abs(unfiltered[:max(1, samples - 2400)])) > .007:
            raise ValueError("Vocal lead-in contains audible material. Check the track manually.")
        edit = f"atrim=start_sample={samples},asetpts=PTS-STARTPTS"
    else:
        edit = f"adelay={-samples}S:all=1"
    duration = (len(unfiltered) - samples) / EXPORT_RATE
    if not 210 < duration <= DURATION:
        raise ValueError(f"The aligned source runs {duration:.3f}s on a {DURATION:.3f}s timeline")

    temporary = args.mp3.with_suffix(".checking.mp3")
    run(args.ffmpeg, "-y", "-i", str(args.vocal), "-map", "0:a:0", "-map_metadata", "-1",
        "-af", f"aresample={EXPORT_RATE},{edit}", "-c:a", "libmp3lame", "-b:a", "224k",
        "-metadata", "title=ザムザ", "-metadata", "artist=25時、ナイトコードで。 × KAITO", str(temporary))
    checks = match(reference, decode(args.ffmpeg, temporary, RATE, band), .05)
    if temporary.stat().st_size > BYTE_BUDGET or any(
            abs(row["offsetSamplesAt6000Hz"]) > 6 or row["correlation"] < .075 for row in checks):
        raise ValueError(f"Encoded upload audio failed clock or byte budget verification: {checks}")

    temporary.replace(args.mp3)
    report = {
        "sourceSha256": sha256(args.vocal.read_bytes()).hexdigest(),
        "outputSha256": sha256(args.mp3.read_bytes()).hexdigest(),
        "inputDecodedSeconds": len(unfiltered) / EXPORT_RATE,
        "sourceOffsetSeconds": offset / RATE,
        "alignedDecodedSeconds": duration,
        "motionSeconds": DURATION,
        "bytes": args.mp3.stat().st_size,
        "bandHz": [850, 2500],
        "sampleRateHz": RATE,
        "before": landmarks,
        "after": checks,
    }
    args.report.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({key: value for key, value in report.items() if key not in ("before", "after")}, indent=2))


if __name__ == "__main__":
    main()
