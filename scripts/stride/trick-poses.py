"""Measure held trick poses in Blender at 30 Hz. No export to assets."""
from pathlib import Path
import argparse
import math
import struct
import hashlib
import json
import sys

import bpy
import numpy as np
from mathutils import Vector, Quaternion

sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts/blender"))
import skater_physics_pass as phys
import skater_joint_gate as gate
import joint_gate
import skater_rig_audit as audit
import skin_strain as ss

P = phys.P
SIDES = ("Left", "Right")
TICKETS = {
    "nia": {"air_japan": 662, "air_liukang": 665, "air_mute": 669, "air_rocket": 672,
            "air_tuckknee": 674, "grind_makio": 660, "grind_royale": 663, "grind_soul": 666,
            "grind_frontside": 675, "manual": 671, "manual_toe": 673},
    "marcus": {"air_japan": 658, "air_liukang": 659, "air_mute": 661, "air_rocket": 664,
               "air_tuckknee": 667, "grind_frontside": 668, "grind_unity": 670},
}
REQUIRED = ["air_rocket", "air_tuckknee", "grind_makio", "grind_royale", "manual_toe", "land_stumble"]
LIMITS = joint_gate.load_limits()


def palm_targets(sk, who, clip, setup):
    spec = phys.hand_spec(who, clip)
    if not spec:
        return None
    return phys.hand_targets_fn(sk, {"n": 1}, spec, *setup)[0]


def strain_context(sk, who):
    regions, errors = audit.strain_regions(sk.arm, sk.mesh, audit.rest_points(sk.mesh), who == "marcus")
    original = ROOT / "docs/characters/skin-strain" / f"{who}-baseline.json"
    base = json.loads(original.read_text())["deformation"]
    return regions, errors, base


def strain_report(who, clip, record, peak_twist, context):
    regions, errors, base = context
    regressions = ss.ratchet({clip: record.summary()}, base["clips"], {k: v[2] for k, v in regions.items()})
    if who == "marcus":
        allowed = max(20, base.get("leg_twist", {}).get(clip, {}).get("max_axial_twist_degrees", 0) + 1)
        if peak_twist > allowed:
            regressions.append({"clip": clip, "region": "leg", "kind": "twist", "value": peak_twist, "allowed": allowed})
    return {"pass": not (regressions or errors), "regressions": regressions,
            "peakTwist": peak_twist, "regions": record.summary()["regions"]}


def fit_limited(sk, action, failures):
    """Ease offending compact channels towards rest by a constant amount per
    clip. Re-run the independent checks after resolving the hand and foot
    targets. This is deliberately a trial, never an automatic publication.
    """
    factors = {}
    for finding in failures:
        if finding["check"] == "joint limit":
            key = P + finding["name"].split()[0]
            factors[key] = min(factors.get(key, 1), (.75 if finding["ratio"] > 2 else .94) / finding["ratio"])
    if action.name == "air_japan" and P + "LeftFoot" in factors:
        factors[P + "LeftFoot"] = 0.0  # an almost 180 degree flip crosses the shortest-arc branch
    if not factors:
        return action, {}
    gate_sample = sk.sample(action, with_mesh=False)
    base = action.copy()
    base.name = "limit_" + action.name
    scene = bpy.context.scene
    scene.frame_set(gate_sample["n"])
    end = {b: sk.pb[b].rotation_quaternion.copy() for b in factors}
    phys.bind(sk.arm, base)
    for b, f in factors.items():
        sequence = [v[b][1] for v in gate_sample["basis"]] + [end[b]]
        previous = None
        for frame, q in enumerate(sequence):
            reduced = Quaternion().slerp(q, f)
            if previous is not None:
                reduced.make_compatible(previous)
            previous = reduced
            sk.pb[b].rotation_quaternion = reduced
            sk.pb[b].keyframe_insert("rotation_quaternion", frame=frame)
    return base, factors


