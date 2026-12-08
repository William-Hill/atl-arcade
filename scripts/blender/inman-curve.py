"""Bake the photo-referenced Inman Village Curve and adjacent trail."""

import json
import math
from pathlib import Path
from random import Random
from runpy import run_path
from subprocess import check_output

from mathutils import Vector


montag = run_path(str(Path(__file__).with_name("montag-access.py")))
kit = montag["kit"]
ROOT = kit["ROOT"]
material = kit["material"]
scan = montag["scan"]
RNG = Random(3518)


def paving(meshes, data):
    tint = kit["tint_surface"]
    concrete = scan("Trail_Curve slab concrete PBR", "concrete", "BFBDB2", 0.49, 0.47)
    asphalt = scan("Trail_Curve street asphalt PBR", "asphalt", "77746D", 0.84, 0.66)
    walk = scan("Trail_Curve sidewalk concrete PBR", "concrete", "C1BEB3", 0.56, 0.57)
    court = scan("Trail_Curve warm courtyard walk PBR", "concrete", "CAC0A8", 0.61, 0.59)
    gravel = scan("Trail_Curve aggregate edge PBR", "trail", "8B8276", 0.73, 0.62)
    grass = scan("Trail_Curve planted earth PBR", "grass", "73814E", 0.78, 0.46)
    kit["surface_alpha"](grass)
    seam = material("Trail_Curve scoring", "81796D", 0.96)
    tint(meshes,seam,data["seams"],grain=0.75,variation=0.04)
    tint(meshes,seam,data["sawcut"],grain=1.2,variation=0.10)
    for i, slab in enumerate(data["slabs"]):
        tint(meshes,concrete,slab,grain=0.74,variation=0.085,pour=0.019*(1+math.sin(i*3.4)))
    for key, mat, scale in [("streets",asphalt,0.64),("sidewalks",walk,0.85),("ramps",walk,0.85),
                            ("courtLeads",court,0.89),("shoulder",gravel,1.13),("verge",grass,0.58)]:
        for shape in data[key]:
            tint(meshes,mat,shape,grain=scale,variation=0.12)
    tint(meshes,court,data["courtWalk"],grain=0.89,variation=0.10)


