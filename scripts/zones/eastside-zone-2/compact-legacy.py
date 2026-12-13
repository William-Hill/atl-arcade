"""Repack the four prior Ponce-study GLBs used on both sides of the Zone 2 replay.

  blender -b --factory-startup --python-exit-code 1 -P scripts/zones/eastside-zone-2/compact-legacy.py
"""
from pathlib import Path
import re

import bpy

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "assets/landmarks/eastside-zone-2"
PREVIOUS = ROOT / "assets/landmarks/ponce-trial"
SOURCES = {
    "angier": "angier/angier-approach.glb",
    "junction": "junction/angier-junction.glb",
    "common-ground": "common-ground/common-ground.glb",
    "factory": "telephone-factory/telephone-factory.glb",
}

for name, source in SOURCES.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(PREVIOUS / source))
    for obj in list(bpy.data.objects):
        if re.match(r"^Landscape_(Tree|Lamp|Furniture)_", obj.name):
            bpy.data.objects.remove(obj, do_unlink=True)
    for image in bpy.data.images:
        width, height = image.size
        extent = max(width, height)
        if extent > 512:
            image.scale(round(512 * width / extent), round(512 * height / extent))
            image.pack()
    bpy.ops.export_scene.gltf(filepath=str(OUT / f"legacy-{name}.glb"), export_format="GLB",
                             export_vertex_color="ACTIVE", export_image_format="JPEG", export_jpeg_quality=83,
                             export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                             export_draco_position_quantization=20, export_draco_normal_quantization=10,
                             export_draco_texcoord_quantization=16)