def measure(sk, who, clip, action, setup, context):
    # Use the real joint gate, including its inclusive last frame, anatomy,
    # wheel flips, ankle flips and mesh-ground test. No limit overrides.
    result, sample = gate.gate_action(LIMITS, sk.arm, sk.mesh, action, sk.skate)
    targets = palm_targets(sk, who, clip, setup)
    record = ss.ClipRecord(list(context[0]), {k: v[2] for k, v in context[0].items()})
    peak_twist = 0
    hands = {}
    metrics = []
    traces = []
    for frame in range(result["frames"]):
        bpy.context.scene.frame_set(frame)
        audit.measure(record, frame, audit.posed_points(sk.mesh), context[0])
        if who == "marcus":
            peak_twist = max(peak_twist, audit.leg_twist(sk.arm))
        m = {b: sk.pb[b].matrix.copy() for b in sk.names}
        if targets:
            for side, (goal, _) in targets(0, m).items():
                err = 1000 * (phys.palm(m, side) - goal).length
                hands.setdefault(side, []).append(round(err, 4))
        def point(b):
            return m[P + b].translation
        def pair(b):
            return [point(s + b) for s in SIDES]
        knees = pair("Leg")
        feet = pair("Foot")
        toes = pair("ToeBase")
        reach = [(point(s + "UpLeg") - foot).length for s, foot in zip(SIDES, feet)]
        chest = point("Neck")
        traces.append({b: [round(1000*x, 3) for x in point(b)] for b in
                       ["Hips", "Head", "Spine2"] + [s+b for s in SIDES for b in
                        ("Shoulder", "Hand", "Leg", "Foot", "ToeBase")]})
        metrics.append({
            "kneeSpacing": (knees[0] - knees[1]).length,
            "footSpacing": (feet[0] - feet[1]).length,
            "rearViewFootSpread": abs(feet[0].x - feet[1].x),
            "headAboveKnees": point("Head").z - max(k.z for k in knees),
            "hipToAnkle": min(reach),
            "chestToKnee": max((chest - k).length for k in knees),
            "wristSpacing": (point("LeftHand") - point("RightHand")).length,
            "leftToeRise": toes[0].z - feet[0].z,
            "rightToeRise": toes[1].z - feet[1].z,
        })
    return {
        "gate": result, "xyzMm": traces,
        "strain": strain_report(who, clip, record, peak_twist, context),
        "worstSupportGapMm": {s: round(max(z)*1000, 4) for s,z in sample["skate_z"].items()},
        "groundMinMm": {s: round(min(z) * 1000, 4) for s, z in sample["skate_z"].items()},
        "poseMeanMm": {k: round(float(np.mean([m[k] for m in metrics])) * 1000, 2) for k in metrics[0]},
        "handTarget": phys.hand_spec(who, clip),
        "palmErrorMm": hands,
        "maxPalmErrorMm": max((max(v) for v in hands.values()), default=None),
    }


def lift(matrices, tier):
    """Aim the thighs symmetrically. Keep the source knee hinge and ankle length."""
    m = matrices.copy()
    changes = {}

    def turn(chain, world):
        joint = m[chain[0]]
        base = joint.to_quaternion()
        changes[chain[0]] = base.inverted() @ world @ base
        pivot = joint.translation
        for key in chain:
            bone = m[key]
            result = (world @ bone.to_quaternion()).to_matrix().to_4x4()
            result.translation = pivot + world @ (bone.translation - pivot)
            m[key] = result

    spread, rise = (.20, .16) if tier == "compact" else (.14, .18)
    for side, sign in (("Left", 1), ("Right", -1)):
        leg = [P + side + key for key in ("UpLeg", "Leg", "Foot", "ToeBase")]
        hip = m[leg[0]].translation
        knee = m[leg[1]].translation
        v = knee - hip
        # The compact boots need a wider tuck to avoid shoulder strain.
        # Normalize this direction before rotating so bone lengths stay fixed.
        axis = (v + Vector((sign * spread - knee.x, 0, rise - v.z))).normalized()
        roll = Quaternion(axis, -sign * math.radians(65))
        turn(leg, roll @ v.rotation_difference(axis))
        forward = m[leg[3]].translation - m[leg[2]].translation
        aim = Vector((0, -1, -0.5))
        roll = Quaternion(aim, sign * math.radians(30))
        turn(leg[2:], roll @ forward.rotation_difference(aim))
    return m, changes