def townhomes(meshes,data):
    brick_dir = ROOT / "assets/landmarks/textures/brick"
    trim_dir = ROOT / "assets/landmarks/textures/trim"
    brick = scan("Inman Curve mottled pale brick PBR",brick_dir,"B49B84",0.66,0.66)
    sill = scan("Inman Curve warm red brick detail PBR",brick_dir,"A27C64",0.60,0.64)
    trim = scan("Inman Curve limestone surrounds PBR",trim_dir,"DDD7C6",0.53,0.46)
    roof = scan("Inman Curve flat white roof PBR","concrete","C6C5BE",0.49,0.49)
    coping = material("Inman Curve painted cornice PBR","E3E0D3",0.64)
    iron = material("Inman Curve black iron PBR","3D4138",0.54,metal=0.35)
    door = material("Inman Curve painted doors PBR","3E4A43",0.58)
    brass = material("Inman Curve door pulls PBR","AC9366",0.42,metal=0.36)
    glazing = [material(f"Inman Curve window glass {i} PBR",c,0.29+i*0.054,metal=0.21)
               for i,c in enumerate(("48625C","647C71","697575","829083"))]
    hedge = [material(f"Inman Curve courtyard leaves {i} PBR",c,0.81)
             for i,c in enumerate(("4F6440","67794A","7E9055"))]

    shell=data["shell"]
    corners=shell["points"]
    edges=list(zip(corners,corners[1:]+corners[:1]))
    base,low,top=(shell[key] for key in ("base","foot","top"))
    for a,b in edges:
        frame,width=kit["wall_frame"](a,b)
        meshes.box(brick,frame,width/2,(low+top)/2,-0.02,width+0.055,top-low,0.28)
        for y,h,d,deep,mat in [(base+0.93,0.12,0.152,0.22,sill),(base+4.28,0.115,0.14,0.22,sill),
                               (top-0.33,0.34,0.19,0.45,coping),(top-0.052,0.097,0.22,0.52,trim)]:
            meshes.box(mat,frame,width/2,y,d,width+0.12,h,deep)
    sign=sum(a[0]*b[1]-b[0]*a[1] for a,b in edges)
    ring=corners[::-1] if sign>0 else corners
    meshes.face(roof,[(x,top-0.09,z) for x,z in ring],[(x*0.58,z*0.58) for x,z in ring])

    for side, facade in enumerate(data["facade"]):
        for i,bay in enumerate(facade["entries"]):
            x,z=bay["point"]
            dx,dz=bay["direction"]
            frame,_=kit["wall_frame"]((x,z),(x+dx,z+dz))
            bay_width=bay["width"]
            porch_y=base+1.15 if side==0 else base+0.64
            for k in range(5):
                s=((k+0.5)/5-0.5)*bay_width
                meshes.box(coping,frame,s,top-0.66,0.31,0.14,0.36,0.24)
            meshes.box(sill,frame,0,base+0.25,0.12,bay_width*0.77,0.46,0.14)
            w=0.87 if side==0 else 1.01
            for floor, y in enumerate((base+2.53,base+5.63,base+8.91)):
                for j,s in enumerate((-1.67,0,1.67)):
                    if floor==0 and j==1:
                        continue
                    h=1.88 if floor<2 else 1.69
                    montag["opening"](meshes,frame,s,y,0.22,w,h,trim,iron,glazing[(i+j+floor)%len(glazing)])
            meshes.box(trim,frame,0,porch_y+1.10,0.20,1.12,2.27,0.16)
            meshes.box(door,frame,0,porch_y+1.05,0.295,0.92,2.10,0.044)
            meshes.box(glazing[i%len(glazing)],frame,0,porch_y+1.69,0.325,0.66,0.52,0.025)
            meshes.box(brass,frame,0.32,porch_y+1.02,0.354,0.049,0.17,0.058)
            meshes.box(trim,frame,0,porch_y+2.35,0.22,1.48,0.19,0.44)
            meshes.box(coping,frame,0,porch_y+2.49,0.25,1.63,0.12,0.53)
            if side==0:
                stoop(meshes,frame,porch_y,bay["ground"],sill,trim,iron)
                for n in (-2.10,2.13):
                    foot=Vector(frame(n,bay["ground"],1.03))
                    # Low planting defines each doorway without filling the path.
                    kit["leaf_spray"](meshes,foot+Vector((0,0.26,0)),0.42,0.22,hedge,RNG,count=17)
            else:
                meshes.box(trim,frame,0,porch_y-0.04,0.44,1.20,0.16,0.75)


def stoop(meshes,frame,y,ground,brick,trim,iron):
    ground=min(y-0.26,ground)
    rises=max(3,math.ceil((y-ground)/0.178))
    run=min(2.18,rises*0.263)
    meshes.box(brick,frame,0,(ground+y)/2,0.39,1.58,y-ground,0.67)
    for i in range(rises):
        tread=y-(y-ground)*i/rises
        depth=0.72+(i+0.5)*run/rises
        meshes.box(brick,frame,0,(ground+tread)/2,depth,1.54,tread-ground,run/rises+0.006)
        meshes.box(trim,frame,0,tread-0.018,depth,1.59,0.068,run/rises+0.025)
    for s in (-0.76,0.76):
        top=Vector(frame(s,y+0.91,0.69))
        bottom=Vector(frame(s,ground+0.92,0.71+run))
        meshes.bar(iron,top,bottom,0.041)
        for j in range(rises*2+1):
            p=top.lerp(bottom,j/(rises*2))
            meshes.bar(iron,p-Vector((0,0.88,0)),p,0.021)


