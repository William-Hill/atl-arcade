"""Export the Eastside Zone 4 approaches from level coordinates using Blender 5.3."""

import json
import math
import os
from pathlib import Path
from runpy import run_path
from subprocess import check_output

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "assets/landmarks/eastside-zone4"
NODE = os.environ.get("ATL_ZONE4_NODE", "node")
kit = run_path(str(ROOT / "scripts/blender/ponce-trail.py"))
pbr = run_path(str(ROOT / "scripts/blender/freedom-south.py"))
material = kit["material"]
tint = kit["tint_surface"]
scan = pbr["scan_material"]


def cut_at_z(z, *, keep_south):
    for obj in list(bpy.context.scene.objects):
        if obj.type != "MESH":
            continue
        mesh = bmesh.new()
        mesh.from_mesh(obj.data)
        world_cut = Vector((0, -z, 0))
        plane_co = obj.matrix_world.inverted() @ world_cut
        plane_no = obj.matrix_world.to_3x3().transposed() @ Vector((0, 1, 0))
        bmesh.ops.bisect_plane(mesh, geom=list(mesh.verts) + list(mesh.edges) + list(mesh.faces),
                              dist=0.00001, plane_co=plane_co, plane_no=plane_no,
                              clear_inner=not keep_south, clear_outer=keep_south)
        if mesh.faces:
            mesh.to_mesh(obj.data)
            obj.data.update()
        else:
            bpy.data.objects.remove(obj, do_unlink=True)
        mesh.free()


def export(name):
    path = OUTPUT / f"{name}.glb"
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_yup=True,
                             export_vertex_color="ACTIVE", export_image_format="JPEG", export_jpeg_quality=88,
                             export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                             export_draco_position_quantization=20, export_draco_normal_quantization=10,
                             export_draco_texcoord_quantization=16)
    assert path.stat().st_size < 10_000_000, path


def coating(name, data, palette, *, north=None, south=None):
    kit["clear_objects"]()
    meshes = kit["Meshes"]()
    for key, mat in palette.items():
        for i, piece in enumerate(data.get(key, [])):
            pour = 0.008 * math.cos(i * 1.16) if key == "concrete" else 0
            tint(meshes, mat, piece, grain=0.74, variation=0.060 if key != "paint" else 0.026, pour=pour)
    if "stairs" in data:
        staircase(meshes, data["stairs"])
    meshes.finish()
    if north is not None:
        cut_at_z(north, keep_south=True)
    if south is not None:
        cut_at_z(south, keep_south=False)
    export(name)


def staircase(meshes, stairs):
    a, b = [Vector(point) for point in stairs["points"]]
    across = Vector((-(b - a).y, (b - a).x)).normalized()
    top, bottom, half = stairs["top"], stairs["bottom"], stairs["width"] / 2
    rail = material("Alaska galvanized handrail", "7B817F", 0.5, metal=0.65)
    runnel = material("Alaska wheel runnel", "A7AAA4", 0.61, metal=0.42)
    edge = material("Alaska pale nose", "D2CCC0", 0.87)

    def point(t, offset, y):
        x, z = a.lerp(b, t) + across * offset
        return (x, y, z)

    for side in (-1, 1):
        offset = (half - 0.07) * side
        rail_points = [point(t, offset, (top if t < 0.6 else bottom) + 0.86) for t in (0, 0.38, 0.75, 1)]
        for i, (x, y, z) in enumerate(rail_points):
            meshes.bar(rail, (x, y - 0.91, z), (x, y, z), 0.048)
            if i:
                meshes.bar(rail, rail_points[i - 1], (x, y, z), 0.043)
        offset = (half - 0.21) * side
        meshes.bar(runnel, point(0.50, offset, top + 0.013), point(0.68, offset, bottom + 0.017), 0.022, 0.13)
    for t, height in [(0.53, top), (0.64, (top + bottom) / 2)]:
        meshes.bar(edge, point(t - 0.008, -half + 0.06, height + 0.008),
                   point(t - 0.008, half - 0.06, height + 0.008), 0.015, 0.034)


def bernina(north):
    kit["clear_objects"]()
    previous = run_path(str(ROOT / "scripts/blender/bernina-access.py"))
    data = json.loads(check_output([NODE, "scripts/bernina-geometry.mjs"], cwd=ROOT))
    # Match the shared canopy outside the close trail. The Beech Circle and
    # the earlier portion of the approach belong north of the Zone 4 seam.
    data["trees"] = []
    meshes = kit["Meshes"]()
    for build in ("paving", "beech_circle", "woodland", "signs"):
        previous[build](meshes, data)
    meshes.finish()
    cut_at_z(north, keep_south=True)
    export("bernina-south")


def highland_bridge():
    kit["clear_objects"]()
    previous = run_path(str(ROOT / "scripts/blender/highland-bridge.py"))
    data = json.loads(check_output([NODE, "scripts/highland-bridge-geometry.mjs"], cwd=ROOT))
    meshes = kit["Meshes"]()
    concrete = scan("Highland weathered cast concrete PBR", "concrete", "AAA292", 0.66, 0.72)
    previous["surfaces"](meshes, data)
    previous["highway"](meshes, data, concrete)
    previous["structure"](meshes, data, concrete)
    meshes.finish()
    export("highland-current")


if __name__ == "__main__":
    OUTPUT.mkdir(parents=True, exist_ok=True)
    data = json.loads(check_output([NODE, "scripts/zone4/geometry.mjs"], cwd=ROOT))
    concrete = scan("Trail_Zone4 brushed concrete", "concrete", "BFBDB2", 0.49, 0.47)
    asphalt = scan("Trail_Zone4 Highland asphalt", "asphalt", "77756F", 0.75, 0.62)
    stone_asphalt = scan("Trail_Zone4 Stone Mountain asphalt", "asphalt", "817E77", 0.76, 0.57)
    aggregate = scan("Trail_Zone4 aggregate", "trail", "908574", 0.69, 0.62)
    joint = material("Trail_Zone4 joint", "918778", 0.91)
    paint = material("Trail_Zone4 warm-white crosswalk paint", "EBE8DF", 0.85)
    north, south = data["bernina"]["north"], data["southCut"]
    coating("highland-landings", data["landings"], {"concrete": concrete, "asphalt": asphalt, "paint": paint}, north=north)
    coating("south-trail", data["south"], {"joint": joint, "center": joint, "aggregate": aggregate, "concrete": concrete}, south=south)
    coating("freedom-west", data["freedom"], {"asphalt": stone_asphalt}, north=north, south=south)
    bernina(data["bernina"]["north"])
    highland_bridge()