def solve_grab(m, who, clip, targets, tier):
    """Damped least-squares reach with free hips on airborne grabs.

    Use rigid rotations only. A row of the Jacobian is the cross product
    with the lever from the joint to its end effector. Penalize bending
    across a hinge more heavily than rotating the shoulder or hip.
    """
    changes = {}
    m = m.copy()

    if who == "marcus" and clip == "air_tuckknee":
        m, changes = lift(m, tier)

    def turn(joint, moved, world):
        key = P + joint
        base = m[key].to_quaternion()
        dq = base.inverted() @ world @ base
        changes[key] = changes.get(key, Quaternion()) @ dq
        pivot = m[key].translation
        for suffix in moved:
            mat = m[P + suffix]
            rot = (world @ mat.to_quaternion()).to_matrix().to_4x4()
            rot.translation = pivot + world @ (mat.translation - pivot)
            m[P + suffix] = rot

    for hand, part, region in phys.hand_spec(who, clip)["grabs"]:
        leg = phys.leg_of(part)
        arm = [hand + bone for bone in ("Shoulder", "Arm", "ForeArm", "Hand", "HandMiddle1")]
        lower = [leg + bone for bone in ("UpLeg", "Leg", "Foot", "ToeBase")]
        # Bring paired skates closer to the midline without changing knee
        # flexion. The hands will follow their own toe boxes or shins.
        fixed_legs = who == "marcus" and clip in ("air_japan", "air_tuckknee", "air_liukang", "air_mute")
        if not fixed_legs and clip in ("air_rocket", "air_tuckknee"):
            hip = m[P + lower[0]].translation
            foot = m[P + lower[2]].translation
            direction = foot - hip
            offset = Vector((-foot.x * .24, 0, .018 if clip == "air_tuckknee" else 0))
            if tier == "compact" and clip == "air_tuckknee":
                offset *= .6
            turn(lower[0], lower, direction.rotation_difference(direction + offset))

        for _ in range(12):
            tip = phys.palm(m, hand)
            goal = targets(0, m)[hand][0]
            error = np.array(goal - tip)
            if np.linalg.norm(error) < .00025:
                break
            chain = [
                (arm, tip, .42), (arm[1:], tip, 1.0), (arm[2:], tip, .14),
                (lower, goal, -.6), (lower[1:], goal, -.085)
            ]
            if region == "toe" or part.endswith("_skate"):
                chain.append((lower[2:], goal, -.15))
            if tier == "compact" and who == "marcus" and clip == "air_japan":
                # Keep the upper arm clear of the shoulder seam. Guide the
                # boot towards the palm while the forearm adjusts.
                chain = [(arm, tip, .1), (arm[1:], tip, .1), (arm[2:], tip, .14),
                         (lower, goal, -.03), (lower[1:], goal, -.07), (lower[2:], goal, -.55)]
            elif tier == "compact" and who == "marcus" and clip == "air_tuckknee":
                # Share the reach with the forearm to avoid shoulder stretch.
                chain = [(arm, tip, .05), (arm[1:], tip, 1.0), (arm[2:], tip, .9)]
            elif fixed_legs:
                chain = chain[:3]
            blocks = []
            for moved, point, weight in chain:
                x, y, z = point - m[P + moved[0]].translation
                blocks.append(weight * np.array([[0, z, -y], [-z, 0, x], [y, -x, 0]]))
            j = np.hstack(blocks)
            correction = j.T @ np.linalg.solve(j @ j.T + .0001 * np.eye(3), error)
            for i, (moved, _, weight) in enumerate(chain):
                v = Vector(correction[i*3:i*3+3] * abs(weight))
                if v.length > 1e-7:
                    turn(moved[0], moved, Quaternion(v.normalized(), min(.065, v.length)))
    return changes


def support_pose(sk, m, who, clip, skate, tier):
    """Fit a flat-plane support proxy. Actual rail and axle contact still need replay."""
    changes = {}
    feet = [m[P + s + "Foot"].translation for s in SIDES]
    spread = 1 if feet[0].x >= feet[1].x else -1
    for side in SIDES:
        foot = P + side + "Foot"
        up, low = P + side + "UpLeg", P + side + "Leg"
        if clip == "grind_makio":
            if side != ("Left" if who == "nia" else "Right"):
                continue  # leave the lifted free foot alone
        target = m[foot].copy()
        origin = target.translation.copy()
        turn = 0
        if clip == "manual":
            turn = -36 if side == "Left" else -11  # lead toe up, rear axle loaded
        elif clip == "manual_toe":
            turn = 3
        if tier == "compact":
            # Ease the ankle pitch at the loaded shin without moving the
            # support above or below the fitted ground.
            if who == "nia" and clip == "grind_soul" and side == "Right":
                turn += 2
        rotation = Quaternion((1, 0, 0), np.deg2rad(turn))
        target = (rotation @ target.to_quaternion()).to_matrix().to_4x4()
        z_min = float(np.min((skate[side] - np.array(origin)) @ np.array(rotation.to_matrix())[2])) + origin.z
        target.translation = origin
        if who == "marcus" and tier == "compact":
            if (clip, side) in [("grind_makio", "Right"), ("land_stumble", "Left")]:
                target.translation.x += .025  # avoid loading the shin at the seam
        if clip == "grind_frontside":
            target.translation.x += spread * (.024 if side == "Left" else -.024)
        if clip != "manual" or side != "Left":
            target.translation.z += .0008 - z_min
        new_up, new_lo, _ = phys.leg_ik(sk, m, side, m[P + "Hips"], {foot: target})
        parent_delta = Quaternion()
        for bone, desired in [(up, new_up), (low, new_lo), (foot, target)]:
            old = m[bone].to_quaternion()
            changes[bone] = (parent_delta @ old).inverted() @ desired.to_quaternion()
            parent_delta = desired.to_quaternion() @ old.inverted()
    return changes


