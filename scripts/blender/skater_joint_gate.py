"""Joint gate for the skater clips, in headless Blender (#504).

For each clip of a skater GLB, the gate fails the clip when:
- a joint is out of its rotation limit (skater_joint_limits.json: one
  profile for each of the 65 Mixamo joints, with a source or a reason);
- an ankle or a wheel flips between 2 frames;
- a skate is more than 5 mm below the ground;
- the Crossroads gate of skater_joint_limits.py (the knee and elbow hinges,
  the hips, the spine, and the neck, from joint positions) says FAIL.
The measures are in joint_gate.py (numpy only, with unit tests).

Run (all clips of Nia and Marcus, and the report):
  blender -b --factory-startup --python-exit-code 1 \
    -P scripts/blender/skater_joint_gate.py -- --all --out docs/characters/joint-gate
or `npm run gate:skaters`. One GLB:
  ... -P scripts/blender/skater_joint_gate.py -- --in assets/skaters/nia/skater.glb [--clips push,coast] [--out <dir>]
The exit code is 1 when a clip fails. --no-fail keeps the exit code at 0 (to
write a report of clips that are known to fail).

Control (the gate must catch broken clips):
  ... -P scripts/blender/skater_joint_gate.py -- --in assets/skaters/nia/skater.glb --self-test
"""
import argparse
import json
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True  # no __pycache__ in the repository
sys.path.insert(0, HERE)
import joint_gate  # noqa: E402
import skater_joint_limits as anatomy  # noqa: E402

FPS = 30
P = joint_gate.PREFIX
ROOT = os.path.dirname(os.path.dirname(HERE))
SKATERS = {"nia": "assets/skaters/nia/hero/skater.glb", "marcus": "assets/skaters/marcus/skater.glb"}


def load(src):
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.fps_base = 1.0
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(src))
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    mesh = next(o for o in bpy.data.objects if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers))
    for t in arm.animation_data.nla_tracks:
        t.mute = True
    return arm, mesh


def skate_vertices(mesh):
    """The vertex indices of each skate: skin weight of more than 0.5 on the
    foot and toe bones (the same rule as skater_physics_pass.py)."""
    out = {}
    for side in ("Left", "Right"):
        names = {f"{P}{side}{b}" for b in ("Foot", "ToeBase", "Toe_End")}
        idx = {g.index for g in mesh.vertex_groups if g.name in names}
        out[side] = np.array([v.index for v in mesh.data.vertices
                              if sum(g.weight for g in v.groups if g.group in idx) > 0.5], dtype=int)
    return out


def rest_sample(arm):
    bones = arm.data.bones
    rest = {joint_gate.strip(b.name): np.array(b.matrix_local.to_3x3()) for b in bones}
    parent = {joint_gate.strip(b.name): (joint_gate.strip(b.parent.name) if b.parent else None) for b in bones}
    return rest, parent


