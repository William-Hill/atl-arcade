"""Distil an offline wrist-height solve into one shared elbow correction."""
import json
import sys

import numpy as np


def fit(poses):
    # Train on the accent, then fade the learned bend with the pose at runtime.
    x = np.asarray(poses)
    _, forward, up, head, lift = x.T
    angles = np.linspace(0, 0.85, 86)
    bend = lift[:, None] * angles
    wrist = forward[:, None] * np.sin(bend) + up[:, None] * np.cos(bend)
    # Aim 10 cm above the head joint. Prefer less bend for similar heights.
    loss = np.abs(wrist - head[:, None] - 0.10)
    targets = angles[loss.argmin(axis=1)]
    # First pick the best constant bend. Learn only the remaining error.
    fixed = angles[loss.mean(axis=0).argmin()]
    weights = np.linalg.solve(x.T @ x + 0.01 * np.eye(x.shape[1]), x.T @ (targets - fixed))
    return {"weights": weights.tolist(), "fixed": fixed, "samples": len(x)}


if __name__ == "__main__":
    json.dump(fit(json.load(sys.stdin)), sys.stdout, allow_nan=False)
