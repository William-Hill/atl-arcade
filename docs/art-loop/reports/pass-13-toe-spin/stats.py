"""Run with python3 -B from the project root. Input is one audit directory."""
import hashlib
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path.cwd() / "scripts/blender"))
import joint_gate

limits = joint_gate.load_limits()
out = Path(sys.argv[1])


def matrix(q):
    # Game to Blender left, back, up, as in pass 10.
    axes = np.array([[0,0,-1],[-1,0,0],[0,1,0]])
    x,y,z,w = np.array(q).T
    rows = [[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)],
            [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
            [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]]
    return axes @ np.moveaxis(rows, -1, 0)


def summarize(data, case):
    step, cut = case["step"], case["cut"]
    frames = case["frames"]
    assert frames[35]["clip"] == ("push" if case["push"] else "coast")
    assert frames[-1]["clip"] == "coast"
    awards = [[f["tick"],f["points"]] for f in frames if f.get("points")]
    assert awards == ([] if case["interrupt"] else [[i*step,160] for i in range(1,4)])
    result = dict(bpm=case["bpm"], fromClip=frames[35]["clip"], cut=cut, awards=awards)
    frames = frames[35:]
    deg = np.degrees(np.unwrap([f["turn"] for f in frames]))
    result["turns"] = np.diff(deg[1:cut+2:step]).tolist()
    result["endFacing"] = frames[-1]["turn"]*180/np.pi
    result["releaseFacing"] = np.degrees(frames[cut+1]["turn"]) % 360
    result["peakDeg"] = abs(np.diff(deg)).max()
    rest = {k:matrix([v])[0] for k,v in data["rest"].items() if k in limits["joints"]}
    parent = {k:v for k,v in data["parents"].items() if v in rest}
    rot = {k:matrix([f["rot"][k] for f in frames]) for k in rest}
    left = np.array([min(f["front"], f["rear"]) for f in frames])
    right = np.array([f["free"] for f in frames])
    gate = joint_gate.evaluate_clip(limits,dict(rot=rot,rest=rest,parent=parent,
        skate_z={"Left":left, "Right":right}))
    result["fails"] = [[f["name"],f["value"],f["frame"]-1] for f in gate["fail"]]
    result["worst"] = gate["worst"]
    result["lastSpinWeightTick"] = max(f["tick"] for f in frames if f["weight"] > 0)
    result["returnTick"] = next(f["tick"] for f in frames if f["tick"] >= cut and abs(f["turn"]) < 1e-5)
    result["minAirMm"] = min([1000*min(f["front"], f["rear"], f["free"]) for f in frames if not f["ground"]],default=None)
    # Screen through the transition separately so a later peak on the
    # same joint cannot hide an earlier failure. Include 30 Hz steps too.
    n = result["lastSpinWeightTick"] + 3
    result["spinFails"] = []
    for stride in (1, 2):
        gate = joint_gate.evaluate_clip(limits, dict(
            rot={k:v[:n:stride] for k,v in rot.items()}, rest=rest, parent=parent,
            skate_z={"Left":left[:n:stride], "Right":right[:n:stride]}))
        result["spinFails"].extend([[60//stride, f["name"], f["value"], f["frame"]*stride-1] for f in gate["fail"]])
    ground = np.array([f["ground"] for f in frames])
    gap = 1000*np.minimum(left,right)[ground]
    result["supportMm"] = [gap.min(),gap.max()]
    joints = np.array([f["joints"] for f in frames])
    delta = np.linalg.norm(np.diff(joints,axis=0),axis=2)*1000
    for part,a,b in [("entry",0,min(cut,step)),("hold",step,cut),("exit",cut,len(delta))]:
        if a>=b:
            continue
        result[part] = dict(ankleStepMm=delta[a:b,1:3].max(),wristStepMm=delta[a:b,3:].max())
        if part == "exit":
            continue
        window = frames[a+1:b+1]
        pivot = np.array([f["pivot"] for f in window])*1000
        hands = joints[a+1:b+1,3:5,:]
        span_mm = np.linalg.norm(hands[:,0]-hands[:,1],axis=1)*1000
        result[part]["handSpanMm"] = [span_mm.min(),span_mm.max()]
        hips = joints[a+1:b+1,0,:][:,[0,2]]*1000
        def span(key):
            values = [1000*f[key] for f in window if f[key] is not None]
            return [min(values),max(values)] if values else None
        result[part].update(pivotRadiusMm=np.linalg.norm(pivot,axis=1).max(),
            pivotTravelMm=np.linalg.norm(pivot[:,None,:]-pivot,axis=2).max(),
            pelvisMm=np.linalg.norm(hips-pivot,axis=1).max(),
            freeMm=span("free"),frontMm=span("front"),rearMm=span("rear"),stopMm=span("stop"))
    return result


def rounded(x):
    if isinstance(x, dict):
        return {k:rounded(v) for k,v in x.items()}
    if isinstance(x, list):
        return [rounded(v) for v in x]
    return round(float(x),4) if isinstance(x, (float,np.floating)) else x


report = {}
for path in sorted(out.glob("*-audit.json")):
    name = path.stem.removesuffix("-audit")
    data = json.loads(path.read_text())
    record = dict(otherClips=data["controls"], cases=[summarize(data,c) for c in data["cases"]])
    ride = out / (name+".json")
    if ride.exists():
        r = json.loads(ride.read_text())
        record["ride"] = {k:r[k] for k in ["query","viewport","ready","gpu","small","stats","clips","errors","dt"]}
        trace = r["trace"]
        record["ride"]["pathAndScore"] = hashlib.sha256(json.dumps([f[:6]+[f[9]] for f in trace]).encode()).hexdigest()
        record["ride"]["awards"] = [[f[0],f[9]] for f in trace if f[9]]
    report[name] = rounded(record)
    cases = report[name]["cases"]
    print(name, cases[0]["hold"],"faults",sorted(set(f[0] for c in cases for f in c["fails"])),
          "support",max(abs(v) for c in cases for v in c["supportMm"]))
(out/"results.json").write_text(json.dumps(report,allow_nan=False,separators=(",",":"))+"\n")
