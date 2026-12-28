"""Measure separation between nearby parts and skin strain through the exported clips.

--check-deformation measures skin stretch (p99 edge ratio) and crush (p01 edge
ratio) in every frame of every checked clip, for regions that are selected by
skin weight: shoulder, upper arm, forearm, hand, thigh and shin on each side.
The math is in skin_strain.py (pure, with unit tests). See #447.
"""
import argparse
import collections
import json
import math
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.kdtree import KDTree

sys.path.insert(0, str(Path(__file__).parent))
import skin_strain as ss  # noqa: E402


def activate(arm, action):
    arm.animation_data_create()
    arm.animation_data.action = None
    for track in arm.animation_data.nla_tracks:
        track.mute = True
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    arm.animation_data.action = action
    if action and action.slots:
        arm.animation_data.action_slot = action.slots[0]
    bpy.context.view_layer.update()


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30
    if path.endswith(".blend"):
        bpy.ops.wm.open_mainfile(filepath=path)
    else:
        bpy.ops.import_scene.gltf(filepath=path)
    arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    mesh = next(o for o in bpy.context.scene.objects
                if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers))
    activate(arm, None)
    return arm, mesh


def to_world(obj, co):
    matrix = np.array(obj.matrix_world)
    return co @ matrix[:3, :3].T + matrix[:3, 3]


def rest_points(mesh):
    co = np.empty(len(mesh.data.vertices) * 3)
    mesh.data.vertices.foreach_get("co", co)
    return to_world(mesh, co.reshape(-1, 3))


def posed_points(mesh):
    ev = mesh.evaluated_get(bpy.context.evaluated_depsgraph_get())
    co = np.empty(len(ev.data.vertices) * 3)
    ev.data.vertices.foreach_get("co", co)
    return to_world(mesh, co.reshape(-1, 3))


def mesh_edges(mesh):
    edges = np.empty(len(mesh.data.edges) * 2, dtype=np.int64)
    mesh.data.edges.foreach_get("vertices", edges)
    return edges.reshape(-1, 2)


def weight_matrix(arm, mesh):
    bones = [b.name for b in arm.data.bones]
    column = {name: i for i, name in enumerate(bones)}
    group_column = {g.index: column.get(g.name) for g in mesh.vertex_groups}
    weights = np.zeros((len(mesh.data.vertices), len(bones)), dtype=np.float32)
    for v in mesh.data.vertices:
        for g in v.groups:
            c = group_column.get(g.group)
            if c is not None:
                weights[v.index, c] += g.weight
    return bones, weights


def strain_regions(arm, mesh, rest, marcus_parts=False):
    """Return region -> (edges, rest_lengths, (stretch_max, crush_min)) and the setup errors."""
    bones, weights = weight_matrix(arm, mesh)
    edges = mesh_edges(mesh)
    regions, errors = {}, []
    for region, indices in ss.region_bones(bones).items():
        picked, lengths = ss.region_edges(edges, rest, weights, indices)
        if not indices or len(picked) < ss.MIN_EDGES:
            errors.append(f"Region {region} has {len(picked)} measurable edges "
                          f"(bones {[bones[i] for i in indices]}); it needs {ss.MIN_EDGES}.")
            continue
        regions[region] = (picked, lengths, (ss.STRETCH_P99_MAX, ss.CRUSH_P01_MIN))
    if marcus_parts:
        for name in ss.marcus_parts_for(slot.name for slot in mesh.material_slots):
            index = next(i for i, slot in enumerate(mesh.material_slots) if slot.name == name)
            part = np.array(sorted({tuple(sorted(edge)) for polygon in mesh.data.polygons
                                    if polygon.material_index == index
                                    for edge in polygon.edge_keys}))
            lengths = ss.edge_lengths(rest, part)
            keep = lengths > ss.MIN_REST_LENGTH
            assert keep.sum() > 0, f"No measurable edges in {name}"
            # The old check: stretch limit 1.25, crush recorded with no limit.
            regions[name] = (part[keep], lengths[keep], (ss.MARCUS_PART_P99_MAX, None))
    return regions, errors


