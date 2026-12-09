"""Joint gate measures for the skater clips. Pure numpy: no Blender import.

skater_joint_gate.py samples a clip in Blender and calls this module. The
limits come from one data file, skater_joint_limits.json.

The measure of one joint
  R[f] is the armature-space rotation of the bone at frame f, Rp[f] that of
  its parent, and R0, Rp0 the same at rest. The joint rotation is
      D[f] = Rp0 . Rp[f]^T . R[f] . R0^T
  It is the turn of the bone away from its rest direction, as seen from a
  parent at rest, in the axes of the armature: x = to the left of the
  skater, y = to the back, z = up (the skater looks along -y). The bone
  rolls of the rig do not change D, so the same limits apply to Nia, to
  Marcus, and to a new Mixamo rig.

  D is split in a swing and a twist. The swing takes the rest direction d of
  the bone to its new direction. The twist is the turn about the bone. The
  swing is a rotation vector (axis times angle) at a right angle to d. The
  data file names 2 armature axes for each joint; the gate reads the swing
  along each of them (for example "flexion" along -x for a thigh).

  A hinge (a knee, an elbow) has an "off_hinge" value in the place of the
  second swing axis: the angle between the bend axis and the hinge axis,
  when the bend is more than 25 degrees.

  A profile can name a "zero_direction": the direction of the bone at the
  anatomical zero, when the rest pose is not that zero. The upper arm is at
  the side of the body at the anatomical zero and to the side in the rest
  pose (T-pose). The swing is then read from the zero direction.

  A joint on the right side is mirrored across x = 0 first, so one profile
  with the signs of the left side applies to both sides.

The checks of one clip
  joint limit   a degree of freedom of a joint is out of its range;
  ankle flip    the foot turns more than the limit between 2 frames,
                relative to the shin;
  wheel flip    the skate (the foot or the toe bone, armature space) turns
                more than the limit between 2 frames;
  ground        the lowest skate vertex is more than the limit below z = 0;
  data          a foot, shin, or toe bone is not in the rig, a skate has no
                vertices, or a value is not a number.
A clip is FAIL when one check or more fails. The worst frame is the frame
with the largest ratio of a value to its limit.
"""
import json
import math
import os

import numpy as np

LIMITS_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "skater_joint_limits.json")
PREFIX = "mixamorig:"
AXES = {"x": (1.0, 0.0, 0.0), "y": (0.0, 1.0, 0.0), "z": (0.0, 0.0, 1.0)}
MIRROR = np.diag([-1.0, 1.0, 1.0])
SWING_KINDS = ("swing_a", "swing_b")
# A hinge that bends less than this has no clear bend axis (the Crossroads rule).
HINGE_MIN_BEND_DEG = 25.0


# ------------------------------------------------------------------ limits

def load_limits(path=LIMITS_FILE):
    with open(path) as f:
        data = json.load(f)
    problems = validate_limits(data)
    if problems:
        raise ValueError("skater_joint_limits.json: " + "; ".join(problems))
    return data


def validate_limits(data):
    """A list of problems. Empty when the data file is complete."""
    out = []
    profiles = data.get("profiles", {})
    for name, prof in profiles.items():
        if not (prof.get("source") or prof.get("reason")):
            out.append(f"profile {name} has no source and no reason")
        dof = prof.get("dof", {})
        kinds = sorted(str(d.get("kind")) for d in dof.values())
        if kinds not in (["swing_a", "swing_b", "twist"], ["off_hinge", "swing_a", "twist"]):
            out.append(f"profile {name} must have a twist, swing_a, and swing_b or off_hinge")
        for key, d in dof.items():
            if not all(isinstance(d.get(k), (int, float)) for k in ("min", "max")):
                out.append(f"profile {name} {key} needs a min and a max")
            elif not d["min"] <= 0 <= d["max"]:
                out.append(f"profile {name} {key}: the range must include the rest pose (0)")
            if not (d.get("source") or d.get("reason")):
                out.append(f"profile {name} {key} has no source and no reason")
            if d.get("kind") in SWING_KINDS and d.get("axis") != "auto" and _axis(d.get("axis", "")) is None:
                out.append(f"profile {name} {key}: axis must be x, y, z, -x, -y, -z, or auto")
    for joint, prof in data.get("joints", {}).items():
        if prof not in profiles:
            out.append(f"joint {joint} uses the unknown profile {prof}")
    for key in ("ankle_flip_max_deg_per_frame", "wheel_flip_max_deg_per_frame", "skate_below_ground_max_m"):
        item = data.get("checks", {}).get(key, {})
        if not isinstance(item.get("value"), (int, float)) or not (item.get("source") or item.get("reason")):
            out.append(f"checks.{key} needs a value and a source or a reason")
    return out


