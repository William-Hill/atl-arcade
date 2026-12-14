"""Retarget three trimmed UE MetaHuman Animator solves to Marcus's face controls."""

import argparse
import hashlib
import json
import math
from datetime import date
from pathlib import Path


# Pairs are averaged before normalization. Positive eye aim points down in game.
CHANNELS = {
    "focus": {"lookDown": ("eyeLookDown", "eyeLookUp"), "browDown": ("browDown",)},
    "wince": {"squint": ("eyeSquintInner",), "press": ("mouthLipsPress",)},
    "grin": {"cornerPull": ("mouthCornerPull",), "cheekRaise": ("eyeCheekRaise",)},
}


def bilateral(frame, name):
    values = [frame["CTRL_expressions_" + name + side] for side in "LR"]
    if not all(type(value) in (int, float) and math.isfinite(value) for value in values):
        raise ValueError(f"Invalid sample in {name}")
    return sum(values) / 2


def extract(frames, primary, opposite=None):
    samples = [bilateral(frame, primary) for frame in frames]
    if opposite:
        samples = [value - bilateral(frame, opposite) for value, frame in zip(samples, frames)]
    low, high = min(samples), max(samples)
    if high - low < 1e-6:
        raise ValueError(f"No movement in {primary}")
    return [round((value - low) / (high - low), 4) for value in samples]


def retarget(manifest):
    takes = json.loads(manifest.read_text(encoding="utf-8"))
    curves = {}
    sources = {}
    seen = set()
    for name, channels in CHANNELS.items():
        take = takes[name]
        metadata = {}
        for field in ("source", "credit", "consent", "date"):
            value = take.get(field)
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"Missing {field} for {name}")
            metadata[field] = value.strip()
        metadata["date"] = date.fromisoformat(metadata["date"]).isoformat()
        if take.get("approved") is not True:
            raise ValueError(f"Missing approval for {name}")
        raw = (manifest.parent / take["file"]).read_bytes()
        frames = json.loads(raw)
        # Reformatting the same export must not count as a second performance.
        canonical = json.dumps(frames, sort_keys=True, allow_nan=False).encode()
        fingerprint = hashlib.sha256(canonical).digest()
        if fingerprint in seen:
            raise ValueError(f"Repeated solve for {name}")
        seen.add(fingerprint)
        start, end = take["frames"]
        if type(start) is not int or type(end) is not int or not 0 <= start < end < len(frames):
            raise ValueError(f"Invalid inclusive frame range for {name}")
        window = frames[start:end + 1]
        curves[name] = {key: extract(window, *pair) for key, pair in channels.items()}
        sources[name] = {**metadata, "frames": [start, end], "solveSha256": hashlib.sha256(raw).hexdigest(), "approved": True}
    return curves, sources


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("output", type=Path, help="New directory for review before publishing")
    args = parser.parse_args()
    curves, sources = retarget(args.manifest)
    provenance = {
        "asset": "curves.json",
        "tool": "UE MetaHuman Animator and scripts/assets/marcus_reactions.py",
        "prompt": "Retarget focus, wince and grin for Marcus",
        "credits": ", ".join(dict.fromkeys(take["credit"] for take in sources.values())),
        "date": date.today().isoformat(),
        "takes": sources,
    }
    args.output.mkdir(parents=True)
    for name, data in [("curves", curves), ("provenance", provenance)]:
        (args.output / f"{name}.json").write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
