"""Derive Eastside roof swatches from USDA NAIP, keeping all pixels off-repo.

python3 scripts/naip-roofs.py /tmp/eastside-roofs.tif > /tmp/roof-colors.json
Needs rasterio 1.5.2, numpy 2.4.4 and OpenCV 4.13.0. Fetch only the Eastside
window on first use. The same file can be processed again without a network.
Use a new path if a crop predates the image-rights check.
"""
import argparse
import base64
import hashlib
import json
import math
from pathlib import Path

import cv2
import numpy as np
import rasterio as rio
from rasterio.warp import transform, transform_bounds
from rasterio.windows import from_bounds

ROOT = Path(__file__).resolve().parents[1]
LEVEL = ROOT / "levels/beltline-eastside"
ITEM = "ga_m_3308414_sw_16_030_20251011"
URL = "https://naipeuwest.blob.core.windows.net/naip/v002/ga/2025/ga_030cm_2025/33084/m_3308414_sw_16_030_20251011.tif"
GSD = 0.3
# This tile's original USDA public-domain statement, TIFF tag 270.
# See docs/sources.md. A changed or missing grant needs review before use.
NOTICE_SHA256 = "634165c4d01b1ff70eb24ba6edcee89300960131e3f0b00af6cc75cd49070b9f"


def check_notice(tags):
    notice = tags.get("TIFFTAG_IMAGEDESCRIPTION", "")
    if (tags.get("TIFFTAG_DOCUMENTNAME") != "Northeast Atlanta SW 3308414"
            or hashlib.sha256(notice.encode()).hexdigest() != NOTICE_SHA256):
        raise ValueError("Check the NAIP tile and its rights notice before sampling")
    return notice


def crop(path):
    if path.resolve().is_relative_to(ROOT):
        raise ValueError("NAIP imagery belongs outside the repository")
    if not path.exists():
        with rio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR"), rio.open(URL) as src:
            notice = check_notice(src.tags())
            bounds = transform_bounds("EPSG:4326", src.crs, -84.370, 33.754, -84.356, 33.775)
            window = from_bounds(*bounds, src.transform).round_offsets().round_lengths()
            pixels = src.read(window=window)
            with rio.open(path, "w", driver="GTiff", height=pixels.shape[1], width=pixels.shape[2],
                          count=4, dtype=pixels.dtype, transform=src.window_transform(window), crs=src.crs) as dest:
                dest.write(pixels)
                dest.update_tags(TIFFTAG_DOCUMENTNAME=src.tags()["TIFFTAG_DOCUMENTNAME"],
                                 TIFFTAG_IMAGEDESCRIPTION=notice)
    with rio.open(path) as src:
        check_notice(src.tags())
        if src.crs.to_epsg() != 26916 or src.res != (GSD, GSD) or src.count != 4:
            raise ValueError("Expected the 30 cm Georgia NAIP RGBIR window in NAD83 / UTM 16N")
        return src.read(), src.transform


def projection(origin, grid):
    # Same local equirectangular coordinates as src/level/geo/projection.js.
    degree = 6371008.8 * math.pi / 180
    east = degree * math.cos(math.radians(origin["lat"]))

    def pixels(x, z):
        lon = origin["lon"] + x / east
        lat = origin["lat"] - z / degree
        u, v = transform("EPSG:4326", "EPSG:26916", lon, lat)
        col, row = ~grid * (np.array(u), np.array(v))
        return np.array([col - 0.5, row - 0.5]).T

    # Fit a local affine transform and check its worst corner residual.
    points = np.array([[x, z, 1] for x in (-600, 0, 600) for z in (-1150, 0, 1150)])
    target = pixels(points[:, 0], points[:, 1])
    matrix = np.linalg.lstsq(points, target, rcond=None)[0]
    if np.max(np.linalg.norm(points @ matrix - target, axis=1)) > 0.5:
        raise ValueError("Projection error exceeds half a pixel")
    return matrix


def project(ring, matrix):
    return np.array(ring) @ matrix[:2] + matrix[2]


def registration(image, rings):
    # Match the mapped perimeter to the strongest image edges over ±9 m.
    # Lidar-confirmed, low roofs minimize parallax and new construction.
    gray = cv2.cvtColor(image[:3].transpose(1, 2, 0), cv2.COLOR_RGB2GRAY)
    gray = cv2.GaussianBlur(gray, (5, 5), 1.2)
    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0)
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1)
    edges = np.minimum(cv2.magnitude(gx, gy), 200)
    perimeter = np.zeros_like(gray)
    cv2.polylines(perimeter, [np.rint(r).astype(np.int32) for r in rings], True, 1)
    y, x = np.nonzero(perimeter)
    valid = (x >= 30) & (y >= 30) & (x < gray.shape[1]-30) & (y < gray.shape[0]-30)
    x, y = x[valid][::3], y[valid][::3]
    if len(x) < 1000:
        raise ValueError("Insufficient registration controls")
    scores = np.array([[edges[y+dy, x+dx].mean() for dx in range(-30, 31)] for dy in range(-30, 31)])
    row, col = np.unravel_index(scores.argmax(), scores.shape)
    shift = np.array([col-30, row-30])
    ratio = float(scores[row, col]) / max(float(np.median(scores)), 1e-6)
    offset = np.linalg.norm(shift) * GSD
    if ratio < 1.1 or offset > 4:
        raise ValueError(f"Unreliable tile registration ({offset:.2f} m, score ratio {ratio:.2f})")
    return shift, {"offsetMeters": round(float(offset), 3), "shiftPixels": shift.tolist(),
                   "edgeSamples": len(x), "peakToMedian": round(ratio, 3)}