def missing_joints(data, bone_names):
    """The bones of a rig that have no limit in the data file."""
    known = data["joints"]
    return sorted(b for b in (strip(n) for n in bone_names) if b not in known)


def strip(name):
    return name[len(PREFIX):] if name.startswith(PREFIX) else name


def _axis(text):
    sign = -1.0 if text.startswith("-") else 1.0
    v = AXES.get(text.lstrip("-"))
    return None if v is None else sign * np.array(v)


def is_right(joint):
    return joint.startswith("Right")


# ----------------------------------------------------------------- measure

def _unit(v):
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.where(n < 1e-12, 1.0, n)


def _rotvec_between(d, e):
    """Rotation vectors [F, 3] of the shortest turns from d [3] to e [F, 3]."""
    axis = np.cross(d, e)
    s = np.linalg.norm(axis, axis=-1)
    c = np.clip(e @ d, -1.0, 1.0)
    angle = np.arctan2(s, c)
    # Opposite directions: any axis at a right angle to d is correct.
    spare = _unit(np.cross(d, AXES["z"] if abs(d[2]) < 0.9 else AXES["x"]))
    axis = np.where((s < 1e-9)[:, None], spare, _unit(axis))
    return axis * angle[:, None]


def _rodrigues(rv):
    """Rotation matrices [F, 3, 3] of rotation vectors [F, 3]."""
    angle = np.linalg.norm(rv, axis=-1)
    k = _unit(rv)
    K = np.zeros(rv.shape[:-1] + (3, 3))
    K[..., 0, 1], K[..., 0, 2] = -k[..., 2], k[..., 1]
    K[..., 1, 0], K[..., 1, 2] = k[..., 2], -k[..., 0]
    K[..., 2, 0], K[..., 2, 1] = -k[..., 1], k[..., 0]
    s, c = np.sin(angle)[..., None, None], np.cos(angle)[..., None, None]
    return np.eye(3) + s * K + (1.0 - c) * (K @ K)


def joint_delta(R, Rp, R0, Rp0):
    """D[f] of the module text. R, Rp: [F, 3, 3]; R0, Rp0: [3, 3]."""
    return Rp0 @ np.transpose(Rp, (0, 2, 1)) @ R @ R0.T


def swing_twist(D, d):
    """(swing rotation vectors [F, 3] in radians, twist [F] in radians) of
    the rotations D [F, 3, 3] about the unit direction d [3]."""
    e = _unit(D @ d)
    swing = _rotvec_between(d, e)
    T = np.transpose(_rodrigues(swing), (0, 2, 1)) @ D
    u = _unit(np.cross(d, AXES["z"] if abs(d[2]) < 0.9 else AXES["x"]))
    w = T @ u
    twist = np.arctan2(np.cross(u, w) @ d, w @ u)
    return swing, twist


def swing_axes(d, profile):
    """The 2 unit axes, at a right angle to d, along which the swing of this
    profile is read: {dof name: axis}."""
    out = {}
    for name, dof in profile["dof"].items():
        if dof["kind"] not in SWING_KINDS:
            continue
        if dof["axis"] == "auto":
            # An end marker has no anatomical axes: any 2 axes at a right
            # angle to the bone are correct.
            a = np.cross(d, AXES["z"] if abs(d[2]) < 0.9 else AXES["x"])
            a = a if dof["kind"] == "swing_a" else np.cross(d, a)
        else:
            a = _axis(dof["axis"])
        a = a - d * (a @ d)
        if np.linalg.norm(a) < 0.5:
            raise ValueError(f"the axis {dof['axis']} of {name} is along the bone {np.round(d, 2)}")
        out[name] = _unit(a)
    return out