def stage(sk, who, clip, action, setup, tier):
    """Write a copy of the action in memory only. Re-evaluate every key."""
    source = sk.sample(action, with_mesh=not clip.startswith("air_"))
    targets = palm_targets(sk, who, clip, setup)
    staged = action.copy()
    staged.name = "trial_" + clip
    phys.bind(sk.arm, staged)
    # Keep the terminal key, including the tiny original seam.
    for f in range(source["n"] + 1):
        if f == source["n"]:
            phys.bind(sk.arm, action)
            bpy.context.scene.frame_set(f)
            mats = {b: sk.pb[b].matrix.copy() for b in sk.names}
            basis = {b: sk.pb[b].rotation_quaternion.copy() for b in sk.names}
            if not targets:
                points = audit.posed_points(sk.mesh)
                skate = {s: points[sk.skate[s]] for s in SIDES}
            phys.bind(sk.arm, staged)
        else:
            if not targets:
                skate = source["skate"][f]
            mats = source["mat"][f]
            basis = {b: item[1] for b, item in source["basis"][f].items()}
        if targets:
            changes = solve_grab(mats, who, clip, targets, tier)
        else:
            changes = support_pose(sk, mats, who, clip, skate, tier)
        for name, q in changes.items():
            bone = sk.pb[name]
            value = basis[name] @ q
            value.make_compatible(basis[name])
            bone.rotation_quaternion = value
            bone.keyframe_insert("rotation_quaternion", frame=f)
    return staged

def groups(sk, tier):
    """Front and heel tire groups in rest space, independent of animated pose."""
    points = audit.rest_points(sk.mesh)
    groups = {}
    for poly in sk.mesh.data.polygons:
        mat = sk.mesh.data.materials[poly.material_index].name
        groups.setdefault(mat, set()).update(poly.vertices)
    materials = ["honey urethane"] if tier == "desktop" else ["part_10_", "part_18_", "part_17_"]
    tires = set.union(*(ids for name, ids in groups.items() if any(k in name for k in materials)))
    out = {}
    for side in ("Left", "Right"):
        ids = sorted(set(sk.skate[side]) & tires)
        for end in ("front", "rear"):
            keep = [i for i in ids if (points[i, 1] < -.065) == (end == "front") and points[i, 2] < .066
                    and (tier == "desktop" or side == "Right" or points[i, 1] > -.162)]
            assert len(keep) > 100
            out[side + end.title()] = np.array(keep)
    return out


def heights(sk, tier, action):
    indices = groups(sk, tier)
    audit.activate(sk.arm, action)
    values = []
    start, end = map(round, action.frame_range)
    for frame in range(start, end + 1):
        bpy.context.scene.frame_set(frame)
        co = audit.posed_points(sk.mesh)
        row = {k: round(float(co[ix, 2].min()) * 1000, 3) for k, ix in indices.items()}
        hip = sk.pb[phys.P + "Hips"].matrix.translation
        row["hipHeight"] = round(hip.z * 1000, 3)
        row["leadReach"] = round((hip.y - sk.pb[phys.P + "LeftFoot"].matrix.translation.y) * 1000, 3)
        row["frame"] = frame - start
        values.append(row)
    return values


