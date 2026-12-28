"""Pure skin stretch and crush math for the rig audit (#447).

This module uses only NumPy. It does not import bpy, so the unit tests run
with plain Python: python3 -m unittest scripts/blender/test_skin_strain.py

An edge ratio is the posed edge length divided by the rest edge length.
Stretch is the 99th percentile of the ratios in a region (p99).
Crush is the 1st percentile of the ratios in a region (p01).
"""
import numpy as np

# Limits from MengTo/Skills game-dev-combat-animation rule 19
# (pin 93b6c196a1c0511128a82be7d23ed25f0e7a1d6b). See docs/decisions.md.
STRETCH_P99_MAX = 2.0
CRUSH_P01_MIN = 1 / 3
# The old limit for Marcus's shorts, boot cuffs and ankles stays.
MARCUS_PART_P99_MAX = 1.25
MARCUS_PARTS = tuple(f"tripo_part_{n}_material" for n in (1, 3, 4, 6, 8))

# The current kit uses descriptive materials. Keep its measurements
# distinct from the old mesh so it never inherits old stretch exceptions.
MARCUS_KIT = ("Navy twill and knee pads", "Rib knit", "Skates - black leather",
              "Skates - cotton and stops", "Skates - charcoal binding")


def marcus_parts_for(slots):
    """Select a complete material layout, never silently omit a region."""
    available = set(slots)
    for layout in (MARCUS_PARTS, MARCUS_KIT):
        if available.issuperset(layout):
            return layout
    raise ValueError(f"Unrecognized Marcus rig. Missing kit materials: {sorted(set(MARCUS_KIT) - available)}")


# Region name -> bone name parts, for each side. The bone match ignores a
# rig prefix such as "mixamorig:". "hand" also takes all finger bones.
REGION_PARTS = {
    "shoulder": ("Shoulder",),
    "upper_arm": ("Arm",),
    "forearm": ("ForeArm",),
    "hand": ("Hand",),
    "thigh": ("UpLeg",),
    "shin": ("Leg",),
}
SIDES = ("Left", "Right")
# A vertex is in a region when its weight on the region bones is at least this.
MEMBER_WEIGHT = 0.5
# Edges shorter than this at rest are noise, as in the old check (metres).
MIN_REST_LENGTH = 0.003
# A region with fewer edges than this cannot give a stable percentile.
MIN_EDGES = 50


def base_name(bone):
    """Return the bone name without a rig prefix ("mixamorig:LeftArm" -> "LeftArm")."""
    return bone.rsplit(":", 1)[-1]


def region_bones(bone_names):
    """Map each region ("upper_arm_L") to the indices of its bones in bone_names."""
    regions = {}
    for side in SIDES:
        for region, parts in REGION_PARTS.items():
            picked = []
            for index, bone in enumerate(bone_names):
                name = base_name(bone)
                for part in parts:
                    if name == side + part or (part == "Hand" and name.startswith(side + "Hand")):
                        picked.append(index)
                        break
            regions[f"{region}_{side[0]}"] = picked
    return regions


def region_edges(edges, rest, weights, bone_indices, member_weight=MEMBER_WEIGHT,
                 min_length=MIN_REST_LENGTH):
    """Select the edges of one region by skin weight.

    edges: (E, 2) vertex indices. rest: (V, 3) rest positions.
    weights: (V, B) skin weight of each vertex on each bone.
    An edge is in the region when one of its two vertices has a region weight
    of at least member_weight. So the joint edges count in both regions.
    Returns (edges, rest_lengths) of the kept edges.
    """
    edges = np.asarray(edges, dtype=np.int64).reshape(-1, 2)
    if not bone_indices:
        return edges[:0], np.zeros(0)
    member = np.asarray(weights)[:, bone_indices].sum(axis=1) >= member_weight
    keep = member[edges[:, 0]] | member[edges[:, 1]]
    edges = edges[keep]
    lengths = edge_lengths(rest, edges)
    long_enough = lengths > min_length
    return edges[long_enough], lengths[long_enough]


def edge_lengths(points, edges):
    points = np.asarray(points, dtype=np.float64)
    return np.linalg.norm(points[edges[:, 0]] - points[edges[:, 1]], axis=1)


def strain(posed, edges, rest_lengths):
    """Return (p99, p01, max, min) of the edge ratios for one pose."""
    ratios = edge_lengths(posed, edges) / rest_lengths
    p01, p99 = np.percentile(ratios, (1, 99))
    return float(p99), float(p01), float(ratios.max()), float(ratios.min())