def measure_joint(joint, profile, R, Rp, R0, Rp0):
    """{dof name: [F] degrees} for one joint. The bone direction is the local
    y axis of the bone (Blender), so d = R0[:, 1]."""
    R, Rp, R0, Rp0 = (np.asarray(x, float) for x in (R, Rp, R0, Rp0))
    D = joint_delta(R, Rp, R0, Rp0)
    d = _unit(R0[:, 1])
    if is_right(joint):
        D = MIRROR @ D @ MIRROR
        d = MIRROR @ d
    swing, twist = swing_twist(D, d)
    if profile.get("zero_direction"):
        # The rest pose is not the anatomical zero of this joint (an arm in
        # the T-pose): read the swing from the zero direction. The twist
        # stays relative to the rest pose, where it has no singular pose in
        # the range of the joint.
        d = _unit(_axis(profile["zero_direction"]))
        swing = _rotvec_between(d, _unit(D @ _unit(MIRROR @ R0[:, 1] if is_right(joint) else R0[:, 1])))
    out = {}
    axes = swing_axes(d, profile)
    hinge = next(axes[n] for n, x in profile["dof"].items() if x["kind"] == "swing_a")
    for name, dof in profile["dof"].items():
        if dof["kind"] == "twist":
            out[name] = np.degrees(twist)
        elif dof["kind"] == "off_hinge":
            # A hinge: the angle between the bend axis and the hinge axis
            # (the axis of swing_a). A small bend has no clear axis.
            bend = np.degrees(np.linalg.norm(swing, axis=-1))
            off = np.degrees(np.arccos(np.clip(np.abs(_unit(swing) @ hinge), 0.0, 1.0)))
            out[name] = np.where(bend > HINGE_MIN_BEND_DEG, off, 0.0)
        else:
            out[name] = np.degrees(swing @ axes[name])
    return out


def step_angles(R):
    """The angle in degrees of the turn between each frame and the next one.
    R: [F, 3, 3]; the result has F - 1 values."""
    R = np.asarray(R, float)
    step = np.transpose(R[:-1], (0, 2, 1)) @ R[1:]
    tr = np.clip((np.trace(step, axis1=1, axis2=2) - 1.0) / 2.0, -1.0, 1.0)
    return np.degrees(np.arccos(tr))


# ---------------------------------------------------------------- evaluate

def _finding(check, name, value, limit, frame, unit):
    ratio = abs(value) / abs(limit) if limit else (math.inf if value else 0.0)
    return {"check": check, "name": name, "value": round(float(value), 4 if unit == "m" else 1),
            "limit": limit, "unit": unit, "frame": int(frame), "ratio": round(float(ratio), 3)}


# The ratio of a finding that has no number (a missing bone, a value that is
# not a number). It is a FAIL.
NO_NUMBER = 999.0


def _data_finding(name, frame=0):
    return {"check": "data", "name": name, "value": None, "limit": None, "unit": "", "frame": int(frame), "ratio": NO_NUMBER}


def _first_max(x, decimals):
    """The first frame of the largest value, after rounding. Two frames with
    the same pose can differ in the last bits from one Blender version to the
    next; the rounding keeps the worst frame the same."""
    return int(np.argmax(np.round(x, decimals)))


