"""Check and package the finished Samsa upload bundle."""

import argparse
import hashlib
import json
from pathlib import Path
import zipfile


UPLOAD = (
    "stage.glb", "ena.glb", "mafuyu.glb", "kanade.glb", "mizuki.glb", "miku.glb",
    "samsa-sekai.mp3", "nightcord-marker.jpg", "nightcord-stage-a4.pdf", "Kivicube-setup.md",
)
CAPS = {"triangles": 121270, "joints": 197, "morphs": 50, "materials": 34, "textures": 28, "clips": 5}
ZIP_NAME = "Samsa-Kivicube-SEKAI.zip"


def sha256(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    baseline, output = args.baseline, args.output
    upload = output / "upload"
    evidence = output / "evidence"
    assert set(UPLOAD) == {file.name for file in upload.iterdir()}, "Unexpected upload files"
    verification = json.loads((evidence / "export-verification.json").read_text(encoding="utf-8"))
    complexity = {key: verification["totals"][key] for key in CAPS}
    assert all(complexity[key] <= limit for key, limit in CAPS.items())
    assert not verification["errors"]
    assert (baseline / "evidence" / "placement.json").read_bytes() == (evidence / "placement.json").read_bytes()
    unaffected, sizes, hashes = {}, {}, {}
    for name in UPLOAD:
        source, delivered = baseline / "upload" / name, upload / name
        hashes[name] = sha256(delivered)
        if name.endswith(".glb"):
            matching, = [row for row in verification["files"] if row["file"] == name]
            assert matching["validator"] == {"errors": 0, "warnings": 0}
            sizes[name] = {"before": source.stat().st_size, "after": delivered.stat().st_size}
            assert sizes[name]["after"] == matching["bytes"] <= sizes[name]["before"]
        if name == "stage.glb" or not name.endswith(".glb"):
            unaffected[name] = hashes[name] == sha256(source)
            assert unaffected[name], name
    candidate = output / ".checking.zip"
    with zipfile.ZipFile(candidate, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name in UPLOAD:
            archive.write(upload / name, arcname=name)
    with zipfile.ZipFile(candidate) as archive:
        assert set(archive.namelist()) == set(UPLOAD)
        for name in UPLOAD:
            assert hashlib.sha256(archive.read(name)).hexdigest() == hashes[name]
    candidate.replace(output / ZIP_NAME)
    hashes[ZIP_NAME] = sha256(output / ZIP_NAME)
    report = {
        "identicalPlacementAndScale": True,
        "unchangedUploadInputs": unaffected,
        "glbBytesByFile": sizes,
        "glbBytes": {label: sum(file[label] for file in sizes.values()) for label in ("before", "after")},
        "complexity": complexity,
        "zipBytes": {"before": (baseline / ZIP_NAME).stat().st_size, "after": (output / ZIP_NAME).stat().st_size},
    }
    (evidence / "package-check.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    (evidence / "upload-sha256.txt").write_text(
        "".join(f"{value}  {file}\n" for file, value in hashes.items()), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