def frame_failures(p99, p01, stretch_max=STRETCH_P99_MAX, crush_min=CRUSH_P01_MIN):
    """Return the failure kinds of one region in one frame."""
    kinds = []
    if p99 > stretch_max:
        kinds.append("stretch")
    if p01 < crush_min:
        kinds.append("crush")
    return kinds


class ClipRecord:
    """Collect the per-frame strain of all regions in one clip.

    It never stops on a failure. The caller reads all failures at the end.
    """

    def __init__(self, regions, limits):
        # limits: region -> (stretch_max, crush_min or None)
        self.regions = regions
        self.limits = limits
        self.frames = []
        self.series = {r: {"p99": [], "p01": []} for r in regions}
        self.extremes = {r: {"max_ratio": 0.0, "min_ratio": float("inf")} for r in regions}
        self.failures = []

    def add(self, frame, region, p99, p01, max_ratio, min_ratio):
        if not self.frames or self.frames[-1] != frame:
            self.frames.append(frame)
        self.series[region]["p99"].append(round(p99, 4))
        self.series[region]["p01"].append(round(p01, 4))
        record = self.extremes[region]
        record["max_ratio"] = max(record["max_ratio"], max_ratio)
        record["min_ratio"] = min(record["min_ratio"], min_ratio)
        stretch_max, crush_min = self.limits[region]
        kinds = frame_failures(p99, p01, stretch_max,
                               -np.inf if crush_min is None else crush_min)
        for kind in kinds:
            self.failures.append({"frame": frame, "region": region, "kind": kind,
                                  "p99": round(p99, 4), "p01": round(p01, 4)})

    def summary(self):
        regions = {}
        for region in self.regions:
            p99 = self.series[region]["p99"]
            p01 = self.series[region]["p01"]
            worst_stretch = int(np.argmax(p99))
            worst_crush = int(np.argmin(p01))
            regions[region] = {
                "max_p99": p99[worst_stretch], "max_p99_frame": self.frames[worst_stretch],
                "min_p01": p01[worst_crush], "min_p01_frame": self.frames[worst_crush],
                "max_ratio": round(self.extremes[region]["max_ratio"], 4),
                "min_ratio": round(self.extremes[region]["min_ratio"], 4),
                "p99": p99, "p01": p01,
            }
        return {"frames": list(self.frames), "regions": regions,
                "failures": self.failures, "pass": not self.failures}


def worst_failure_frame(failures):
    """Pick one frame to render for a failing clip: the frame with most failing regions,
    then the largest stretch or the smallest crush."""
    if not failures:
        return None
    by_frame = {}
    for f in failures:
        by_frame.setdefault(f["frame"], []).append(f)

    def score(item):
        frame, items = item
        severity = max(max(f["p99"] / 2.0, (1 / 3) / max(f["p01"], 1e-6)) for f in items)
        return (len(items), severity)

    return max(by_frame.items(), key=score)[0]


# The ratchet tolerance for --baseline (decision 2026-11-29, #447).
RATCHET_TOLERANCE = 0.05


def ratchet(clips, baseline_clips, limits, tolerance=RATCHET_TOLERANCE):
    """Compare a run with a baseline run (the shipped exception).

    clips, baseline_clips: the "clips" maps of two deformation reports.
    limits: region -> (stretch_max, crush_min or None), the hard limits.
    A clip or region that is in the baseline may reach its baseline worst value
    plus the tolerance, but never less than the hard limit. A clip or region
    that is not in the baseline gets the hard limits.
    Returns a list of regressions; an empty list is a pass.
    """
    regressions = []
    for clip, report in clips.items():
        base = baseline_clips.get(clip, {}).get("regions", {})
        for region, stats in report["regions"].items():
            stretch_max, crush_min = limits[region]
            allowed_stretch, allowed_crush = stretch_max, crush_min
            if region in base:
                # Round as the measurements: 0.2 - 0.05 must equal 0.15.
                allowed_stretch = max(stretch_max, round(base[region]["max_p99"] + tolerance, 4))
                if crush_min is not None:
                    allowed_crush = min(crush_min, round(base[region]["min_p01"] - tolerance, 4))
            if stats["max_p99"] > allowed_stretch:
                regressions.append({"clip": clip, "region": region, "kind": "stretch",
                                    "value": stats["max_p99"], "frame": stats["max_p99_frame"],
                                    "allowed": round(allowed_stretch, 4)})
            if allowed_crush is not None and stats["min_p01"] < allowed_crush:
                regressions.append({"clip": clip, "region": region, "kind": "crush",
                                    "value": stats["min_p01"], "frame": stats["min_p01_frame"],
                                    "allowed": round(allowed_crush, 4)})
    return regressions