def sample(arm, mesh, action, skate, frames=None):
    """The joint_gate sample of one action: frames 0 to n, both included, so
    the last pair of frames is the loop seam."""
    import bpy
    pb = arm.pose.bones
    # A shipped clip has no curves for the bones that stay at rest.
    for b in pb:
        b.location = (0, 0, 0)
        b.rotation_quaternion = (1, 0, 0, 0)
        b.scale = (1, 1, 1)
    arm.animation_data.action = action
    if hasattr(arm.animation_data, "action_slot") and action.slots:
        arm.animation_data.action_slot = action.slots[0]
    n = frames if frames is not None else int(round(action.frame_range[1]))
    names = [b.name for b in arm.data.bones]
    rot = {joint_gate.strip(b): [] for b in names}
    skate_z = {s: [] for s in skate}
    scene = bpy.context.scene
    mw = arm.matrix_world.to_3x3()
    for f in range(n + 1):
        scene.frame_set(f)
        for b in names:
            rot[joint_gate.strip(b)].append(np.array(mw @ pb[b].matrix.to_3x3()))
        ev = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
        co = np.empty(len(ev.data.vertices) * 3)
        ev.data.vertices.foreach_get("co", co)
        z = (np.array(mesh.matrix_world) @ np.c_[co.reshape(-1, 3), np.ones(len(co) // 3)].T)[2]
        for s, idx in skate.items():
            if len(idx):  # no vertices: no heights, and the gate fails the clip
                skate_z[s].append(float(z[idx].min()))
    rest, parent = rest_sample(arm)
    return {"rot": {k: np.array(v) for k, v in rot.items()}, "rest": rest, "parent": parent, "skate_z": skate_z}


def gate_action(data, arm, mesh, action, skate, frames=None):
    """The result of all checks of one action."""
    s = sample(arm, mesh, action, skate, frames)
    result = joint_gate.evaluate_clip(data, s)
    crossroads = anatomy.gate_action(arm, action)
    result["anatomy"] = {"status": crossroads["status"], "warn": crossroads["warn"], "fail": crossroads["fail"]}
    if crossroads["status"] == "FAIL":
        result["status"] = "FAIL"
        result["fail"].append({"check": "anatomy", "name": "; ".join(crossroads["fail"]), "value": None, "limit": None,
                               "unit": "deg", "frame": 0, "ratio": joint_gate.NO_NUMBER})
    return result, s


def observed(data, s, into):
    """Add the range of each degree of freedom of a sample to `into`."""
    eye = np.eye(3)
    n = len(s["rot"]["Hips"])
    for joint, R in s["rot"].items():
        prof = data["profiles"][data["joints"][joint]]
        par = s["parent"][joint]
        Rp = s["rot"][par] if par else np.broadcast_to(eye, (n, 3, 3))
        for name, v in joint_gate.measure_joint(joint, prof, R, Rp, s["rest"][joint], s["rest"][par] if par else eye).items():
            lo, hi = into.get((joint, name), (0.0, 0.0))
            into[(joint, name)] = (min(lo, float(v.min())), max(hi, float(v.max())))


def gate_glb(data, src, clips=None, ranges=None):
    import bpy
    arm, mesh = load(src)
    who = arm.name.replace("Rig", "").lower()
    missing = joint_gate.missing_joints(data, [b.name for b in arm.data.bones])
    if missing:
        raise RuntimeError(f"[joint-gate] {who}: no limit in skater_joint_limits.json for {', '.join(missing)}")
    skate = skate_vertices(mesh)
    names = clips or sorted(a.name for a in bpy.data.actions)
    report = {"skater": who, "source": src, "fps": FPS, "joints": len(arm.data.bones), "clips": {}}
    for name in names:
        result, s = gate_action(data, arm, mesh, bpy.data.actions[name], skate)
        if ranges is not None:
            observed(data, s, ranges.setdefault(who, {}))
        report["clips"][name] = result
        print(joint_gate.line(who, name, result))
    report["pass"] = sum(r["status"] == "PASS" for r in report["clips"].values())
    report["fail"] = len(report["clips"]) - report["pass"]
    return report


def self_test(data, src):
    """PASS for the rest pose and for normal bends; FAIL for a knee bent to
    the side, an arm that points straight to the back, an ankle flip, a wheel
    flip of the toe bone, and a skate 2 cm in the ground."""
    import bpy
    from mathutils import Quaternion, Vector
    arm, mesh = load(src)
    skate = skate_vertices(mesh)
    pb = arm.pose.bones
    rest, _ = rest_sample(arm)

    def turn(bone, axis, deg):
        # A turn about an armature axis, as a local rotation of the bone.
        q = Quaternion(axis, math.radians(deg)).to_matrix()
        r0 = arm.data.bones[P + bone].matrix_local.to_3x3()
        return (r0.inverted() @ q @ r0).to_quaternion()

    # The desktop Nia rig rests with her arms down. Aim the test arm
    # straight back from its actual rest direction in each rig.
    right_arm = Vector(rest["RightArm"][:, 1])
    arm_back = right_arm.rotation_difference(Vector((0, 1, 0)))

    # (text, [pose at frame 0, pose at frame 1], hips drop in m, wanted status, wanted check)
    cases = [
        ("rest pose", [{}, {}], 0.0, "PASS", None),
        ("knee bent 90, elbow bent 80", [{"LeftLeg": ((1, 0, 0), 90), "LeftUpLeg": ((1, 0, 0), -90), "LeftForeArm": ((0, 0, 1), -80)}] * 2, 0.0, "PASS", None),
        ("knee bent 60 to the side", [{"LeftLeg": ((0, 1, 0), -60)}] * 2, 0.0, "FAIL", "joint limit"),
        ("arm straight to the back", [{"RightArm": (arm_back.axis, math.degrees(arm_back.angle))}] * 2, 0.0, "FAIL", "joint limit"),
        ("ankle flip of 175 between 2 frames", [{}, {"LeftFoot": ((0, 0, 1), 175)}], 0.0, "FAIL", "ankle flip"),
        ("toe (wheel) flip of 120 between 2 frames", [{}, {"RightToeBase": ((0, 1, 0), 120)}], 0.0, "FAIL", "wheel flip"),
        ("skates 2 cm in the ground", [{}, {}], 0.02, "FAIL", "ground"),
    ]
    bad = 0
    floor = min(float(arm.data.bones[P + s + "Toe_End"].head_local.z) for s in ("Left", "Right"))
    for text, poses, drop, want, want_check in cases:
        arm.animation_data.action = None
        for f, pose in enumerate(poses):
            for b in pb:
                b.location = (0, 0, 0)
                b.rotation_quaternion = (1, 0, 0, 0)
            pb[P + "Hips"].location = (0, 0, 0)
            for bone, (axis, deg) in pose.items():
                pb[P + bone].rotation_quaternion = turn(bone, axis, deg)
            for b in pb:
                b.keyframe_insert("rotation_quaternion", frame=f)
                b.keyframe_insert("location", frame=f)
        act = arm.animation_data.action
        s = sample(arm, mesh, act, skate, frames=1)
        # The rest pose of a skater can stand a little in or above the
        # ground: the control puts the skates on the ground, then drops them.
        base = min(min(z) for z in s["skate_z"].values())
        s["skate_z"] = {k: [z - base - drop for z in v] for k, v in s["skate_z"].items()}
        got = joint_gate.evaluate_clip(data, s)
        checks = {x["check"] for x in got["fail"]}
        ok = got["status"] == want and (want_check is None or want_check in checks)
        bad += not ok
        print(f"[joint-gate self-test] {text:42s} want {want} {want_check or '':11s} got {got['status']} {sorted(checks)} {'ok' if ok else 'WRONG'}")
        bpy.data.actions.remove(act)
    del floor, rest
    return bad


def fail_names(result, most=3):
    """The largest failures of a clip, one for each joint or check, as text."""
    seen, out = set(), []
    for x in result["fail"]:
        key = x["name"].split(" ")[0] if x["check"] == "joint limit" else x["check"] + x["name"]
        if key in seen:
            continue
        seen.add(key)
        if x["check"] == "anatomy":
            out.append(f"anatomy: {x['name']}")
        elif x["value"] is None:
            out.append(f"{x['name']} at frame {x['frame']}")
        else:
            out.append(f"{x['name']} {x['value']} (limit {x['limit']}) at frame {x['frame']}")
    more = len(out) - most
    return "; ".join(out[:most]) + (f"; and {more} more" if more > 0 else "")


def markdown(reports, data):
    c = data["checks"]
    out = ["# Joint gate report: Nia and Marcus (#504)", "",
           "Made by `npm run gate:skaters` (`scripts/blender/skater_joint_gate.py`). Do not edit this file by hand.", "",
           "A clip is FAIL when a joint is out of its limit (`scripts/blender/skater_joint_limits.json`), "
           f"when an ankle turns more than {c['ankle_flip_max_deg_per_frame']['value']} degrees between 2 frames, "
           f"when a wheel (the foot or the toe bone) turns more than {c['wheel_flip_max_deg_per_frame']['value']} degrees between 2 frames, "
           f"or when a skate is more than {c['skate_below_ground_max_m']['value'] * 1000:g} mm below the ground. "
           "The worst frame is the first frame with the largest ratio of a value to its limit (1.00 = at the limit). "
           "Frames are at 30 frames per second. The last frame is the last key: in a clip that loops, it is the pose of frame 0 again. "
           "Angles are in degrees and distances are in meters. The JSON file of each skater has all failures of each clip.", ""]
    for r in reports:
        out += [f"## {r['skater'].capitalize()}: {r['pass']} PASS, {r['fail']} FAIL of {len(r['clips'])} clips", "",
                f"Source: `{r['source']}`, {r['joints']} joints.", ""]
        count = {}
        for res in r["clips"].values():
            for key in {(x["check"], x["name"].split(" ")[0] if x["check"] == "joint limit" else "") for x in res["fail"]}:
                count[key] = count.get(key, 0) + 1
        if count:
            out += ["| Check | Joint | Clips that fail |", "| --- | --- | --- |"]
            out += [f"| {check} | {joint or '-'} | {n} |" for (check, joint), n in sorted(count.items(), key=lambda kv: (-kv[1], kv[0]))]
            out.append("")
        out += ["| Clip | Result | Worst frame | Worst check | Value | Limit | Ratio | Largest failures |",
                "| --- | --- | --- | --- | --- | --- | --- | --- |"]
        for name, res in r["clips"].items():
            w = res["worst"]
            value, limit = ("-", "-") if w["value"] is None else (w["value"], w["limit"])
            out.append(f"| `{name}` | {res['status']} | {w['frame']} | {w['check']}: {w['name']} | {value} | "
                       f"{limit} | {w['ratio']:.2f} | {fail_names(res) or '-'} |")
        out.append("")
    return "\n".join(out)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--in", dest="src", default="")
    ap.add_argument("--all", action="store_true", help="the shipped GLBs of Nia and Marcus")
    ap.add_argument("--clips", default="")
    ap.add_argument("--out", default="", help="the directory for <skater>.json and README.md")
    ap.add_argument("--ranges", default="", help="write the measured range of each degree of freedom to this JSON file")
    ap.add_argument("--no-fail", action="store_true")
    ap.add_argument("--self-test", action="store_true")
    a = ap.parse_args(argv)
    data = joint_gate.load_limits()
    if a.self_test:
        if self_test(data, a.src or os.path.join(ROOT, SKATERS["nia"])):
            raise SystemExit(1)
        return
    sources = [SKATERS[k] for k in SKATERS] if a.all else [a.src]
    clips = [c for c in a.clips.split(",") if c] or None
    ranges = {} if a.ranges else None
    reports = [gate_glb(data, src, clips, ranges) for src in sources]
    if a.out:
        os.makedirs(a.out, exist_ok=True)
        for r in reports:
            with open(os.path.join(a.out, f"{r['skater']}.json"), "w") as f:
                json.dump(r, f, indent=1)
                f.write("\n")
        with open(os.path.join(a.out, "README.md"), "w") as f:
            f.write(markdown(reports, data) + "\n")
    if a.ranges:
        with open(a.ranges, "w") as f:
            json.dump({who: {f"{j} {n}": [round(lo, 1), round(hi, 1)] for (j, n), (lo, hi) in sorted(v.items())} for who, v in ranges.items()}, f, indent=1)
    failed = sum(r["fail"] for r in reports)
    print(f"[joint-gate] {sum(r['pass'] for r in reports)} PASS, {failed} FAIL")
    if failed and not a.no_fail:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