def measure(record, frame, posed, regions):
    for region, (edges, lengths, _) in regions.items():
        record.add(frame, region, *ss.strain(posed, edges, lengths))


def leg_twist(arm):
    worst = 0
    for side in ("Left", "Right"):
        for part in ("UpLeg", "Leg"):
            bone = arm.pose.bones["mixamorig:" + side + part]
            axis = (bone.bone.tail_local - bone.bone.head_local).normalized()
            swing = axis.rotation_difference((bone.tail - bone.head).normalized())
            delta = bone.matrix.to_quaternion() @ bone.bone.matrix_local.to_quaternion().inverted()
            twist = swing.inverted() @ delta
            angle = math.degrees(2 * math.atan2(Vector((twist.x, twist.y, twist.z)).dot(axis), twist.w))
            worst = max(worst, abs((angle + 180) % 360 - 180))
    return worst


def render_frame(mesh, regions, posed, out_path, title):
    """Render one frame. Vertices of over-limit edges are red (stretch) or blue (crush)."""
    scene = bpy.context.scene
    colors = np.tile(np.array([0.72, 0.72, 0.72, 1.0], dtype=np.float32), (len(posed), 1))
    for edges, lengths, (stretch_max, crush_min) in regions.values():
        ratios = ss.edge_lengths(posed, edges) / lengths
        colors[edges[ratios > stretch_max].ravel()] = (0.9, 0.1, 0.1, 1)
        if crush_min is not None:
            colors[edges[ratios < crush_min].ravel()] = (0.1, 0.3, 0.95, 1)
    attribute = mesh.data.color_attributes.get("strain") or mesh.data.color_attributes.new(
        "strain", "FLOAT_COLOR", "POINT")
    attribute.data.foreach_set("color", colors.ravel())
    mesh.data.color_attributes.active_color = attribute
    mesh.data.update()
    for obj in scene.objects:
        if obj.type == "MESH" and obj != mesh:
            obj.hide_render = True
    low, high = posed.min(axis=0), posed.max(axis=0)
    center = (low + high) / 2
    size = float(max(high - low))
    camera = scene.camera
    if camera is None:
        camera = bpy.data.objects.new("audit_camera", bpy.data.cameras.new("audit_camera"))
        scene.collection.objects.link(camera)
        scene.camera = camera
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = size * 1.15
    # Three-quarter front view. The glTF front is -Y in Blender.
    direction = Vector((0.6, -1.0, 0.25)).normalized()
    camera.location = Vector(center) + direction * size * 3
    camera.rotation_euler = (Vector(center) - camera.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "VERTEX"
    scene.display.shading.show_cavity = False
    scene.render.resolution_x, scene.render.resolution_y = 600, 800
    scene.render.film_transparent = False
    scene.render.stamp_note_text = title
    scene.render.use_stamp = True
    scene.render.use_stamp_note = True
    scene.render.stamp_font_size = 20
    for key in ("date", "time", "render_time", "memory", "camera", "lens", "scene", "filename",
                "marker", "sequencer_strip", "hostname", "frame_range"):
        setattr(scene.render, "use_stamp_" + key, False)
    scene.render.use_stamp_frame = True
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 80
    scene.render.filepath = str(out_path)
    bpy.ops.render.render(write_still=True)


def audit(path, all_clips=False, clips=None, check_deformation=False, marcus_parts=False,
          frames_out=None):
    arm, mesh = load(path)
    rest_np = rest_points(mesh)
    rest = [Vector(p) for p in rest_np]
    material = {}
    for p in mesh.data.polygons:
        for vi in p.vertices:
            material[vi] = p.material_index
    tree = KDTree(len(rest))
    for i, co in enumerate(rest):
        tree.insert(co, i)
    tree.balance()
    pairs = set()
    for i, co in enumerate(rest):
        for _, j, distance in tree.find_range(co, 0.008):
            if j > i and material.get(i) != material.get(j):
                pairs.add((i, j))
    assert pairs, "No adjacent parts found; this check cannot assess separation."
    pair_array = np.array(sorted(pairs))
    pair_rest = ss.edge_lengths(rest_np, pair_array)
    regions, setup_errors = ({}, [])
    if check_deformation or marcus_parts:
        regions, setup_errors = strain_regions(arm, mesh, rest_np, marcus_parts)
        if not check_deformation:
            regions = {k: v for k, v in regions.items() if k in ss.MARCUS_PARTS + ss.MARCUS_KIT}
            setup_errors = []
    strain_asked = check_deformation or marcus_parts
    if strain_asked and not regions and not setup_errors:
        setup_errors = ["No measurable strain region."]
    per_frame = bool(regions)
    stats = {}
    for idx, slot in enumerate(mesh.material_slots):
        vertices = [v for v in mesh.data.vertices if material.get(v.index) == idx]
        counts = collections.Counter()
        influences = collections.Counter()
        for v in vertices:
            groups = [g for g in v.groups if g.weight > 0.01]
            influences[len(groups)] += 1
            for g in groups:
                counts[mesh.vertex_groups[g.group].name] += g.weight
        stats[slot.name] = {"vertices": len(vertices), "influences": dict(influences),
                            "top_bones": counts.most_common(3)}
    worst = []
    foot_steps = {}
    clip_reports = {}
    twists = {}
    names = sorted(a.name for a in bpy.data.actions) if all_clips else clips or [
        "coast", "bail", "air_japan", "dance_bankhead"]
    assert "coast" in names, "Include coast for the foot-motion check."
    if all_clips:
        assert names, "The file has no clips."
    for name in names:
        action = bpy.data.actions.get(name)
        assert action, f"Missing {name}"
        activate(arm, action)
        previous = {}
        max_steps = collections.defaultdict(float)
        record = ss.ClipRecord(list(regions), {k: v[2] for k, v in regions.items()})
        max_twist, twist_frame = 0, None
        first, last = int(action.frame_range[0]), int(action.frame_range[1])
        for frame in range(first, last + 1):
            bpy.context.scene.frame_set(frame)
            for side in ("Left", "Right"):
                q = arm.pose.bones["mixamorig:" + side + "Foot"].matrix.to_quaternion()
                if side in previous:
                    angle = 2 * math.acos(min(1.0, abs(q.dot(previous[side]))))
                    max_steps[side] = max(max_steps[side], math.degrees(angle))
                previous[side] = q.copy()
            if frame % 6 and not per_frame:
                continue
            points = posed_points(mesh)
            assert len(points) == len(rest)
            if per_frame:
                measure(record, frame, points, regions)
                if marcus_parts:
                    twist = leg_twist(arm)
                    if twist > max_twist:
                        max_twist, twist_frame = twist, frame
            if frame % 6:
                continue
            increase = ss.edge_lengths(points, pair_array) - pair_rest
            k = int(np.argmax(increase))
            i, j = pair_array[k]
            worst.append({"clip": name, "frame": frame, "increase_m": round(float(increase[k]), 5),
                          "parts": [mesh.material_slots[material[int(v)]].name for v in (i, j)]})
        foot_steps[name] = dict(max_steps)
        if per_frame:
            summary = record.summary()
            assert len(summary["frames"]) == last - first + 1
            summary["frame_image"] = None
            clip_reports[name] = summary
            if marcus_parts:
                twists[name] = {"max_axial_twist_degrees": max_twist, "twist_pass": max_twist <= 20}
        twist_failed = marcus_parts and max_twist > 20
        if per_frame and frames_out and (not summary["pass"] or twist_failed):
            # A clip that fails on the leg twist only shows the worst twist frame.
            frame = ss.worst_failure_frame(summary["failures"])
            if frame is None:
                frame = twist_frame
            bpy.context.scene.frame_set(frame)
            out = Path(frames_out) / f"{Path(path).parent.name}-{name}-f{frame:03d}.jpg"
            out.parent.mkdir(parents=True, exist_ok=True)
            kinds = sorted({(f["region"], f["kind"]) for f in summary["failures"] if f["frame"] == frame})
            render_frame(mesh, regions, posed_points(mesh), out,
                         f"{name} " + (", ".join(f"{r} {k}" for r, k in kinds) or "leg twist"))
            summary["frame_image"] = {"frame": frame, "file": out.name}
    worst.sort(key=lambda x: x["increase_m"], reverse=True)
    deformation = {}
    # Also with no region: the setup errors must fail the audit (#456 review).
    if strain_asked:
        deformation = {
            "limits": {"stretch_p99_max": ss.STRETCH_P99_MAX,
                       "crush_p01_min": round(ss.CRUSH_P01_MIN, 4),
                       "marcus_part_p99_max": ss.MARCUS_PART_P99_MAX if marcus_parts else None,
                       "member_weight": ss.MEMBER_WEIGHT, "min_rest_length_m": ss.MIN_REST_LENGTH},
            "regions": {k: {"edges": len(v[0]), "stretch_p99_max": v[2][0],
                            "crush_p01_min": None if v[2][1] is None else round(v[2][1], 4)}
                        for k, v in regions.items()},
            "setup_errors": setup_errors,
            "clips": clip_reports,
            "leg_twist": twists,
            "failing_clips": sorted(k for k, v in clip_reports.items() if not v["pass"]),
            "pass": not setup_errors and all(v["pass"] for v in clip_reports.values())
            and all(t["twist_pass"] for t in twists.values()),
        }
    return {"source": path, "fps": bpy.context.scene.render.fps, "deformation": deformation,
            "adjacent_pairs": len(pairs), "weights": stats,
            "clips_checked": len(names), "clip_names": names,
            "worst_separation": worst[:12], "foot_max_step_degrees": foot_steps,
            "separation_pass": worst[0]["increase_m"] < 0.025,
            "coast_foot_motion_pass": max(foot_steps["coast"].values()) < 15}


def self_test(path):
    """Show that the strain check passes the rest pose and fails two known faults."""
    def run(label, expect_fail, region, kind, setup):
        arm, mesh = load(path)
        rest = rest_points(mesh)
        regions, errors = strain_regions(arm, mesh, rest)
        assert not errors, errors
        setup(arm, mesh, regions)
        bpy.context.view_layer.update()
        record = ss.ClipRecord(list(regions), {k: v[2] for k, v in regions.items()})
        measure(record, 0, posed_points(mesh), regions)
        summary = record.summary()
        hit = [f for f in summary["failures"] if f["region"] == region and f["kind"] == kind]
        ok = bool(hit) if expect_fail else summary["pass"]
        return {"case": label, "expected": f"{kind} in {region}" if expect_fail else "pass",
                "failures": summary["failures"],
                "p99": summary["regions"][region]["max_p99"],
                "p01": summary["regions"][region]["min_p01"], "ok": ok}

    def nothing(arm, mesh, regions):
        pass

    def broken_weight(arm, mesh, regions):
        # Half of the left forearm vertices follow the right forearm, then the right arm turns.
        bones, weights = weight_matrix(arm, mesh)
        left = ss.region_bones(bones)["forearm_L"]
        members = np.nonzero(weights[:, left].sum(axis=1) >= ss.MEMBER_WEIGHT)[0][::2]
        target = mesh.vertex_groups["mixamorig:RightForeArm"]
        for group in mesh.vertex_groups:
            group.remove([int(i) for i in members])
        target.add([int(i) for i in members], 1.0, "REPLACE")
        mesh.data.update()
        bone = arm.pose.bones["mixamorig:RightArm"]
        bone.rotation_mode = "QUATERNION"
        bone.rotation_quaternion = Quaternion((1, 0, 0), math.radians(90))

    def crushed_shoulder(arm, mesh, regions):
        bone = arm.pose.bones["mixamorig:LeftShoulder"]
        bone.scale = (0.25, 0.25, 0.25)

    cases = [run("rest pose", False, "shoulder_L", "none", nothing),
             run("broken weight", True, "forearm_L", "stretch", broken_weight),
             run("crushed shoulder", True, "shoulder_L", "crush", crushed_shoulder)]
    return {"source": path, "cases": cases, "pass": all(c["ok"] for c in cases)}


if __name__ == "__main__":
    if not bpy.app.background:
        raise RuntimeError("Run with blender -b. This script replaces the process scene.")
    parser = argparse.ArgumentParser()
    parser.add_argument("source")
    parser.add_argument("--report", required=True)
    parser.add_argument("--all-clips", action="store_true")
    parser.add_argument("--clips", nargs="+")
    parser.add_argument("--check-deformation", action="store_true",
                        help="Check skin stretch and crush by skin-weight region in every frame.")
    parser.add_argument("--marcus-parts", action="store_true",
                        help="Also check Marcus's shorts, boot cuffs and ankles (p99 1.25) and leg twist.")
    parser.add_argument("--frames-out", help="Render the worst frame of each failing clip here.")
    parser.add_argument("--baseline",
                        help="A baseline report. A clip may reach its baseline worst value plus "
                             f"{ss.RATCHET_TOLERANCE}, never less than the limit (#447 exception).")
    parser.add_argument("--self-test", action="store_true",
                        help="Run the strain self-test on the source and stop.")
    a = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    if a.self_test:
        result = self_test(a.source)
        with open(a.report, "w") as f:
            json.dump(result, f, indent=2)
        print(json.dumps(result, indent=2))
        if not result["pass"]:
            raise RuntimeError("The strain self-test did not give the expected results.")
        sys.exit(0)
    result = audit(a.source, a.all_clips, a.clips, a.check_deformation, a.marcus_parts, a.frames_out)
    deformation = result["deformation"]
    if deformation and a.baseline:
        base = json.loads(Path(a.baseline).read_text())["deformation"]
        regressions = ss.ratchet(deformation["clips"], base["clips"],
                                 {k: (v["stretch_p99_max"], v["crush_p01_min"])
                                  for k, v in deformation["regions"].items()})
        for clip, twist in deformation["leg_twist"].items():
            allowed = max(20, base.get("leg_twist", {}).get(clip, {}).get(
                "max_axial_twist_degrees", 0) + 1)
            if twist["max_axial_twist_degrees"] > allowed:
                regressions.append({"clip": clip, "region": "leg", "kind": "twist",
                                    "value": twist["max_axial_twist_degrees"], "allowed": allowed})
        deformation["baseline"] = {"file": a.baseline, "tolerance": ss.RATCHET_TOLERANCE,
                                   "regressions": regressions, "pass": not regressions}
    with open(a.report, "w") as f:
        json.dump(result, f, indent=2)
    print(json.dumps({k: v for k, v in result.items() if k not in ("weights", "deformation")}, indent=2))
    if deformation:
        print(json.dumps({"setup_errors": deformation["setup_errors"],
                          "failing_clips": deformation["failing_clips"],
                          "worst": {clip: {r: [s["max_p99"], s["min_p01"]]
                                           for r, s in report["regions"].items()}
                                    for clip, report in deformation["clips"].items()}}, indent=1))
    # Collect every failure, then stop once, so one failure does not hide another.
    errors = []
    if not result["separation_pass"]:
        errors.append("Adjacent parts separate by more than 25 mm.")
    if not result["coast_foot_motion_pass"]:
        errors.append("A foot turns more than 15 degrees per frame during coast.")
    if deformation and a.baseline:
        errors += deformation["setup_errors"]
        for r in deformation["baseline"]["regressions"]:
            errors.append(f"{r['clip']}: {r['region']} {r['kind']} {r['value']} is worse than "
                          f"the baseline (allowed {r['allowed']}).")
    elif deformation:
        errors += deformation["setup_errors"]
        for clip, report in deformation["clips"].items():
            if not report["pass"]:
                kinds = collections.Counter((f["region"], f["kind"]) for f in report["failures"])
                errors.append(f"{clip}: " + ", ".join(f"{r} {k} in {n} frames"
                                                     for (r, k), n in sorted(kinds.items())))
        for clip, twist in deformation["leg_twist"].items():
            if not twist["twist_pass"]:
                errors.append(f"{clip}: leg twist {twist['max_axial_twist_degrees']:.1f} degrees.")
    if errors:
        raise RuntimeError("Rig audit failed:\n" + "\n".join(errors))
