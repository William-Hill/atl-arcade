# Keys the clips again on a shipped skater GLB (#290).
#
# The source .blend files are not in git (assets/skaters/*/raw/). This script
# imports the shipped skater.glb, removes its clips, keys all clips with
# scripts/blender/nia_clips.py, and exports a GLB. Then
# scripts/skater-clips-splice.mjs copies the clips into the shipped GLBs. The
# mesh, the skin, and the textures of the shipped GLBs do not change.
#
# Run:
#   blender -b --factory-startup -P scripts/blender/skater_reclip.py -- \
#     --in assets/skaters/nia/skater.glb --name nia --out /tmp/nia-clips.glb
# Add --on-twos for held poses. To retime one clip, pass for example
# --clips air_mute --beat 12 0.5 (source frame 12 at 0.5 s into the clip).
import argparse
import math
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))


def args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--in", dest="src", required=True)
    p.add_argument("--name", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--clips", default="", help="comma-separated clip names (default: all)")
    p.add_argument("--on-twos", action="store_true", help="hold each pose for two source frames")
    p.add_argument(
        "--beat", nargs=2, type=float, metavar=("HIT_FRAME", "TIME_SECONDS"),
        help="move one clip's hit frame to this time without changing its duration",
    )
    return p.parse_args(argv)


def set_clip_timing(action, curve_bags, on_twos, beat, fps):
    start, end = map(round, action.frame_range)
    frames = list(range(start, end + 1, 2 if on_twos else 1))
    if frames[-1] != end:
        frames.append(end)
    times = frames
    if beat:
        hit, seconds = beat
        target = start + seconds * fps
        if not (math.isfinite(hit) and hit.is_integer() and start < hit < end and start < target < end):
            raise SystemExit(f"{action.name}: the hit frame and beat time must be inside the clip")
        # Keep the hit pose even when it falls between two held poses.
        # Scale the time on either side separately to keep both endpoints.
        frames = sorted(set(frames) | {int(hit)})
        times = [
            start + (frame - start) * (target - start) / (hit - start) if frame <= hit
            else target + (frame - hit) * (end - target) / (end - hit)
            for frame in frames
        ]
    for bag in curve_bags:
        for curve in bag.fcurves:
            values = [curve.evaluate(frame) for frame in frames]
            curve.keyframe_points.clear()
            curve.keyframe_points.add(len(frames))
            for point, time, value in zip(curve.keyframe_points, times, values):
                point.co = (time, value)
                point.interpolation = "CONSTANT" if on_twos else "LINEAR"
            curve.update()


def main():
    a = args()
    names = [n for n in a.clips.split(",") if n] or None
    if a.beat and (not names or len(names) != 1):
        raise SystemExit("--beat needs one clip in --clips")
    title = a.name.capitalize()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(a.src))
    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)]
    for o in list(bpy.data.objects):
        if o.type == "MESH" and o not in meshes:
            bpy.data.objects.remove(o, do_unlink=True)
    if len(arms) != 1 or len(meshes) != 1:
        raise SystemExit(f"expected 1 armature and 1 mesh, got {len(arms)} and {len(meshes)}")
    arm, mesh = arms[0], meshes[0]
    if any(abs(v) > 1e-6 for v in arm.matrix_world.to_euler()) or arm.matrix_world.to_translation().length > 1e-6:
        raise SystemExit(f"the armature has a transform: {arm.matrix_world}")
    arm.name = title + "Rig"
    mesh.name = title

    # Remove the imported clips. nia_clips.build_all removes all actions too.
    if arm.animation_data:
        arm.animation_data.action = None

    left = arm.data.bones["mixamorig:LeftFoot"].head_local
    right = arm.data.bones["mixamorig:RightFoot"].head_local
    feet = (round(left.x, 3), round(right.x, 3), round((left.y + right.y) / 2, 3))
    print(f"[reclip] rest feet {feet}")
    g = {"__name__": "skater_clips", "SKATER_CFG": {"arm": arm.name, "mesh": mesh.name, "feet": feet}}
    with open(os.path.join(HERE, "nia_clips.py")) as f:
        exec(compile(f.read(), "nia_clips.py", "exec"), g)
    clips = g["build_all"](names)
    removed = g["prune_static_channels"]()
    if a.on_twos or a.beat:
        for clip in clips:
            set_clip_timing(clip, g["action_fcurves"](clip), a.on_twos, a.beat, g["FPS"])
    print(f"[reclip] {len(clips)} clips, removed {removed} static curves")

    out = os.path.abspath(a.out)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    # Only the clips are used, so the export has no Draco and no images.
    g["export"](out, False, export_image_format="NONE")
    print(f"[reclip] wrote {out}, {os.path.getsize(out)} bytes")


main()