def evaluate_clip(data, sample):
    """The gate result of one clip.

    sample: {"rot": {joint: [F, 3, 3]}, "rest": {joint: [3, 3]},
             "parent": {joint: parent joint or None},
             "skate_z": {"Left": [F], "Right": [F]}}
    with joint names without the "mixamorig:" prefix. F includes the last key
    of the clip. In a clip that loops, the last key is the pose of frame 0,
    so the last pair of frames is the loop seam. The gate does not know which
    clips loop: "loop_seam_max_deg" in the result is the largest turn of a
    bone between the last key and frame 0, as information.

    A missing foot, shin, or toe bone, a skate with no vertices, and a value
    that is not a number are failures of the check "data": the gate cannot
    pass what it cannot measure.
    """
    findings = []
    eye = np.eye(3)
    frames = len(next(iter(sample["rot"].values())))
    seam = 0.0
    for joint, R in sample["rot"].items():
        R = np.asarray(R, float)
        if not np.isfinite(R).all():
            bad = np.flatnonzero(~np.isfinite(R).reshape(len(R), -1).all(axis=1))
            findings.append(_data_finding(f"{joint} rotation is not a number", bad[0]))
            continue
        seam = max(seam, float(step_angles(R[[-1, 0]])[0]))
        profile = data["profiles"][data["joints"][joint]]
        parent = sample["parent"].get(joint)
        Rp = sample["rot"][parent] if parent else np.broadcast_to(eye, (frames, 3, 3))
        Rp0 = sample["rest"][parent] if parent else eye
        if not np.isfinite(np.asarray(Rp, float)).all():
            continue  # the parent has its own finding
        angles = measure_joint(joint, profile, R, Rp, sample["rest"][joint], Rp0)
        for name, v in angles.items():
            if not np.isfinite(v).all():
                findings.append(_data_finding(f"{joint} {name} is not a number", np.flatnonzero(~np.isfinite(v))[0]))
                continue
            dof = profile["dof"][name]
            for bound in ("min", "max"):
                limit = dof[bound]
                excess = (limit - v) if bound == "min" else (v - limit)
                # The ratio is the place in the range: 1 is the limit.
                f = _first_max(excess, 1)
                span = abs(limit) if limit else 1.0
                ratio = (abs(limit) + excess[f]) / span
                findings.append({"check": "joint limit", "name": f"{joint} {name} {bound}",
                                 "value": round(float(v[f]), 1), "limit": limit, "unit": "deg",
                                 "frame": f, "ratio": round(float(ratio), 3)})
    checks = data["checks"]
    finite = {j for j, R in sample["rot"].items() if np.isfinite(np.asarray(R, float)).all()}
    for side in ("Left", "Right"):
        foot, shin, toe = side + "Foot", side + "Leg", side + "ToeBase"
        for bone in (foot, shin, toe):
            if bone not in sample["rot"]:
                findings.append(_data_finding(f"{bone} is not in the rig"))
        if foot in finite and shin in finite:
            local = np.transpose(np.asarray(sample["rot"][shin], float), (0, 2, 1)) @ np.asarray(sample["rot"][foot], float)
            findings.append(_step_finding("ankle flip", foot, local, checks["ankle_flip_max_deg_per_frame"]["value"]))
        for bone in (foot, toe):
            if bone in finite:
                findings.append(_step_finding("wheel flip", bone, sample["rot"][bone], checks["wheel_flip_max_deg_per_frame"]["value"]))
        z = sample.get("skate_z", {}).get(side)
        if z is None or not len(z):
            findings.append(_data_finding(f"{side} skate has no vertices"))
            continue
        z = np.asarray(z, float)
        if not np.isfinite(z).all():
            findings.append(_data_finding(f"{side} skate height is not a number", np.flatnonzero(~np.isfinite(z))[0]))
            continue
        f = _first_max(-z, 4)
        findings.append(_finding("ground", side + " skate below the ground", max(0.0, -z[f]), checks["skate_below_ground_max_m"]["value"], f, "m"))
    findings = [x for x in findings if x]
    # The order does not depend on the bone order of the rig.
    findings.sort(key=lambda x: (-x["ratio"], x["check"], x["name"]))
    fails = [x for x in findings if not x["ratio"] <= 1.0]
    worst = findings[0] if findings else None
    return {"status": "FAIL" if fails else "PASS", "frames": frames, "loop_seam_max_deg": round(seam, 1),
            "worst": worst, "fail": fails}


def _step_finding(check, bone, R, limit):
    steps = step_angles(R)
    if not len(steps):
        return None
    f = _first_max(steps, 1)
    # The frame of a flip is the second frame of the pair.
    return _finding(check, f"{bone} turn between 2 frames", steps[f], limit, f + 1, "deg")


def line(skater, clip, result):
    w = result["worst"]
    text = ""
    if w:
        number = "" if w["value"] is None else f" {w['value']} {w['unit']} (limit {w['limit']})"
        text = f"{w['check']}: {w['name']}{number} at frame {w['frame']}"
    return f"[joint-gate] {skater:7s} {clip:18s} {result['status']:4s} {text}"
