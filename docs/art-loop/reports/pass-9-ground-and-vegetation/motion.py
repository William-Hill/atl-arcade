"""Measure moving green edges from the original JPEG samples. No output images."""
import sys
from pathlib import Path
import cv2
import numpy as np

cv2.setNumThreads(2)
flow = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_FAST)
for tier in ("phone", "high"):
    for version in ("before", "after"):
        root = Path(sys.argv[1]) / (version + "-" + tier)
        hits, total, peak = 0, 0, 0
        for stop in (225, 812, 1610):
            colors = [cv2.imread(str(root / f"{stop}-{t}.jpg")) for t in range(180, 300, 2)]
            gray = [cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) for img in colors]
            h, w = gray[0].shape
            grid = np.indices((h, w), dtype=np.float32)[::-1].transpose(1,2,0)
            for i in range(1, len(gray)-1):
                b, g, r = cv2.split(colors[i].astype(np.int16))
                green = (g >= r + 15) & (g >= b + 15)
                deltas = []
                for j in (i-1, i+1):
                    xy = grid + flow.calc(gray[i], gray[j], None)
                    green &= (xy[:,:,0] >= 0) & (xy[:,:,0] < w-1) & (xy[:,:,1] >= 0) & (xy[:,:,1] < h-1)
                    other = cv2.remap(colors[j][:,:,1], xy, None, cv2.INTER_LINEAR)
                    deltas.append(g - other)
                a, b = deltas
                changed = green & (((a > 35) & (b > 35)) | ((a < -35) & (b < -35)))
                count = green.sum()
                n = changed.sum()
                peak = max(peak, n/count)
                hits += n
                total += count
        print(tier, version, f"{100*hits/total:.3f}% peak {100*peak:.3f}%", flush=True)
