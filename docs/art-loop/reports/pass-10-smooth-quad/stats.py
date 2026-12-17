"""From repo root, python3 -B stats.py <run directory>."""
import hashlib
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path.cwd() / "scripts/blender"))
import joint_gate

limits = joint_gate.load_limits()
out = Path(sys.argv[1])
axes = np.array([[0,0,-1],[-1,0,0],[0,1,0]])  # game to Blender left, back, up
joints = ["LeftFoot","RightFoot","LeftUpLeg","RightUpLeg","Hips","LeftArm","RightArm","Spine2"]


def matrix(q):
    x,y,z,w = np.array(q).T
    rows = [[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)],
            [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
            [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]]
    return axes @ np.moveaxis(rows, -1, 0)


def summarize(data, case):
    bpm, step = case["bpm"], case["step"]
    frames = case["frames"]
    held = [f for f in frames if step <= f["tick"] < 5*step]
    assert all(f["clip"] == "dance_smoothquad" and f["weight"] == 1 for f in held)
    assert frames[35]["clip"] in (["push","push_relaxed"] if case["push"] else ["coast"])
    assert frames[-1]["clip"] == "coast"
    assert all(f["turn"] == 0 for f in held)
    awards = [[f["tick"],f["points"]] for f in frames if f.get("points")]
    assert awards == [[i*step,150] for i in range(1,6)]
    result = dict(bpm=bpm, entry=frames[35]["clip"], awards=awards)
    rest = {k:matrix([v])[0] for k,v in data["rest"].items() if k in limits["joints"]}
    parent = {k:v for k,v in data["parents"].items() if v in rest}
    for part, window in [("in",frames[36:36+step]),("hold",held),("out",frames[-40:])]:
        feet = np.array([f["feet"] for f in window])
        rot = {k:matrix([f["rot"][k] for f in window]) for k in rest}
        gate = joint_gate.evaluate_clip(limits,dict(rot=rot,rest=rest,parent=parent,
            skate_z={name:feet[:,i,0] for i,name in enumerate(["Left","Right"])}))
        gap = feet[:,:,0]*1000
        center = feet[:,:,3:] - np.array([f["pos"] for f in window])[:,None,:]
        delta = np.diff(feet[:,:,3:],axis=0)
        yaw = np.deg2rad(feet[1:,:,1])
        lateral = delta[:,:,0]*np.sin(yaw)+delta[:,:,2]*np.cos(yaw)
        result[part] = dict(supportMm=[gap.min(),gap.min(axis=1).max()], highMm=gap.max(),
            yaw=np.abs(feet[:,:,1]).max(), pitch=np.abs(feet[:,:,2]).max(),
            slipRms=np.sqrt(np.mean(lateral**2))*60,
            ankleStepMm=1000*np.linalg.norm(np.diff(center,axis=0),axis=2).max(),
            worst=gate["worst"],fails=[[f["name"],f["value"],f["frame"]] for f in gate["fail"]])
        if part != "hold":
            continue
        result["hipRangeMm"] = np.ptp([f["hip"] for f in window])*1000
        result["widthMm"] = (center[:,1,2]-center[:,0,2]).min()*1000
        # The mixer advances one tick on entry. Include the adjacent
        # intervals around every wrap, including nonintegral frame times.
        ticks = np.array([f["tick"]+1 for f in window])
        period = data["duration"]*3600/bpm
        side = (ticks+period/2)%period-period/2
        near = np.abs(side) <= 1.001
        # Leftward axis of a neutral boot, transformed to Blender space.
        def bank(j):
            return np.degrees(np.arcsin((rot[j] @ rest[j].T)[:,2,0]))
        result["roll"] = max(np.abs(bank(j)).max() for j in joints[:2])
        result["shoulder"] = np.ptp(bank("Spine2"))
        # Phase of the fundamental over four award windows.
        phase = np.pi * ticks * bpm / 3600
        basis = np.array([np.ones(len(ticks)),np.cos(phase),np.sin(phase)]).T
        def peak(signal):
            _,x,y = np.linalg.lstsq(basis,signal,rcond=None)[0]
            return np.arctan2(y,x) / np.pi
        result["shoulderLagBeats"] = peak(bank("Spine2")) - peak([f["hip"] for f in window])
        result["wraps"] = [[f["tick"], *np.ravel(feet[i,:,:3]).tolist()]
                           for i,f in enumerate(window) if near[i]]
        result["angular"] = {}
        for j in joints:
            r = rot[j]
            parent_rot = rot.get(parent.get(j))
            if parent_rot is not None:
                r = parent_rot.transpose(0,2,1) @ r
            speeds = joint_gate.step_angles(r)*60
            seam = near[1:] | near[:-1]
            result["angular"][j] = [speeds[seam].max(),speeds.max()]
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
    record = dict(otherClips=data["controls"], duration=data["duration"],
        worstKey=data["keys"][0], keys=[v for v in data["keys"] if v[0] in joints],
        cases=[summarize(data,c) for c in data["cases"]])
    ride = out / (name+".json")
    if ride.exists():
        r = json.loads(ride.read_text())
        record["ride"] = {k:r[k] for k in ["query","viewport","ready","gpu","small","stats","clips","errors","dt"]}
        record["ride"]["pathAndScore"] = hashlib.sha256(json.dumps([f[:6] for f in r["trace"]]).encode()).hexdigest()
    report[name] = rounded(record)
    a = report[name]["cases"][2]
    print(name, report[name]["worstKey"], a["hold"], a["hipRangeMm"], a["widthMm"])
(out/"results.json").write_text(json.dumps(report,allow_nan=False,separators=(",",":"))+"\n")
