"""Learn a shared left/right steering residual from post-IK rolling paths."""
import json
import sys

import numpy as np


def fit(runs):
    inputs, targets = [], []
    for run in runs:
        for i in range(5, len(run) - 2):
            for side, foot in enumerate(run[i]["feet"]):
                if foot["gap"] > 0.005:
                    continue
                # The teacher sees the path through two future frames.
                # The model only gets the causal features at this frame.
                a = run[i - 2]["feet"][side]
                b = run[i + 2]["feet"][side]
                direction = np.arctan2(a["z"] - b["z"], b["x"] - a["x"])
                angle = (direction - foot["yaw"] + np.pi) % (2 * np.pi) - np.pi
                inputs.append(run[i]["inputs"][side])
                targets.append(np.clip(angle, -0.17, 0.17))
    x = np.asarray(inputs)
    # Ridge regression, with a small penalty on correlated history taps.
    return np.linalg.solve(x.T @ x + 0.05 * np.eye(x.shape[1]), x.T @ targets).tolist()


if __name__ == "__main__":
    json.dump(fit(json.load(sys.stdin)), sys.stdout, allow_nan=False)
