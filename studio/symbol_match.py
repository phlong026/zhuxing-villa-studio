"""Retrieve native, axis-aligned 2D symbols without a saved plan or object IDs."""

from functools import lru_cache
import json
from pathlib import Path

import cv2
import numpy as np


STUDIO = Path(__file__).resolve().parent
CELL, INK = 128, 116  # atlas cell width and nominal longest furniture side


def _mask(bgr):
    # Include coloured lines such as flat heating coils on a pale background.
    return cv2.bitwise_not(cv2.inRange(bgr, (206, 206, 206), (255, 255, 255)))


def _patch(image, box):
    x, y, w, h = box
    # A common margin stabilises the descriptor for simple rectangular icons.
    patch = image[y:y+h, x:x+w]
    # OpenCV falls back to asymmetric sampling when INTER_AREA must also
    # enlarge a thin axis. Shrink first, then interpolate the missing rows.
    patch = cv2.resize(patch, (min(w, 24), min(h, 24)), interpolation=cv2.INTER_AREA)
    if min(w, h) < 24:
        patch = cv2.resize(patch, (24, 24), interpolation=cv2.INTER_LINEAR)
    return cv2.copyMakeBorder(patch, 2, 2, 2, 2, cv2.BORDER_CONSTANT, value=(255, 255, 255))


def _describe(patches):
    pixels = np.asarray(patches)
    colors = pixels.mean((1, 2), dtype=np.float32)
    gray = pixels.mean(axis=3, dtype=np.float32)
    contrast = gray[:, 2:-2, 2:-2].std(axis=(1, 2))
    patterns = gray.reshape(len(pixels), -1)
    patterns -= patterns.mean(axis=1, keepdims=True)
    norms = np.linalg.norm(patterns, axis=1, keepdims=True)
    return patterns / np.maximum(norms, 1), colors, contrast


@lru_cache(maxsize=1)
def _index():
    items = json.loads((STUDIO / "catalog.json").read_text(encoding="utf-8"))
    atlas = cv2.imread(str(STUDIO / "catalog-symbols.png"))
    if atlas is None:
        raise ValueError("无法读取内置家具图集，请检查工作台文件是否完整。")
    patches, geometry, ids = [], [], []
    for i, item in enumerate(items):
        row, col = divmod(i, atlas.shape[1] // CELL)
        cell = atlas[row*CELL:(row+1)*CELL, col*CELL:(col+1)*CELL]
        base = max(item["w"], item["d"])
        sizes = (CELL,)
        if min(item["w"], item["d"]) <= .34*base:
            # A 1px rasterisation difference matters on thin objects such as
            # screens and mirrors. Index both even and odd render sizes.
            sizes = [n - offset for n in range(80, 225, 24) for offset in (0, 1)]
        for size in sizes:
            scale = base * CELL / (INK*size)
            tile = cv2.resize(cell, (size, size))
            box = cv2.boundingRect(_mask(tile))
            left, top, w, h = box
            if not w or not h:
                continue
            patch = _patch(tile, box)
            # Save the footprint centre relative to visible ink. A stair arrow
            # or a row of shelves can extend beyond the nominal footprint.
            x, y = size/2-left, size/2-top
            for quarter in range(4):
                patches.append(np.rot90(patch, -quarter))
                ids.append((i, quarter))
                geometry.append((w*scale, h*scale, x/w, y/h))
                x, y, w, h = h-y, x, h, w
    return items, np.asarray(ids), np.asarray(geometry, np.float32), _describe(patches)


def _boxes(image, mm_per_px):
    mask = _mask(image)
    boxes = set()
    # Try isolated contours and two gap sizes for dashed or multipart symbols.
    for margin in (0, 3, 10):
        expanded = cv2.dilate(mask, None, iterations=margin) if margin else mask
        contours, _ = cv2.findContours(expanded, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
        for contour in contours:
            x, y, w, h = cv2.boundingRect(contour)
            w -= 2*margin
            h -= 2*margin
            if (min(w, h) >= 3 and max(w, h) >= 16 and
                    55 <= max(w, h) * mm_per_px <= 12000 and cv2.contourArea(contour) >= w*h*.12):
                boxes.add((x+margin, y+margin, w, h))
    # Bound the work on highly textured or heavily annotated drawings.
    return sorted(boxes, key=lambda b: (-b[2]*b[3], b))[:1600]


def _scores(boxes, patches, mm_per_px, geometry, index):
    patterns, colors, contrast = index
    shapes, means, deviation = _describe(patches)
    correlation = shapes @ patterns.T
    # Penalise mismatched dimensions, colour and missing interior detail.
    # Scores are similarity measures, not estimated probabilities.
    sx = boxes[:, 2, None] * mm_per_px / geometry[:, 0]
    sy = boxes[:, 3, None] * mm_per_px / geometry[:, 1]
    aspect = np.abs(np.log(sx / sy))
    size = np.maximum(np.abs(np.log(sx)), np.abs(np.log(sy)))
    color = sum(abs(means[:, i, None] - colors[:, i]) for i in range(3)) / 3
    detail = np.abs(np.log((deviation[:, None]+1) / (contrast+1)))
    scores = correlation - .16*aspect - .09*size - .006*color - .01*detail
    scores[deviation < 1] = 0
    scores[(size > .7) | (aspect > .5)] = 0
    return scores


def detect_symbols(bgr, mm_per_px):
    """Return pixel centres and local width/depth. Rotation is clockwise."""
    boxes = _boxes(bgr, mm_per_px)
    if not boxes:
        return []
    items, ids, geometry, index = _index()
    hits = []
    for start in range(0, len(boxes), 128):
        batch = boxes[start:start+128]
        patches = [_patch(bgr, box) for box in batch]
        scores = _scores(np.asarray(batch, np.float32), patches, mm_per_px, geometry, index)
        for box, row in zip(batch, scores):
            winner = int(np.argmax(row))
            x, y, w, h = box
            # A dash in a label or a jamb can resemble a narrow wall item.
            # Require stronger evidence when there is little transverse detail.
            threshold = .95 if max(w, h) > 6*min(w, h) else .92
            if row[winner] < threshold:
                continue
            obj, rot = map(int, ids[winner])
            item = items[obj]
            sw, sh, dx, dy = map(float, geometry[winner])
            sx, sy = w / sw, h / sh
            if rot % 2:
                sx, sy = sy, sx
            hit = dict(key=item["key"], cx=x+w*dx, cy=y+h*dy,
                       width=item["w"]*sx, depth=item["d"]*sy, rot=90*rot,
                       score=round(min(1., float(row[winner])), 4))
            # Several keys share exactly the same 2D artwork. Preserve close
            # alternatives so the user can correct the 3D model without moving it.
            similar = np.zeros(len(items), np.float32)
            np.maximum.at(similar, ids[:, 0], row)
            hit["alternatives"] = [items[i]["key"] for i in np.argsort(-similar)[:4]
                                   if i != obj and similar[i] >= row[winner]-.035]
            hits.append((hit, box))

    # Suppress duplicate detections of the same contour and nested details.
    kept = []
    for hit, (x, y, w, h) in sorted(hits, key=lambda pair: -pair[0]["score"]):
        for _, (a, b, c, d) in kept:
            overlap = max(0, min(x+w, a+c)-max(x, a)) * max(0, min(y+h, b+d)-max(y, b))
            if overlap > .65 * min(w*h, c*d):
                break
        else:
            kept.append((hit, (x, y, w, h)))
    return [hit for hit, _ in kept]
