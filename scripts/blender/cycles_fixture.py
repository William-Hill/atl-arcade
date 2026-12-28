"""Offline Cycles comparison for #568. Run one fixture per Blender process.

See docs/research/2026-12-gpu-cloud/cycles-bakes.md for commands.
"""
import argparse
import hashlib
import json
import sys
from datetime import date
from pathlib import Path
from time import perf_counter

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
FIXTURES = {
    "lake": ("assets/landmarks/eastside-zone-6/lake-avenue-east.glb", 0.08),
    "nia": ("assets/skaters/nia/hero/skater.glb", 0.025),
}
SIZE = 1024


def select_device(scene, backend):
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 16
    if backend == "cpu":
        scene.cycles.device = "CPU"
        if scene.cycles.device != "CPU":
            raise RuntimeError("Cycles did not select the CPU")
        return {"backend": "CPU", "device": scene.cycles.device}

    prefs = bpy.context.preferences.addons["cycles"].preferences
    if "CUDA" not in {kind[0] for kind in prefs.get_device_types(bpy.context)}:
        raise RuntimeError("This Blender build has no CUDA support. Use --backend cpu for a CPU comparison.")
    prefs.compute_device_type = "CUDA"
    prefs.refresh_devices()
    matches = [d for d in prefs.devices if d.type == "CUDA" and "T4" in d.name.split()]
    if len(matches) != 1:
        names = [(d.type, d.name) for d in prefs.devices]
        raise RuntimeError(f"Expected exactly one CUDA T4. Found devices {names}")
    gpu = matches[0]
    for device in prefs.devices:
        device.use = device.id == gpu.id
    scene.cycles.device = "GPU"
    enabled = [d.id for d in prefs.devices if d.use]
    if enabled != [gpu.id] or scene.cycles.device != "GPU" or prefs.compute_device_type != "CUDA":
        raise RuntimeError(f"Could not isolate CUDA on {gpu.name}. Enabled devices {enabled}")
    return {"backend": prefs.compute_device_type, "device": gpu.name, "id": gpu.id}


def meshes(path):
    bpy.ops.import_scene.gltf(filepath=str(path), disable_bone_shape=True)
    scene = bpy.context.scene
    for obj in scene.objects:
        if obj.type == "ARMATURE":
            obj.data.pose_position = "REST"
    bpy.ops.object.select_all(action="DESELECT")
    parts = [obj for obj in scene.objects if obj.type == "MESH"]
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    # Freeze the rest pose, including transforms, before joining the meshes.
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(parts) > 1:
        bpy.ops.object.join()
    source = bpy.context.active_object
    bpy.ops.object.duplicate()
    target = bpy.context.active_object
    decimate = target.modifiers.new("Fixture proxy", "DECIMATE")
    decimate.ratio = 0.55
    bpy.ops.object.modifier_apply(modifier=decimate.name)
    target.data.materials.clear()
    uv = target.data.uv_layers
    while len(uv):
        uv.remove(uv[0])
    uv.new(name="Bake")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(island_margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")
    mat = bpy.data.materials.new("Fixture output")
    if mat.node_tree is None:
        mat.use_nodes = True
    target.data.materials.append(mat)
    texture = mat.node_tree.nodes.new("ShaderNodeTexImage")
    mat.node_tree.nodes.active = texture
    source.select_set(True)
    return source, target, texture


def bake(texture, folder, kind, distance):
    path = folder / (kind.lower() + ".png")
    image = bpy.data.images.new(kind, width=SIZE, height=SIZE, alpha=False)
    image.colorspace_settings.name = "sRGB" if kind == "DIFFUSE" else "Non-Color"
    texture.image = image
    start = perf_counter()
    result = bpy.ops.object.bake(
        type=kind, use_selected_to_active=True, margin=8,
        max_ray_distance=distance, cage_extrusion=distance / 2, normal_space="TANGENT",
        **({"pass_filter": {"COLOR"}} if kind == "DIFFUSE" else {}),
    )
    seconds = perf_counter() - start
    if "FINISHED" not in result:
        raise RuntimeError(f"{kind} failed to bake")
    image.filepath_raw = str(path)
    image.file_format = "PNG"
    image.save()

    # Check the saved PNG, including the full resolution, before recording a result.
    saved = bpy.data.images.load(str(path), check_existing=False)
    if tuple(saved.size) != (SIZE, SIZE):
        raise RuntimeError(f"Unexpected {kind} size {tuple(saved.size)}")
    pixels = np.empty(len(saved.pixels), dtype=np.float32)
    saved.pixels.foreach_get(pixels)
    rgb = pixels.reshape(-1, 4)[:, :3]
    spread = np.std(rgb, axis=0, dtype=np.float64)
    if not np.isfinite(spread).all() or max(spread) < 0.001:
        raise RuntimeError(f"Empty or invalid map {path}")
    if kind == "NORMAL" and np.mean(rgb[:, 2]) < 0.5:
        raise RuntimeError(f"Unexpected tangent-space normal direction in {path}")
    if kind == "AO" and np.max(np.ptp(rgb, axis=1)) > 0.01:
        raise RuntimeError(f"Expected grayscale occlusion in {path}")
    return {"file": path.name, "size": list(saved.size), "seconds": round(seconds, 3),
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "rgb_stddev": spread.tolist()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixture", required=True, choices=FIXTURES)
    parser.add_argument("--backend", choices=("cpu", "cuda"), default="cpu")
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    folder = args.out.resolve() / f"{args.fixture}-{args.backend}"
    if folder.is_relative_to(ROOT) or folder.exists():
        parser.error("Choose a new case directory outside the repository")
    if not bpy.app.background:
        parser.error("Run Blender in background mode (-b) with --factory-startup")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    device = select_device(bpy.context.scene, args.backend)
    print("Cycles selection", device, flush=True)
    folder.mkdir(parents=True)
    source, distance = FIXTURES[args.fixture]
    high, low, texture = meshes(ROOT / source)
    report = {
        "date": date.today().isoformat(), "tool": f"Blender {bpy.app.version_string} Cycles",
        "prompt": "Offline selected-to-active fixture benchmark, 55% proxy, 16 samples, 8 px margin",
        "credits": str(Path(source).parent / "provenance.json"), "source": source,
        "source_sha256": hashlib.sha256((ROOT / source).read_bytes()).hexdigest(),
        "triangles": [len(obj.data.loop_triangles) for obj in (high, low)], "ray_m": distance,
        "selection": device, "maps": [],
    }
    for kind in ("DIFFUSE", "NORMAL", "AO"):
        result = bake(texture, folder, kind, distance)
        print(result, flush=True)
        report["maps"].append(result)
    (folder / "provenance.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
