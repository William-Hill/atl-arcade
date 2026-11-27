# Rigid skates and spinning wheels for a built skater (skater_build.py --skates).
#
# The Tripo mesh fuses the wheels to the plate, so they cannot turn. This step:
#   1. Moves the toe bone weights to the ankle bone. The boot and the plate
#      then move as one rigid part with the ankle.
#   2. Deletes the mesh inside each wheel cylinder from the skates JSON.
#   3. Adds 8 new wheel meshes (a rounded tread and two caps with spokes in
#      vertex colors, so that the spin shows) to the skater mesh.
#   4. Adds 8 bones skate_wheel_<L|R>_<front|rear>_<a|b> under the ankle
#      bones. Each bone points along its axle (the bone +Y axis), and its
#      wheel has weight 1 on it. src/render/skate-wheels.js turns them.
import math

import bmesh
import bpy
from mathutils import Vector

WHEEL_PREFIX = "skate_wheel_"
SEGMENTS = 24
SPOKES = 4
FOOT = {"L": "mixamorig:LeftFoot", "R": "mixamorig:RightFoot"}
TOES = {"L": ("mixamorig:LeftToeBase", "mixamorig:LeftToe_End"), "R": ("mixamorig:RightToeBase", "mixamorig:RightToe_End")}


def skate_frame(arm, side):
    b = arm.data.bones[FOOT[side]]
    head = arm.matrix_world @ b.head_local
    tail = arm.matrix_world @ b.tail_local
    s = Vector((tail.x - head.x, tail.y - head.y, 0)).normalized()
    w = Vector((s.y, -s.x, 0))
    return Vector((head.x, head.y, 0)), s, w


def wheels(arm, cfg):
    # One entry per wheel: name, side, center, axle (unit), radius, width.
    out = []
    for side, foot in cfg["feet"].items():
        origin, s, w = skate_frame(arm, side)
        for axle in ("front", "rear"):
            a = foot[axle]
            for tag, wc in zip(("a", "b"), a["w"]):
                c = origin + s * a["s"] + w * wc + Vector((0, 0, a["z"]))
                out.append({"name": f"{WHEEL_PREFIX}{side}_{axle}_{tag}", "side": side, "center": c, "axle": w, "radius": cfg["radius"], "width": cfg["width"]})
    return out


def rigid_feet(mesh):
    # Moves each toe weight onto the ankle bone of the same foot.
    groups = {g.name: g for g in mesh.vertex_groups}
    moved = 0
    for side in ("L", "R"):
        foot = groups.get(FOOT[side])
        toes = [groups[n] for n in TOES[side] if n in groups]
        if foot is None:
            continue
        for v in mesh.data.vertices:
            extra = 0.0
            for g in v.groups:
                if any(g.group == t.index for t in toes):
                    extra += g.weight
            if extra > 0:
                base = next((g.weight for g in v.groups if g.group == foot.index), 0.0)
                foot.add([v.index], base + extra, "REPLACE")
                for t in toes:
                    t.remove([v.index])
                moved += 1
    return moved


def inside(p, wh, margin):
    # margin: (along the axle, out from the axle), in meters.
    d = p - wh["center"]
    along = d.dot(wh["axle"])
    if abs(along) > wh["width"] / 2 + margin[0]:
        return False
    radial = d - wh["axle"] * along
    return radial.length <= wh["radius"] + margin[1]


def cut_wheels(mesh, ws, margin):
    mw = mesh.matrix_world
    bm = bmesh.new()
    bm.from_mesh(mesh.data)
    doomed = [v for v in bm.verts if any(inside(mw @ v.co, wh, margin) for wh in ws)]
    bmesh.ops.delete(bm, geom=doomed, context="VERTS")
    bm.to_mesh(mesh.data)
    bm.free()
    mesh.data.update()
    return len(doomed)


def base_color_at_wheels(mesh, ws, margin):
    # The mean linear base color of the texture under the old wheels.
    me = mesh.data
    img = None
    for mat in me.materials:
        for link in mat.node_tree.links if mat and mat.use_nodes else []:
            if link.to_socket.name == "Base Color" and link.from_node.type == "TEX_IMAGE":
                img = link.from_node.image
    if img is None:
        return (0.62, 0.42, 0.12)
    w, h = img.size
    px = img.pixels[:]
    uv = me.uv_layers.active.data
    mw = mesh.matrix_world
    acc = [0.0, 0.0, 0.0]
    n = 0
    for poly in me.polygons:
        for li in poly.loop_indices:
            p = mw @ me.vertices[me.loops[li].vertex_index].co
            if not any(inside(p, wh, margin) for wh in ws):
                continue
            u, v = uv[li].uv
            i = (min(h - 1, int(v % 1 * h)) * w + min(w - 1, int(u % 1 * w))) * 4
            for k in range(3):
                acc[k] += px[i + k]
            n += 1
    return tuple(c / n for c in acc) if n else (0.62, 0.42, 0.12)