def measure(image, rings, canopy, inverse, lidar):
    left, top, width, height = cv2.boundingRect(rings[0])
    if left < 0 or top < 0 or left + width > image.shape[2] or top + height > image.shape[1]:
        return None
    mask = np.zeros((height, width), np.uint8)
    cv2.fillPoly(mask, rings, 1, offset=(-left, -top))
    # Pull away from the walls and holes. A missing or old lidar match
    # calls for a wider inset and more unobscured samples.
    inset = 5 if lidar else 7
    mask = cv2.erode(mask, np.ones((inset*2+1, inset*2+1), np.uint8),
                     borderType=cv2.BORDER_CONSTANT, borderValue=0)
    y, x = np.nonzero(mask)
    if len(x) < 80:
        return None
    x, y = x + left, y + top
    r, g, b, nir = image[:, y, x].astype(np.float32)
    light = 0.299*r + 0.587*g + 0.114*b
    # NIR excess and green foliage catch trees missing from the 2018 grid.
    clear = ((nir-r) < 0.14*(nir+r)) & (g < 1.12*r+6) & (light >= 55) & (light < 250)
    col, row = np.floor(np.stack((x, y, np.ones_like(x)), axis=1) @ inverse).astype(int).T
    valid = (row >= 0) & (col >= 0) & (row < canopy.shape[0]) & (col < canopy.shape[1])
    clear[valid] &= ~canopy[row[valid], col[valid]]
    if clear.sum() < 80:
        return None
    clear &= light >= 0.65 * np.percentile(light[clear], 75)
    fraction = float(clear.mean())
    if clear.sum() < 80 or fraction < (0.25 if lidar else 0.45):
        return None
    rgb = np.stack((r[clear], g[clear], b[clear]), axis=1)
    median = np.median(rgb, axis=0)
    spread = float(np.median(np.abs(rgb - median)))
    if spread > 30:
        return None
    confidence = fraction * (1 - spread/60) * (1 if lidar else 0.8)
    if confidence < 0.25:
        return None
    # Quantize sRGB to 16-code steps before converting to linear vertex colors.
    swatch = np.clip(np.rint(median / 16) * 16, 0, 255).astype(int)
    return "".join(f"{v:02x}" for v in swatch), round(100 * confidence)


def extract(image, grid):
    level = json.loads((LEVEL / "level.json").read_text())
    heights = json.loads((LEVEL / "raw/lidar-heights.json").read_text())["heights"]
    trees = json.loads((LEVEL / "canopy.json").read_text())
    packed = np.frombuffer(base64.b64decode(trees["data"]), dtype=np.uint8)
    canopy = np.unpackbits(packed, bitorder="little", count=trees["rows"]*trees["cols"])
    canopy = canopy.reshape(trees["rows"], trees["cols"]).astype(bool)
    matrix = projection(level["origin"], grid)
    footprints = {b["id"]: [project(r, matrix) for r in [b["outer"], *b.get("holes", [])]]
                  for b in level["buildings"]}
    controls = [rings[0] for key, rings in footprints.items()
                if key in heights and 3 <= heights[key].get("p90", 0) <= 12 and heights[key]["area"] > 90]
    shift, check = registration(image, controls)
    matrix[2] += shift
    inverse = np.linalg.inv(np.column_stack((matrix, [0, 0, 1])))[:, :2]
    inverse[2] -= [trees["x0"], trees["z0"]]
    inverse /= trees["cell"]
    samples = {}
    for key, rings in footprints.items():
        pixels = [np.rint(r + shift).astype(np.int32) for r in rings]
        sample = measure(image, pixels, canopy, inverse, heights.get(key, {}).get("p90"))
        if sample:
            samples[key] = sample
    colors = sorted(set(row[0] for row in samples.values()))
    return {"source": "USDA NAIP", "item": ITEM, "date": "2025-10-11", "registration": check,
            "palette": colors, "roofs": {key: [colors.index(rgb), score] for key, (rgb, score) in samples.items()}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("crop", type=Path)
    print(json.dumps(extract(*crop(parser.parse_args().crop)), separators=(",", ":")))
