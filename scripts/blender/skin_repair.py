"""Fit the current desktop player skins in a separate staging directory.

Run with Python 3, NumPy, SciPy, Node and a C++17 compiler on macOS/Linux.
The output is an experiment. Blender's original gates evaluate the exported
GLBs separately. This tool never edits the source or the project baselines.
"""

from pathlib import Path
import argparse
import ctypes
import json
import os
import subprocess
import tempfile

import numpy as np
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent


def build(directory):
    target = directory / "skin_fit.so"
    subprocess.run(
        [
            os.environ.get("CXX", "c++"),
            "-std=c++17",
            "-O3",
            "-shared",
            "-fPIC",
            str(HERE / "skin_fit.cpp"),
            "-o",
            str(target),
        ],
        check=True,
    )
    return ctypes.CDLL(str(target))


def optimise(lib, weights, fixed, poses, edges, lengths, limits, steps, step_scale=1.0):
    """Validate native array bounds before fitting. Rows have four unrolled slots."""
    n, frames, count = len(weights), len(poses), len(edges)
    if min(n, frames, count, steps) <= 0 or max(n * frames, count, steps) > 2**31 - 1:
        raise ValueError("Invalid fit dimensions")
    if edges.min() < 0 or edges.max() >= n or np.any(lengths <= 0):
        raise ValueError("Invalid mesh edge")
    if np.any(weights < 0) or not np.allclose(weights.sum(1), 1):
        raise ValueError("Invalid input weights")
    if not all(np.isfinite(x).all() for x in (poses, lengths, limits)):
        raise ValueError("Invalid frame data")

    def array(shape, dtype=np.float32):
        return np.ctypeslib.ndpointer(
            dtype=dtype, shape=shape, flags=("C_CONTIGUOUS", "ALIGNED")
        )

    lib.fit.argtypes = [ctypes.c_int] * 4 + [
        array((n, 4)),
        array((n,), np.int32),
        array((frames, n, 4, 3)),
        array((count, 2), np.int32),
        array((count,)),
        array((frames,)),
        ctypes.c_float,
    ]
    lib.fit.restype = ctypes.c_int
    if not weights.flags.writeable or lib.fit(
        n,
        count,
        frames,
        steps,
        weights,
        fixed,
        poses,
        edges,
        lengths,
        limits,
        step_scale,
    ):
        raise ValueError("Weight solve failed")


def read(d):
    info = json.loads((d / "rig.json").read_text())
    bones = info["bones"]
    n = len(bones)
    p = []
    w = []
    e = []
    m = []
    v = 0
    for i, mat in enumerate(info["materials"]):
        pos = np.fromfile(d / f"{i}-POSITION", np.float32).reshape(-1, 3)
        ids = np.fromfile(d / f"{i}-JOINTS_0", np.uint8).reshape(-1, 4)
        weights = np.fromfile(d / f"{i}-WEIGHTS_0", np.float32).reshape(-1, 4)
        full = np.zeros((len(pos), n))
        np.add.at(full, (np.arange(len(pos))[:, None], ids), weights)
        tri = np.fromfile(d / f"{i}-indices", np.uint32).reshape(-1, 3) + v
        edges = np.concatenate((tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]))
        p.append(pos)
        w.append(full)
        e.append(np.unique(np.sort(edges, 1), axis=0))
        m.extend([i] * len(pos))
        v += len(pos)
    p = np.concatenate(p)
    w = np.concatenate(w)
    m = np.array(m)
    e = np.concatenate(e)
    if not np.allclose(w.sum(1), 1, atol=0.001):
        raise ValueError("Incomplete skin weights")
    w /= w.sum(1, keepdims=True)
    return p, w, m, e, bones, info


def mat(d, clip):
    info = json.loads((d / "rig.json").read_text())
    return np.fromfile(d / info["clips"][clip], np.float32).reshape(
        -1, len(info["bones"]), 4, 4
    )