def wheel_material(color):
    mat = bpy.data.materials.new("skate_wheel")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    attr = nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Col"
    mat.node_tree.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.45
    bsdf.inputs["Metallic"].default_value = 0.0
    mat["wheel_color"] = list(color)
    return mat


def add_wheel_geometry(bm, col, wh, color, mat_index):
    # A rounded tread (4 rings) and two caps that fan to a recessed hub.
    c, ax, r, half = wh["center"], wh["axle"], wh["radius"], wh["width"] / 2
    u = Vector((0, 0, 1))
    v = ax.cross(u).normalized()
    dark = tuple(k * 0.45 for k in color)
    hub = tuple(k * 0.3 for k in color)
    rings = [(-half, r * 0.86), (-half + 0.004, r), (half - 0.004, r), (half, r * 0.86)]
    verts = []
    for along, rad in rings:
        ring = []
        for i in range(SEGMENTS):
            t = 2 * math.pi * i / SEGMENTS
            ring.append(bm.verts.new(c + ax * along + (u * math.cos(t) + v * math.sin(t)) * rad))
        verts.append(ring)
    faces = []
    for a, b in zip(verts, verts[1:]):
        for i in range(SEGMENTS):
            j = (i + 1) % SEGMENTS
            faces.append((bm.faces.new((a[i], a[j], b[j], b[i])), color))
    for ring, sign in ((verts[0], -1), (verts[-1], 1)):
        centre = bm.verts.new(c + ax * (sign * (half - 0.004)))
        for i in range(SEGMENTS):
            j = (i + 1) % SEGMENTS
            spoke = i % (SEGMENTS // SPOKES) == 0
            tri = (ring[i], ring[j], centre) if sign > 0 else (ring[j], ring[i], centre)
            faces.append((bm.faces.new(tri), dark if spoke else color))
    bmesh.ops.recalc_face_normals(bm, faces=[f for f, _ in faces])
    bm.normal_update()
    new_verts = [x for ring in verts for x in ring]
    for f, fc in faces:
        f.material_index = mat_index
        f.smooth = True
        for loop in f.loops:
            loop[col] = (*fc, 1.0)
    # The hub centers get the darkest color.
    for f, _ in faces:
        for loop in f.loops:
            if loop.vert not in new_verts:
                loop[col] = (*hub, 1.0)
    return new_verts + [l.vert for f, _ in faces for l in f.loops if l.vert not in new_verts]


def add_wheels(mesh, ws, color):
    me = mesh.data
    if "Col" not in me.color_attributes:
        attr = me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
        for d in attr.data:
            d.color = (1.0, 1.0, 1.0, 1.0)
    mat = wheel_material(color)
    me.materials.append(mat)
    mat_index = len(me.materials) - 1
    bm = bmesh.new()
    bm.from_mesh(me)
    col = bm.loops.layers.color.get("Col")
    inv = mesh.matrix_world.inverted()
    groups = {}
    for wh in ws:
        local = dict(wh, center=inv @ wh["center"], axle=(inv.to_3x3() @ wh["axle"]).normalized())
        groups[wh["name"]] = add_wheel_geometry(bm, col, local, color, mat_index)
    bm.verts.index_update()
    ids = {name: sorted({v.index for v in vs}) for name, vs in groups.items()}
    bm.to_mesh(me)
    bm.free()
    me.update()
    for name, idx in ids.items():
        g = mesh.vertex_groups.new(name=name)
        g.add(idx, 1.0, "REPLACE")
    return sum(len(i) for i in ids.values())


def add_wheel_bones(arm, ws):
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    inv = arm.matrix_world.inverted()
    eb = arm.data.edit_bones
    for wh in ws:
        b = eb.new(wh["name"])
        b.head = inv @ wh["center"]
        b.tail = inv @ (wh["center"] + wh["axle"] * 0.03)
        b.roll = 0.0
        b.parent = eb[FOOT[wh["side"]]]
        b.use_connect = False
        b.use_deform = True
    bpy.ops.object.mode_set(mode="OBJECT")


def build_skates(arm, mesh, cfg):
    ws = wheels(arm, cfg)
    margin = tuple(cfg.get("cut_margin", (0.004, 0.008)))
    moved = rigid_feet(mesh)
    color = base_color_at_wheels(mesh, ws, margin)
    cut = cut_wheels(mesh, ws, margin)
    added = add_wheels(mesh, ws, color)
    add_wheel_bones(arm, ws)
    print(f"[skates] rigid weights on {moved} vertices, cut {cut} wheel vertices, added {added} vertices in {len(ws)} wheels, color {tuple(round(c, 3) for c in color)}")
    return ws
