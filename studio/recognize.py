"""Turn an upright floor-plan raster into one editable HouseSpec, in local files."""
import argparse
from dataclasses import dataclass, field
import json
from pathlib import Path
import subprocess
import sys
import tempfile

import cv2
import numpy as np
from PIL import Image


ANALYZER = Path(__file__).resolve().parents[1] / "scripts" / "analyze.py"
NO_PLAN = "未识别到有效墙体，请裁出单层户型图，尽量保留清晰的横竖墙线。"


@dataclass
class Strip:
    axis: int  # 0 horizontal, 1 vertical
    center: float
    start: float
    end: float
    thickness: float
    openings: list = field(default_factory=list)


def wall_mask(path, work, width, gray):
    """Reuse the upstream ink clustering, keeping pale furniture out of the mask.

    For line drawings, join the two edges of a wall *before* analyze.py
    removes individual thin strokes as text. Pixel coordinates stay unchanged.
    """
    ink = (gray < 165).astype(np.uint8)
    thick = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    if not ink.any() or ink.mean() > .65:
        raise ValueError(NO_PLAN)
    drawing = path
    outlined = thick.sum() < ink.sum() * .3
    if outlined:
        max_gap = 2 * round(gray.shape[1] * 170 / (width or 12000)) + 1
        length = max(9, 2 * max_gap + 1)
        mask = np.zeros_like(ink)
        for plane in (ink, ink.T):
            strokes = cv2.morphologyEx(plane, cv2.MORPH_OPEN, np.ones((1, length), np.uint8))
            bands = cv2.morphologyEx(strokes, cv2.MORPH_CLOSE, np.ones((max_gap, 1), np.uint8))
            # A third parallel stroke inside two thin outlines indicates glazing.
            edges = strokes & ~np.pad(strokes[:-1], ((1, 0), (0, 0)))
            counts = cv2.boxFilter(edges, cv2.CV_16U, (1, max_gap), normalize=False)
            glass = cv2.dilate((counts >= 3).astype(np.uint8), np.ones((max_gap, 1), np.uint8))
            bands[glass > 0] = 0
            mask |= bands if plane is ink else bands.T
        if cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)).sum() < ink.sum() * .2:
            mask = cv2.dilate(mask, np.ones((3, 3), np.uint8))
        drawing = work / "filled.png"
        Image.fromarray(255 - mask * 255).save(drawing)
    proc = subprocess.run(
        [sys.executable, str(ANALYZER), str(drawing), "--total-width", str(width or 12000),
         "--no-light-walls", "--out", str(work)], capture_output=True, timeout=16)
    if proc.returncode:
        raise ValueError(NO_PLAN)
    analysis = json.loads((work / "analysis.json").read_text())
    mask = cv2.imread(str(work / "mask.png"), 0)
    # The upstream component filter drops short detached L corners and
    # piers. Only recover narrow strokes on an existing axis within the plan.
    if not outlined:
        x0, y0, x1, y1 = analysis["outline_px"]
        with Image.open(drawing) as raster:
            neutral = np.ptp(np.asarray(raster.convert("RGB")), axis=2) < 22
        thick[~neutral] = 0
        roi = np.s_[y0:y1, x0:x1]
        anchors = list(strips(mask[roi], max(9, (x1 - x0) // 24)))
        for bar in strips(thick[roi], max(7, (x1 - x0) // 75)):
            if not any(w.axis == bar.axis and abs(w.center - bar.center) <= 1.5 and
                       .65 * w.thickness <= bar.thickness <= 1.45 * w.thickness for w in anchors):
                continue
            plane = mask[roi].T if bar.axis else mask[roi]
            row = int(bar.center - bar.thickness / 2)
            plane[row:row+bar.thickness, bar.start:bar.end] = 255
    return mask, analysis["outline_px"], outlined


def strips(mask, length):
    """Measure both directions independently so a T junction retains both centre lines."""
    kernel = np.ones((1, int(length) | 1), np.uint8)
    for axis, plane in enumerate((mask, mask.T)):
        # Treat the exterior as empty even if the upload is cropped flush.
        bars = cv2.morphologyEx(plane, cv2.MORPH_OPEN, kernel, borderValue=0)
        _, _, boxes, _ = cv2.connectedComponentsWithStats(bars, connectivity=4)
        for x, y, w, h, area in boxes[1:].tolist():
            if w >= 1.15 * h and h >= 2 and area > .55 * w * h:
                yield Strip(axis, y + h/2, x, x + w, h)


def opening_tracks(gray, wall, start, end):
    """Check for contrasting parallel strokes spanning the interior of a gap."""
    plane = gray.T if wall.axis else gray
    y = int(wall.center)
    radius = max(3, round(wall.thickness * .65))
    pad = round((end - start) * .12)
    band = plane[max(y - radius, 0):y + radius + 1, int(start) + pad:int(end) - pad]
    if band.shape[1] < 3:
        return False, False
    profile = np.median(band, axis=1)
    dark = profile < min(224, profile.max() - 18)
    lines = np.count_nonzero(dark & ~np.r_[False, dark[:-1]])
    if lines < 2 or (lines == 2 and dark[0] and dark[-1]):
        return False, False
    # Fixed glazing keeps the same profile. A sliding panel changes to a
    # different track between the outer thirds and the middle of the span.
    margin = max(1, radius // 3)
    before, middle, after = (np.median(section, axis=1)
                             for section in np.array_split(band[margin:-margin], 3, axis=1))
    delta = middle - (before + after) / 2
    staggered = delta.size and delta.min() < -22 and delta.max() > 22
    return True, staggered


def gap_evidence(gray, wall, start, end):
    """A room label can fade a wall to light grey. Look for the filled band,
    or for a dashed centreline representing an open passage.
    """
    plane = gray.T if wall.axis else gray
    x, y = round(wall.center), round(wall.thickness)
    patch = plane[max(0, x-y):x+y+1, round(start):round(end)]
    if not patch.size or patch.shape[0] < 2*y:
        return None
    r = max(1, y//3)
    core = np.median(patch[y-r:y+r+1], axis=0)
    margin = np.minimum(np.median(patch[:r], axis=0), np.median(patch[-r:], axis=0))
    if ((margin - core > 15) & (core < 230)).mean() >= .65:
        if np.median(core) < 190 and np.ptp(core) > 22:
            return "sliding"
        return "solid"
    dashed = np.min(patch[y-1:y+2], axis=0) < 200
    if (dashed & ~np.r_[False, dashed[:-1]]).sum() >= 4 and .25 < dashed.mean() < .85:
        return "hole"
    return None


def bridge(wall, start, end, gray, scale, require_symbol, exterior, *, extend=False):
    """Join only plausible gaps. Never extend a free end across blank space."""
    span = (end - start) * scale
    if span < 330:
        return not require_symbol
    if span > 6500:
        return False
    lined, staggered = opening_tracks(gray, wall, start, end)
    evidence = None if lined or extend else gap_evidence(gray, wall, start, end)
    if evidence == "solid":
        return True
    if evidence in ("hole", "sliding"):
        kind = evidence
    elif not lined and (require_symbol or span > 2050):
        return False
    elif staggered and span >= 1400:
        kind = "sliding"
    elif lined and (exterior or span > 1100):
        kind = "window"
    else:
        kind = "door" if span < 1400 else "sliding"
    wall.openings.append((start, end, kind))
    return True


def connect(parts, gray, scale, bounds):
    def exterior(w):
        i = 1 - w.axis
        return min(w.center - bounds[i], bounds[i+2] - w.center) <= w.thickness

    def crosses(w):
        return [other for other in parts if w.axis != other.axis and
                other.start - w.thickness <= w.center <= other.end + w.thickness]

    def at_junction(w, x):
        return any(abs(other.center - x) <= other.thickness * .7 + 2 for other in crosses(w))

    # Match collinear fragments in coordinate order, not in order of brightness.
    joined = []
    for part in sorted(parts, key=lambda p: p.start):
        aligned = (w for w in joined if w.axis == part.axis and
                   abs(w.center - part.center) <= max(1.5, .35 * min(w.thickness, part.thickness)))
        prev = max(aligned, key=lambda w: w.end, default=None)
        if prev is not None:
            blocked = any(prev.end + 2 < c.center < part.start - 2 for c in crosses(prev))
            enclosed = at_junction(prev, prev.end) and at_junction(part, part.start)
            if bridge(prev, prev.end, part.start, gray, scale, enclosed or blocked, exterior(prev)):
                prev.end = max(prev.end, part.end)
                continue
        joined.append(part)

    # Snap to the perpendicular centre line. A visible opening can also
    # terminate directly at a perpendicular wall without another solid stub.
    parts = joined
    for w in joined:
        for side in (-1, 1):
            x = w.start if side == -1 else w.end
            choices = [c for c in crosses(w) if side * (c.center - x) >= -.7 * c.thickness - 2]
            if not choices:
                continue
            nearest = min(choices, key=lambda c: abs(c.center - x))
            close = abs(x - nearest.center) <= nearest.thickness * .75 + 2
            snap = nearest.center if close else x
            # A wall may continue through a T corner directly into a door
            # or window. Require parallel strokes all the way to the far jamb.
            far = [c for c in choices if side * (c.center - snap) > 0]
            if far:
                c = min(far, key=lambda c: abs(c.center - snap))
                near_edge = snap + side * nearest.thickness / 2 if close else snap
                a, b = sorted((near_edge, c.center - side * c.thickness/2))
                if (w.end - w.start) * scale > 800 and bridge(w, a, b, gray, scale, True, exterior(w), extend=True):
                    snap = c.center
            if side == -1:
                w.start = snap
            else:
                w.end = snap
    # A newly extended jamb can provide a missing corner for an earlier
    # segment. Finish snap-only, without making another pass of gap guesses.
    for w in joined:
        for name in ("start", "end"):
            x = getattr(w, name)
            candidates = [c.center for c in crosses(w) if abs(c.center - x) <= c.thickness * .75 + 2]
            if candidates:
                setattr(w, name, min(candidates, key=lambda v: abs(v - x)))
    # An uninterrupted-looking window band may span several rooms. Do not
    # let a template T split silently discard an opening at the junction.
    for w in joined:
        perpendicular = sorted(crosses(w), key=lambda c: c.center)
        clear = []
        for start, end, kind in w.openings:
            for c in perpendicular:
                if start < c.center < end:
                    clear.append((start, c.center - c.thickness / 2, kind))
                    start = c.center + c.thickness / 2
            clear.append((start, end, kind))
        w.openings = [(a, b, k) for a, b, k in clear if (b-a) * scale >= 330]
    return joined


def recognize(source, dest, width):
    # The upstream 3-pixel opening treats enlarged dimension lines as walls.
    # Normalize only the analysis copy; the underlay keeps its original pixels.
    with tempfile.TemporaryDirectory(dir=dest) as folder, Image.open(source) as im:
        work = Path(folder)
        drawing = source
        original_width = im.width
        if max(im.size) > 1280:
            im.thumbnail((1280, 1280))
            drawing = work / "normalized.png"
            im.save(drawing)
        ratio = im.width / original_width
        gray = np.asarray(im.convert("L"))
        if np.median(gray) < 90:
            gray = 255 - gray
        mask, (x0, y0, x1, y1), outlined = wall_mask(drawing, work, width, gray)

    span = x1 - x0
    long = list(strips(mask, max(9, max(mask.shape) // 18)))
    if len(long) < 2 or span < 50:
        raise ValueError(NO_PLAN)
    thickness = np.percentile([bar.thickness for bar in long], 70)
    estimated = width is None
    if estimated:
        guess = 240 * span / thickness
        width = round(guess / 100) * 100 if 6000 <= guess <= 24000 else 12000
    scale = width / span
    if (y1 - y0) * scale > 60000:
        raise ValueError("图纸高宽比异常，请只裁取一层后重新上传。")
    parts = [w for w in strips(mask, max(5, thickness * 1.2))
             if 40 <= w.thickness * scale <= 650 and (w.end - w.start) * scale >= 240
             and (w.thickness >= .4 * thickness or (w.end - w.start) * scale >= 1200)]
    if len(parts) > 280 or len(parts) < 3 or len({w.axis for w in parts}) != 2:
        raise ValueError(NO_PLAN)
    walls = []
    for w in connect(parts, gray, scale, (x0, y0, x1, y1)):
        axis = w.axis
        def mm(v):
            return round((v - (y0 if axis else x0)) * scale)
        center = round((w.center - (x0 if axis else y0)) * scale)
        start, end = mm(w.start), mm(w.end)
        if end - start < 120:
            continue
        if end - start < 700 and not w.openings:
            # Ignore dangling furniture details, but keep short structural links.
            if not all(any(c.axis != w.axis and abs(c.center - x) < 2 and
                           c.start - 2 <= w.center <= c.end + 2 for c in parts)
                       for x in (w.start, w.end)):
                continue
        def point(pos):
            return [center, pos] if axis else [pos, center]
        openings = [{"type": kind, "from": mm(a), "to": mm(b)}
                    for a, b, kind in w.openings if start <= mm(a) < mm(b) <= end]
        walls.append(dict(a=point(start), b=point(end), t=max(80, min(400, round(w.thickness * scale))),
                          openings=openings))
    if len(walls) < 3:
        raise ValueError(NO_PLAN)
    spec = dict(name="乡墅户型", phase="original", height=3000, walls=walls, rooms=[],
                underlay=dict(image=str(source.resolve()), mmPerPx=scale * ratio, x=-x0*scale, y=-y0*scale))
    warnings = []
    if estimated:
        warnings.append(f"面宽暂估为 {width} mm，请以图上标注校正。")
    if outlined:
        warnings.append("检测到细线图，请检查墙厚与窗洞。")
    warnings.append("门窗类型、开向、墙体性质及净高需人工核对。")
    items = [item for wall in walls for item in wall["openings"]]
    windows = sum(item["type"] == "window" for item in items)
    report = dict(width=width, estimated=estimated, walls=len(walls), doors=sum(o["type"] in ("door", "sliding") for o in items),
                  windows=windows, warnings=warnings)
    for name, data in (("spec", spec), ("report", report)):
        (dest / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("dest", type=Path)
    parser.add_argument("--width", type=int)
    args = parser.parse_args()
    if args.width is not None and not 1000 <= args.width <= 60000:
        sys.exit("请检查图纸的实际面宽，单位为毫米。")
    try:
        args.dest.mkdir(exist_ok=True, parents=True)
        recognize(args.source, args.dest, args.width)
    except subprocess.TimeoutExpired:
        sys.exit("识别超时，请裁出单层户型图后重试。")
    except ValueError as exc:
        sys.exit(str(exc))
    except (OSError, cv2.error):
        sys.exit("图纸无法读取或处理，请检查图片后重试。")
