"""Apply the repository's joint, flip and anatomy checks to the live mixer."""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "blender"))
import joint_gate
import skater_joint_limits as anatomy

data = json.load(sys.stdin)
limits = joint_gate.load_limits()
names = data["names"]
parents = dict(zip(names, data["parents"]))

def unpack(a):
    return ({k: v[..., :9].reshape(*v.shape[:-1], 3, 3) for k,v in zip(names,a)},
            {k: v[..., 9:] for k,v in zip(names,a)})

rest, rest_pos = unpack(np.array(data["rest"]))

def check(rows):
    rot, pos = unpack(np.array([row["pose"] for row in rows]).transpose(1,0,2))
    height = {k: [r["gaps"][i] for r in rows] for i,k in enumerate(("Left","Right"))}
    result = joint_gate.evaluate_clip(limits, dict(rot=rot, rest=rest, parent=parents, skate_z=height))
    result["anatomy"] = anatomy.evaluate(anatomy.measure(pos,rot,rest_pos,rest))
    return result

print(json.dumps([dict(bpm=s["bpm"], approach=s["approach"],
    steady=check([r for r in s["poses"] if s["seam"] <= r["t"] < s["end"]]),
    complete=check(s["poses"])) for s in data["samples"]]))