def landscape(meshes,data):
    bark,twig,leaves,pale=kit["tree_materials"]()
    for mat in leaves:
        mat.node_tree.nodes.get("Principled BSDF").inputs["Emission Strength"].default_value=0.032
    for tree in data["trees"]:
        kit["landscape_tree"](meshes,tree,bark,twig,leaves,pale,RNG,density=21)
    grass=[material(f"Trail_Curve understory grass {i} PBR",c,0.89,emission=0.032)
           for i,c in enumerate(("5B733D","718446","81904F","566A3D"))]
    seeds=material("Trail_Curve seed heads PBR","AB9E64",0.90,emission=0.031)
    kit["blade_drifts"](meshes,data["grass"],grass,seeds)
    for x,y,z,size in data["shrubs"]:
        root=Vector((x,y,z))
        for i in range(4):
            angle=i*2.39996+x
            tip=root+Vector((math.cos(angle)*0.41,RNG.uniform(0.22,0.70),math.sin(angle)*0.41))*size
            kit["tapered_branch"](meshes,twig,root,tip,0.019,0.004)
            kit["leaf_spray"](meshes,tip,0.24*size,0.19*size,leaves,RNG,count=16)


def furniture(meshes, data):
    wood=scan("Landscape_Furniture_Curve oiled slats PBR","trail","8B6B49",0.43,0.35)
    iron=material("Landscape_Furniture_Curve powder coat PBR","405147",0.56,metal=0.51)
    dark=material("Landscape_Furniture_Curve bin liner PBR","2E3530",0.77)
    for p in data["furniture"]:
        x,y,z,yaw=(p[k] for k in ("x","y","z","yaw"))
        def frame(s,h,n):
            return (x+s*math.cos(yaw)+n*math.sin(yaw),y+h,z-s*math.sin(yaw)+n*math.cos(yaw))
        if p["kind"]=="bench":
            for n in (-0.18,-0.06,0.06,0.18):
                meshes.box(wood,frame,0,0.45,n,1.80,0.050,0.088)
            for h,n in ((0.60,-0.24),(0.73,-0.262),(0.86,-0.278)):
                meshes.box(wood,frame,0,h,n,1.80,0.084,0.058)
            for s in (-0.80,0.80):
                meshes.bar(iron,frame(s,0.02,0.175),frame(s,0.44,0.175),0.061)
                meshes.bar(iron,frame(s,0.02,-0.18),frame(s,0.915,-0.295),0.059)
                meshes.bar(iron,frame(s,0.665,-0.263),frame(s,0.665,0.18),0.038)
                meshes.bar(iron,frame(s,0.442,0.18),frame(s,0.665,0.18),0.031)
                meshes.bar(iron,frame(s,0.41,-0.257),frame(s,0.41,0.23),0.05)
        else:
            center=Vector((x,y,z))
            up=Vector((0,1,0))
            def point(i,r,h,div=16):
                angle=i*math.tau/div
                return center+Vector((r*math.cos(angle),h,r*math.sin(angle)))
            for j in range(16):
                a,b=point(j,0.277,0.08),point(j+1,0.277,0.08)
                c,d=point(j+1,0.284,0.955),point(j,0.284,0.955)
                meshes.face(dark,[b,a,d,c],[(0,0),(1,0),(1,1),(0,1)])
                for h in (0.12,0.965,1.0):
                    meshes.bar(iron,point(j,0.315,h),point(j+1,0.315,h),0.039)
            for j in range(24):
                a=point(j,0.302,0.125,24)
                meshes.bar(iron,a,a+up*0.84,0.028)


if __name__=="__main__":
    data=json.loads(check_output(["node","scripts/inman-curve-geometry.mjs"],cwd=ROOT))
    kit["clear_objects"]()
    meshes=kit["Meshes"]()
    paving(meshes,data)
    townhomes(meshes,data)
    montag["fence"](meshes,data)
    landscape(meshes,data)
    furniture(meshes,data)
    kit["export_glb"](meshes,ROOT/"assets/landmarks/inman-curve/inman-curve-pbr.glb")