def extract(sk, source, actions):
    raw = source.read_bytes()
    rig = json.loads(raw[20:20+struct.unpack_from("<I", raw, 12)[0]])
    arm = sk.arm
    nodes = rig["nodes"]
    parents = {k: i for i, n in enumerate(nodes) for k in n.get("children", [])}
    ids = {node.get("name"): i for i, node in enumerate(nodes)}
    def rest(i):
        if i is None:
            return Quaternion()
        x, y, z, w = nodes[i].get("rotation", [0, 0, 0, 1])
        return rest(parents.get(i)) @ Quaternion((w, x, y, z)).normalized()
    y_up = Quaternion((1, 0, 0), -1.5707963267948966)
    # Blender may re-orient bone axes on import. Apply the physical
    # change from Blender rest to pose to the source glTF bind frame.
    bind = {b.name: (y_up @ b.matrix_local.to_quaternion()).inverted() @ rest(ids[b.name])
            for b in arm.data.bones}
    clips = {}
    for clip, trial in actions.items():
        start, end = map(round, bpy.data.actions[clip].frame_range)
        keys = {}
        audit.activate(arm, trial)
        for f in range(start, end + 1):
            bpy.context.scene.frame_set(f)
            world = {b.name: y_up @ b.matrix.to_quaternion() @ bind[b.name] for b in arm.pose.bones}
            for bone in arm.pose.bones:
                if not bone.name.endswith(("Shoulder","Arm","UpLeg","Leg","Foot")):
                    continue
                local = (world[bone.parent.name].inverted() @ world[bone.name]).normalized()
                keys.setdefault(bone.name, []).append([local.x, local.y, local.z, local.w])
        clips[clip] = {"start": start, "end": end, "keys": keys}
    return clips


def run(who, tier, source, out, read_only):
    # The Marcus files share their bind pose. Recover Rocket's extreme
    # twists from the matching desktop motion. Re-fit against compact boots.
    matching = {}
    if who == "marcus" and tier == "compact":
        original = phys.Skater(ROOT / gate.SKATERS[who])
        rest = {b.name: np.array(b.matrix_local) for b in original.arm.data.bones}
        for key in ("air_rocket",):
            frames = original.sample(bpy.data.actions[key], with_mesh=False)["basis"]
            frames.append({b: (original.pb[b].location.copy(), original.pb[b].rotation_quaternion.copy())
                           for b in original.names})
            matching[key] = frames
    sk = phys.Skater(source)
    if matching:
        for b in sk.arm.data.bones:
            assert np.allclose(rest[b.name], np.array(b.matrix_local), atol=.0001), b.name
    setup = phys.clip_setup(sk)
    context = strain_context(sk, who)
    report = {"character": who, "tier": tier, "source": source.name,
              "sha256": hashlib.sha256(source.read_bytes()).hexdigest(), "fps": phys.FPS,
              "strainSetup": context[1], "clips": {}}
    actions = {}
    for clip in dict.fromkeys([*TICKETS[who], *REQUIRED]):
        action = bpy.data.actions[clip]
        before = measure(sk, who, clip, action, setup, context)
        row = {"ticket": TICKETS[who].get(clip), "required329": clip in REQUIRED, "before": before}
        if not read_only and (clip != "land_stumble" or before["gate"]["fail"]):
            if clip in matching:
                fitted = action.copy()
                corrections = {}
                row["poseSource"] = str(gate.SKATERS[who])
                assert len(matching[clip]) == before["gate"]["frames"]
                phys.bind(sk.arm, fitted)
                for i, frame in enumerate(matching[clip]):
                    for name, (loc, rot) in frame.items():
                        bone = sk.pb[name]
                        bone.location = loc
                        bone.rotation_quaternion = rot
                        bone.keyframe_insert("location", frame=i)
                        bone.keyframe_insert("rotation_quaternion", frame=i)
            else:
                fitted, corrections = fit_limited(sk, action, before["gate"]["fail"])
            trial = stage(sk, who, clip, fitted, setup, tier)
            after = measure(sk, who, clip, trial, setup, context)
            row["fitFactors"] = corrections
            actions[clip] = trial
            row["trial"] = after
        measured = row.get("trial", before)
        if who == "nia" and clip.startswith("manual"):
            measured["tires"] = heights(sk, tier, actions.get(clip, action))
        report["clips"][clip] = row
        print("CHECK", who, tier, clip, measured["gate"]["status"], measured["maxPalmErrorMm"],
              measured["strain"]["pass"], measured["groundMinMm"], flush=True)
    (out / ("check.json" if read_only else "fit.json")).write_text(json.dumps(report, allow_nan=False))
    if not read_only:
        (out / "keys.json").write_text(json.dumps(extract(sk, source, actions), allow_nan=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("who", choices=TICKETS)
    parser.add_argument("tier", choices=["desktop", "compact"])
    parser.add_argument("source", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--measure", action="store_true")
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    if args.out.resolve().is_relative_to(ROOT):
        parser.error("Use an external scratch directory")
    args.out.mkdir(parents=True, exist_ok=True)
    run(args.who, args.tier, args.source, args.out, args.measure)