def ramp(a, b, x):
    x = np.clip((x - a) / (b - a), 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def blend(p, w, m, bones, info):
    x, y, z = p.T
    idx = bones.index
    nia = "Peach nylon bomber" in info["materials"]
    f = w.copy()
    # Shared arm solution for body, jacket, collar and piping near the shoulder.
    allowed = np.isin(m, [0, 1, 15] if nia else [0, 9, 15])
    upper = allowed & (y > (1.01 if nia else 1.10)) & (abs(x) < (0.34 if nia else 0.54))
    # collar and shoulder
    for side, sg in [("Left", 1), ("Right", -1)]:
        a = sg * x
        shoulder = idx(side + "Shoulder")
        bi = idx(side + "Arm")
        fore = idx(side + "ForeArm")
        if nia:
            sleeve = ramp(0.094, 0.254, a) * ramp(1.045, 1.12, y)
            height = ramp(1.130, 1.285, y)
            reach = ramp(0.195, 0.351, a)
            collar = ramp(0.045, 0.137, a) * (1 - ramp(0.13, 0.24, a)) * height * 0.86
            torso = ramp(1.14, 1.27, y)
            strength = (
                ramp(0.015, 0.085, a)
                * (1 - ramp(0.278, 0.324, a))
                * ramp(1.065, 1.139, y)
            )
        else:
            sleeve = ramp(0.126, 0.342, a) * ramp(1.145, 1.314, y)
            reach = ramp(0.353, 0.557, a)
            collar = (
                ramp(0.075, 0.195, a)
                * (1 - ramp(0.19, 0.325, a))
                * ramp(1.225, 1.41, y)
                * 0.9
            )
            torso = ramp(1.135, 1.365, y)
            strength = (
                ramp(0.02, 0.108, a) * (1 - ramp(0.34, 0.406, a)) * ramp(1.19, 1.29, y)
            )
        c = upper & (strength > 0)
        target = np.zeros_like(f[c])
        target[:, fore] = sleeve[c] * reach[c]
        target[:, bi] = sleeve[c] * (1 - reach[c])
        target[:, shoulder] = collar[c] * (1 - sleeve[c])
        target[:, idx("Spine2")] = (1 - sleeve[c]) * (1 - collar[c]) * torso[c]
        target[:, idx("Spine1")] = (1 - sleeve[c]) * (1 - collar[c]) * (1 - torso[c])
        f[c] = target * strength[c, None] + f[c] * (1 - strength[c, None])
    if not nia:
        c = upper & (y > 1.32) & (abs(x) < 0.16)
        h = ramp(1.33, 1.485, y[c]) * (1 - ramp(0.07, 0.155, abs(x[c])))
        f[c] *= 1 - h[:, None]
        f[c, idx("Neck")] += h
    lower = m == (0 if nia else 1)
    for side, sg in [("Left", 1), ("Right", -1)]:
        c = (
            lower
            & (sg * x >= 0)
            & (y > (0.65 if nia else 0.38))
            & (y < (0.965 if nia else 1.02))
        )
        h = y[c]
        a = sg * x[c]
        target = np.zeros_like(f[c])
        share = ramp(0.67, 0.98, h) if nia else ramp(0.72, 1.04, h)
        knee = 0 if nia else ramp(0.722, 0.510, h)
        center = ramp(0.09, 0.0, a) * ramp(0.68, 0.822, h)
        hip = share + center * (1 - share)
        target[:, idx(side + "Leg")] = knee
        target[:, idx(side + "UpLeg")] = (1 - knee) * (1 - hip)
        target[:, idx("Hips")] = (1 - knee) * hip
        strength = (
            ramp(0.65, 0.705, h) * (1 - ramp(0.88, 0.965, h))
            if nia
            else ramp(0.38, 0.45, h) * (1 - ramp(0.96, 1.02, h))
        )
        f[c] = target * strength[:, None] + f[c] * (1 - strength[:, None])
    indices = np.argpartition(-f, 4, axis=1)[:, :4]
    sparse = np.zeros_like(f)
    np.put_along_axis(sparse, indices, np.take_along_axis(f, indices, axis=1), axis=1)
    return sparse / sparse.sum(axis=1)[:, None]


def belt(p, f, m, b):
    x, y, z = p.T
    c = np.isin(m, [0, 1]) & (y > 1.005) & (y < 1.2)
    # Hips to lower spine across waistband.
    s = np.clip((y[c] - 0.95) / 0.29, 0, 1)
    strength = np.clip((1.2 - y[c]) / 0.085, 0, 1) * np.clip(
        (y[c] - 1.005) / 0.066, 0, 1
    )
    f[c] *= 1 - strength[:, None]
    f[c, b.index("Hips")] += (1 - s) * strength
    f[c, b.index("Spine")] += s * strength
    return f


def match_belt(p, f, m):
    source = np.where((m == 1) & (p[:, 1] > 1.01))[0]
    target = np.where((m == 0) & (p[:, 1] < 1.16))[0]
    distance, neighbors = cKDTree(p[source]).query(p[target], k=8)
    kernel = np.exp(-(((distance - distance[:, 0, None]) / 0.009) ** 2))
    merged = (
        np.sum(f[source[neighbors]] * kernel[:, :, None], axis=1)
        / kernel.sum(axis=1)[:, None]
    )
    blend = np.clip((0.051 - distance[:, 0]) / 0.043, 0.0, 1.0)
    f[target] = merged * blend[:, None] + f[target] * (1 - blend[:, None])


def solve(lib, d, p, f, e, mask, locked, names, samples, steps, step_scale=1.0):
    # Weld vertices shared by UV islands to prevent opening a new seam.
    ids = np.where(mask)[0]
    pos, first, inv = np.unique(
        np.round(p[ids], 5), axis=0, return_index=True, return_inverse=True
    )
    inv = inv.reshape(-1)
    index = ids[first]
    re = np.full(len(p), -1, np.int32)
    re[ids] = inv
    links = np.unique(np.sort(re[e[mask[e].all(1)]], axis=1), axis=0)
    lengths = np.linalg.norm(pos[links[:, 0]] - pos[links[:, 1]], axis=1)
    keep = lengths > 0.001
    lengths = np.ascontiguousarray(lengths[keep], np.float32)
    links = np.ascontiguousarray(links[keep], np.int32)
    w = np.take_along_axis(f[index], names[index], axis=1)
    for col in range(1, 4):
        w[(names[index, :col] == names[index, col, None]).any(1), col] = 0
    if not np.all(w.sum(1) > 0.998):
        raise ValueError("Required bone outside fitting palette")
    w = np.ascontiguousarray(w / w.sum(1, keepdims=True), np.float32)
    fixed = np.ascontiguousarray(locked[index], np.int32)
    points = np.column_stack((pos, np.ones(len(pos), np.float32)))
    mats = np.array([mat(d, clip)[frame] for clip, frame, limit in samples])
    limits = np.array([limit for clip, frame, limit in samples], np.float32)
    data = np.empty((len(mats), len(pos), 4, 3), np.float32)
    for j, matrix in enumerate(mats):
        data[j] = np.einsum("ij,ikjl->ikl", points, matrix[names[index], :, :3])
    optimise(lib, w, fixed, data, links, lengths, limits, steps, step_scale)
    out = np.zeros_like(f[index])
    np.add.at(out, (np.arange(len(index))[:, None], names[index]), w)
    f[ids] = out[inv]


def lower(lib, d, p, w, m, e, b):
    nia = d.name == "nia"
    x, y, z = p.T
    sel = m == (0 if nia else 1)
    lo = 0.63 if nia else 0.20
    hi = 0.945 if nia else 1.14
    mask = sel & (y > lo) & (y < hi)
    labels = np.array(
        [b.index(k) for k in ["Hips", "LeftUpLeg", "RightUpLeg", "Spine"]]
    )
    names = np.tile(labels, (len(p), 1))
    names[y < 0.78, 3] = np.where(
        x[y < 0.78] >= 0, b.index("LeftLeg"), b.index("RightLeg")
    )
    away = (abs(x) > 0.085) | (y < 0.74)
    names[away & (x >= 0), 2] = b.index("LeftUpLeg")
    names[away & (x < 0), 1] = b.index("RightUpLeg")
    locked = (y < lo + 0.05) | (y > hi - 0.06)
    if not nia:
        names[y < 0.38, 0] = np.where(
            x[y < 0.38] >= 0, b.index("LeftFoot"), b.index("RightFoot")
        )
        locked = (y < 0.258) | (y > 1.105)
    samples = []
    for clip in ["coast", "push"]:
        a = mat(d, clip)
        samples.extend(
            (clip, i, 1.10 if not nia else 1.62)
            for i in np.linspace(0, len(a) - 1, 10, endpoint=False).astype(int)
        )
    samples.extend(
        (clip, i, 1.72 if nia else 1.6)
        for clip, i in [
            ("air_rocket", 6),
            ("air_tuckknee", 3),
            ("air_japan", 3),
            ("grind_frontside", 2),
            ("land_hard", 5),
            ("dance_sitspin", 10),
            ("dance_smoothquad", 43),
            ("glance_left", 4),
            ("glance_right", 4),
            ("bail", 8),
            ("land_stumble", 3),
            ("dance_walkitout", 11),
        ]
    )
    if not nia:
        # These are the excursion frames of the inner seam, ankle cuff
        # and waistband from the first full-motion audit.
        samples.extend(
            (clip, i, 1.11)
            for clip, i in [
                ("air_japan", 2),
                ("air_liukang", 12),
                ("air_mute", 0),
                ("air_rocket", 3),
                ("air_tuckknee", 14),
                ("bail", 18),
                ("carve_left", 19),
                ("carve_right", 43),
                ("dance_sitspin", 14),
                ("dance_smoothquad", 49),
                ("grind_makio", 35),
                ("jump", 11),
                ("land_hard", 3),
                ("land_stumble", 4),
                ("push", 15),
            ]
        )
        # Sample the approach and recovery of the two deepest knee folds.
        samples.extend(
            (clip, i, 1.09)
            for clip, i in [
                ("air_tuckknee", 11),
                ("air_tuckknee", 13),
                ("air_tuckknee", 15),
                ("land_stumble", 5),
                ("push", 14),
                ("grind_makio", 26),
                ("air_rocket", 0),
                ("air_mute", 1),
                ("dance_smoothquad", 67),
            ]
        )
        samples.extend(("air_tuckknee", i, 1.07) for i in (0, 2, 5, 7, 9, 10, 12, 16))
        samples.extend(
            (clip, i, 1.08)
            for clip, i in [("push", 16), ("push", 13), ("land_stumble", 3)]
        )
    solve(lib, d, p, w, e, mask, locked, names, samples, 1600 if nia else 3000)
    return w


def upper(lib, d, p, f, m, e):
    nia = d.name == "nia"
    x, y, z = p.T
    a = abs(x)
    mask = (
        (y > 1.0)
        & np.isin(m, [0, 1, 15] if nia else [0, 9, 15])
        & (a < (0.36 if nia else 0.71))
    )
    locked = (a < 0.055) | (a > (0.32 if nia else 0.59)) | (y < (1.07 if nia else 1.16))
    names = np.argsort(-f, axis=1, kind="stable")[:, :4].copy()
    missing = np.take_along_axis(f, names, axis=1) < 1e-5
    names[missing] = np.broadcast_to(names[:, :1], names.shape)[missing]
    k = cKDTree(p[mask]).query_pairs(0.008, output_type="ndarray")
    pairs = np.where(mask)[0][k]
    pairs = pairs[m[pairs[:, 0]] != m[pairs[:, 1]]]
    links = np.vstack([e, pairs])
    samples = []
    for clip in [
        "air_rocket",
        "air_japan",
        "dance_smoothquad",
        "dance_walkitout",
        "dance_bankhead",
        "dance_sitspin",
        "dance_prep",
        "dance_spin",
        "dance_swagsurf",
        "push",
        "air_tuckknee",
        "air_mute",
        "jump",
        "land_hard",
        "bonk",
        "rail_miss_left",
        "wall_slide_left",
        "wall_slide_right",
        "bail",
        "coast",
    ]:
        a0 = mat(d, clip)
        samples.extend(
            (clip, i, 1.63)
            for i in np.linspace(
                2, len(a0) - 2, 9 if clip == "dance_smoothquad" else 3
            ).astype(int)
        )
    solve(lib, d, p, f, links, mask, locked, names, samples, 350)


def polish(lib, d, p, f, m, e):
    """Fine solve for deep folds after the waistband and ankle pins settle."""
    if d.name == "nia":
        return
    y = p[:, 1]
    names = np.argsort(-f, axis=1, kind="stable")[:, :4].copy()
    missing = np.take_along_axis(f, names, axis=1) < 1e-6
    names[missing] = np.broadcast_to(names[:, :1], names.shape)[missing]
    samples = [("air_tuckknee", i, 1.08) for i in [0, 4, 7, 10, 12, 13, 14, 15]]
    samples.extend(
        (clip, i, 1.14)
        for clip, i in [
            ("push", 15),
            ("push", 12),
            ("push", 33),
            ("push", 43),
            ("air_mute", 0),
            ("air_rocket", 0),
            ("bail", 18),
            ("land_stumble", 4),
            ("grind_makio", 26),
            ("land_hard", 4),
            ("jump", 11),
            ("carve_left", 19),
            ("air_japan", 2),
            ("dance_smoothquad", 67),
        ]
    )
    solve(lib, d, p, f, e, m == 1, (y < 0.26) | (y > 1.04), names, samples, 150, 0.025)


def repair(lib, d):
    p, w, m, e, b, info = read(d)
    # These measured garment envelopes and material slots apply only to
    # the two current bodies. Do not apply them to the compact players.
    required = (
        {
            0: "Warm cream rib cotton and forest joggers",
            1: "Nia — continuous body skin and band",
            15: "Peach nylon bomber",
        }
        if d.name == "nia"
        else {
            0: "Teal nylon, piping and wristbands",
            1: "Navy twill and knee pads",
            9: "Rib knit",
            15: "Teal nylon - folded edge",
        }
    )
    if any(info["materials"][i] != v for i, v in required.items()):
        raise ValueError("Unexpected material layout")
    f = blend(p, w, m, b, info)
    if d.name == "marcus":
        belt(p, f, m, b)
    lower(lib, d, p, f, m, e, b)
    upper(lib, d, p, f, m, e)
    if d.name == "marcus":
        match_belt(p, f, m)
        # Start the local pass at the actual four-float authoring precision.
        mask = m == 1
        names = np.argsort(-f[mask], axis=1, kind="stable")[:, :4]
        weights = np.take_along_axis(f[mask], names, axis=1)
        weights /= weights.sum(1, keepdims=True)
        f[mask] = 0
        np.add.at(f, (np.where(mask)[0][:, None], names), weights.astype(np.float32))
        polish(lib, d, p, f, m, e)
    stats = {}
    for side in ("Left", "Right"):
        col = b.index(side + "Shoulder")
        stats[side] = {
            "source_max": float(w[:, col].max()),
            "target_max": float(f[:, col].max()),
            "source_members": int((w[:, col] >= 0.5).sum()),
            "target_members": int((f[:, col] >= 0.5).sum()),
        }
    changed = []
    for k in np.unique(m):
        ids = m == k
        if np.abs(f[ids] - w[ids]).max() < 1e-5:
            continue
        changed.append(int(k))
        names = np.argsort(-f[ids], axis=1, kind="stable")[:, :4]
        weights = np.take_along_axis(f[ids], names, axis=1)
        weights /= weights.sum(1, keepdims=True)
        names[weights == 0] = 0
        weights.astype(np.float32).tofile(d / f"{k}-weights")
        names.astype(np.uint8).tofile(d / f"{k}-joints")

    (d / "fit.json").write_text(
        json.dumps(
            {"changed": changed, "shoulders": stats, "input_sha256": info["sha256"]},
            indent=2,
        )
        + "\n"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--out", required=True, type=Path, help="New temporary output directory"
    )
    parser.add_argument(
        "--source", type=Path, default=HERE.parents[1] / "assets" / "skaters"
    )
    args = parser.parse_args()
    destination = args.out.resolve()
    if destination.is_relative_to((HERE.parents[1] / "assets").resolve()):
        parser.error("Choose a new output directory outside the published assets")
    destination.mkdir(parents=True, exist_ok=False)
    with tempfile.TemporaryDirectory() as tmp:
        lib = build(Path(tmp))
        for name, source in [
            ("nia", "nia/hero/skater.glb"),
            ("marcus", "marcus/skater.glb"),
        ]:
            directory = destination / name
            command = [
                "node",
                str(HERE / "skin-stage.mjs"),
                str(args.source / source),
                str(directory),
            ]
            subprocess.run(command, check=True)
            repair(lib, directory)
            subprocess.run(command + ["--pack"], check=True)


if __name__ == "__main__":
    main()
