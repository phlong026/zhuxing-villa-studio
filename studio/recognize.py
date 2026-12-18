"""Turn an upright floor-plan raster into one editable HouseSpec, in local files."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
import tempfile

import cv2
import numpy as np
from PIL import Image

from rendered_walls import Strip, reconstruct
from room_labels import dimension_width, project_labels, read_text


ANALYZER = Path(__file__).resolve().parents[1] / "scripts" / "analyze.py"
NO_PLAN = "未识别到有效墙体，请裁出单层户型图，尽量保留清晰的横竖墙线。"


def wall_mask(path, work, width, gray, *, retry=False):
    """Reuse the upstream ink clustering, keeping pale furniture out of the mask.

    For line drawings, join the two edges of a wall *before* analyze.py
    removes individual thin strokes as text. Pixel coordinates stay unchanged.
    """
    ink = (gray < 165).astype(np.uint8)
    thick = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    if not ink.any() or ink.mean() > .65:
        raise ValueError(NO_PLAN)
    drawing = path
    solid_fraction = thick.sum() / ink.sum()
    if retry and not .3 <= solid_fraction < .6:
        # Retry only mixed prints. Pure outlines already used this path.
        raise ValueError(NO_PLAN)
    outlined = retry or solid_fraction < .3
    if outlined:
        # Before we know the outline, a user width can include a terrace or
        # exclude it. Retry with the default pixel gap, then scale as usual.
        search_width = 12000 if retry else (width or 12000)
        max_gap = 2 * round(gray.shape[1] * 170 / search_width) + 1
        length = max(9, 2 * max_gap + 1)
        mask = np.zeros_like(ink)
        pairs = []
        for plane in (ink, ink.T):
            strokes = cv2.morphologyEx(plane, cv2.MORPH_OPEN, np.ones((1, length), np.uint8))
            bands = cv2.morphologyEx(strokes, cv2.MORPH_CLOSE, np.ones((max_gap, 1), np.uint8))
            # A third parallel stroke inside two thin outlines indicates glazing.
            edges = strokes & ~np.pad(strokes[:-1], ((1, 0), (0, 0)))
            counts = cv2.boxFilter(edges, cv2.CV_16U, (1, max_gap), normalize=False)
            glass = cv2.dilate((counts >= 3).astype(np.uint8), np.ones((max_gap, 1), np.uint8))
            bands[glass > 0] = 0
            if retry:
                # Require long gaps bounded by real parallel strokes on both
                # axes. Closing against a cropped page edge is not evidence.
                gaps = bands & ~strokes
                bars = [w for w in strips(gaps, max(length, plane.shape[1]//10))
                        if w.axis == 0 and 3 <= w.thickness <= max_gap
                        and max_gap/2 < w.center < plane.shape[0]-max_gap/2]
                centers = [w.center for w in bars]
                if not centers or max(centers) - min(centers) < 2*max_gap:
                    raise ValueError(NO_PLAN)
                pairs.append(bars)
            mask |= bands if plane is ink else bands.T
        if retry:
            # Disconnected pairs and a single rectangular border do not
            # establish an interior wall grid.
            horizontal, vertical = pairs
            joints = sum(h.start-max_gap <= v.center <= h.end+max_gap and
                         v.start-max_gap <= h.center <= v.end+max_gap
                         for h in horizontal for v in vertical)
            if len(horizontal) + len(vertical) < 5 or joints < 2:
                raise ValueError(NO_PLAN)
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


def clean_plan(mask, gray, rgb, bounds):
    """Keep the main wall colour in rendered plans. A repeated type colour
    is stronger evidence than a chair or dimension tick touching a wall.
    """
    anchors = list(strips(mask, max(9, max(mask.shape) // 18)))
    if len(anchors) < 2:
        raise ValueError(NO_PLAN)
    nominal = np.percentile([w.thickness for w in anchors], 70)
    anchors = [w for w in anchors if .4*nominal <= w.thickness < 1.5*nominal]
    if not anchors:
        raise ValueError(NO_PLAN)
    samples = []
    for w in anchors:
        y = int(w.center)
        samples.extend((gray.T if w.axis else gray)[y, w.start:w.end])
    pixels = np.array(samples, dtype=int)
    peak = np.convolve(np.bincount(pixels, minlength=256), np.ones(5), "same").argmax()
    core = None
    if (np.abs(pixels - peak) < 24).mean() > .77:
        same = np.uint8(np.abs(gray.astype(np.int16) - peak) <= 29)
        same[np.ptp(rgb, axis=2) >= 24] = 0
        core = cv2.morphologyEx(same, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        if core[mask > 0].mean() < .35:
            core = None
    # A title or compass outside the building must not set the scale.
    bars = list(strips(mask, max(7, nominal * 1.2)))
    main = [w for w in bars if .4*nominal <= w.thickness <= 1.55*nominal
            and w.end-w.start >= max(2*nominal, max(mask.shape)/16)
            and (core is None or (core.T if w.axis else core)[round(w.center), w.start:w.end].any())]
    for axis in (0, 1):
        points = [q for w in main if w.axis == axis for q in (w.start, w.end)]
        points.extend(q for w in main if w.axis != axis
                      for q in (w.center-w.thickness/2, w.center+w.thickness/2))
        if not points:
            continue
        if min(points)-bounds[axis] > nominal * 2:
            bounds[axis] = round(min(points))
        if bounds[axis+2]-max(points) > nominal * 2:
            bounds[axis+2] = round(max(points))
    return core, bounds, nominal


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


def leaves(gray, wall, start, end):
    """Look for narrow perpendicular strokes at each jamb on the same side."""
    plane = gray.T if wall.axis else gray
    y = round(wall.center)
    span = round(end - start)
    radius = max(3, round(span*.2))
    margin = round(wall.thickness * .6) + 2
    best = (0, 0)
    for side in (plane[:y][::-1], plane[y:]):
        heights = []
        for x in (round(start), round(end)):
            patch = side[margin:span, max(x-radius, 0):x+radius].astype(int)
            if patch.shape[1] < 4 or patch.shape[0] < 4:
                heights.append(0)
                continue
            # A thin pen stroke has strong contrast on both sides. Counting
            # only its uninterrupted length excludes furniture and swing arcs.
            contrast = np.diff(patch, axis=1)
            strokes = np.abs(contrast) > 60
            # Both sides of a door leaf must be visible. A single edge may
            # just be the face of the perpendicular wall.
            widths = min(5, strokes.shape[1])
            strokes = np.lib.stride_tricks.sliding_window_view(strokes, widths, axis=1).sum(axis=2) >= 2
            runs = np.argmax(np.vstack((~strokes, np.ones(strokes.shape[1], bool))), axis=0)
            heights.append(int(max(runs)) + margin if max(runs) else 0)
        if sum(heights) > sum(best):
            best = tuple(heights)
    return best


def regular_dashes(rows, min_contrast=8):
    """Require alternating, evenly spaced strokes extending across a band."""
    for row in rows:
        low, high = np.percentile(row, [15, 85])
        if high - low < min_contrast:
            continue
        ink = row < (low + high) / 2
        ticks = np.flatnonzero(~ink[:-1] & ink[1:])
        if len(ticks) < 6 or ticks[-1] - ticks[0] < len(row)*.7:
            continue
        gaps = np.diff(ticks)
        pitch = np.median(gaps)
        if (np.abs(gaps-pitch) <= max(1, pitch*.2)).mean() > .75:
            return True
    return False


def long_partition(w, gray, scale):
    """Keep clean, continuous dark partitions even if their ink differs."""
    if (w.end-w.start)*scale < 3500 or not 95 <= w.thickness*scale <= 400:
        return False
    plane = gray.T if w.axis else gray
    row = plane[round(w.center), round(w.start):round(w.end)]
    dark, light = np.percentile(row, [10, 90])
    return light < 140 and light-dark < 16


def mark_rails(gray, core, w, walls, scale):
    """A thin dashed guardrail demarcates an open void between two walls."""
    plane = gray.T if w.axis else gray
    solid = core.T if w.axis else core
    y = round(w.center)
    joins = sorted(c.center for c in walls if c.axis != w.axis and w.start <= c.center <= w.end
                   and c.start <= w.center <= c.end)
    for a, b in zip(joins, joins[1:]):
        if (b-a)*scale < 1200 or any(start < b and end > a for start, end, _ in w.openings):
            continue
        band = slice(round(a), round(b))
        if solid[y, band].mean() < .2 and regular_dashes(plane[y-1:y+2, band]):
            w.openings.append((a, b, "hole"))
    if joins:
        return True
    # Preserve substantial unconnected partitions. The editor marks their
    # free ends for review. Short isolated furniture strokes stay excluded.
    return long_partition(w, gray, scale)


def glazing(blue, wall, start, end, scale):
    """Read the coloured glazing tracks before considering faded labels."""
    ink = blue.T if wall.axis else blue
    y = round(wall.center)
    r = max(2, round(wall.thickness / 2))
    a, b = round(start), round(end)
    patch = ink[max(0, y-r):y+r+1, a:b]
    active = np.flatnonzero(patch.any(axis=0))
    span = (end-start) * scale
    if len(active) >= max(6, .35*(b-a)):
        first, _, last = np.array_split(patch[:, active], 3, axis=1)
        offset = abs(np.where(first)[0].mean() - np.where(last)[0].mean())
        lines = patch[:, active].mean(axis=1) > .7
        tracks = np.count_nonzero(lines & ~np.r_[False, lines[:-1]])
        if offset > .8 and span >= 1350:
            kind = "sliding"
        else:
            kind = "floorWindow" if tracks >= 4 and span > 1800 else "window"
        return kind
    return None


def refine_opening(gray, blue, wall, start, end, kind, scale):
    glass = glazing(blue, wall, start, end, scale)
    if glass:
        kind = glass
    plane = gray.T if wall.axis else gray
    y = round(wall.center)
    r = max(2, round(wall.thickness / 2))
    a, b = round(start), round(end)
    span = (end-start) * scale
    if kind == "hole":
        return start, end, kind
    core = np.median(plane[y-r//2:y+r//2+1, a:b], axis=0)
    pale = (core > 209) & (core < 228)
    if glass:
        # A faded solid jamb is almost uniform. A window track has cross-band
        # contrast even when both are hidden by the same translucent label.
        band = plane[max(0,y-r+1):y+r, a:b]
        faded = pale & (np.ptp(band, axis=0) < 45)
        for reverse in (False, True):
            test = faded[::-1] if reverse else faded
            idx = np.flatnonzero(~test)
            n = int(idx[0]) if len(idx) else 0
            if n > r and (end-start-n)*scale >= 450:
                if reverse:
                    end -= n
                else:
                    start += n
        return start, end, kind
    if kind in ("door", "sliding") and pale.mean() > .60:
        return None
    if kind == "window" and span > 3000:
        # Garage doors have a dashed guide alongside the solid track.
        # Span alone cannot distinguish them from panoramic glazing.
        if regular_dashes(plane[max(0, y-2*r):y+2*r+1, a:b]):
            return start, end, "garage"
    if regular_dashes(plane[max(0, y-2):y+3, a:b], 8 if kind == "window" else 22):
        return start, end, "hole"
    if kind in ("door", "sliding"):
        # Where two translucent room labels overlap, the contrast of the
        # wall survives even though nearly all the ink has vanished.
        border = plane[[max(0, y-r-2), min(len(plane)-1, y+r+2)], a:b]
        if ((core > 239) & (core < 251) & (np.min(border, axis=0)-core >= 4)).mean() > .4:
            return None
        if pale.mean() > .2:
            # A label may obscure only one jamb. Retain the continuous
            # unmasked part when its length still fits a hinged door.
            clear = np.flatnonzero(pale)
            if clear[0]*scale >= 550 and clear[-1] >= .85*(b-a):
                return start, a+int(clear[0]), "door"
            if (b-a-clear[-1]-1)*scale >= 550 and clear[0] < .15*(b-a):
                return a+int(clear[-1])+1, end, "door"
        if 1050 < span < 2100:
            short, long = sorted(leaves(gray, wall, start, end))
            if short > (end-start)*.26:
                kind = "unequal" if short < .75*long else "double"
    return start, end, kind


def bridge(wall, start, end, gray, scale, require_symbol, exterior, *, extend=False, check_leaf=False, blue=None):
    """Join only plausible gaps. Never extend a free end across blank space."""
    span = (end - start) * scale
    if span < 330:
        return not require_symbol
    if span > 6500:
        return False
    lined, staggered = opening_tracks(gray, wall, start, end)
    evidence = None if lined or extend else gap_evidence(gray, wall, start, end)
    if evidence == "solid":
        # Compression can blend two glazing tracks into a solid grey stripe.
        glass = glazing(blue, wall, start, end, scale) if blue is not None else None
        if glass:
            wall.openings.append((start, end, glass))
        return True
    if extend and not exterior and span > 1200 and not lined:
        # In a compressed render only a thin, periodically shaded line
        # may separate the stairwell or void from the next room.
        y = round(wall.center)
        rail = (gray.T if wall.axis else gray)[y-1:y+2, round(start):round(end)]
        if rail.size and np.min(np.median(rail, axis=1)) < 170 and regular_dashes(rail, 4):
            evidence = "hole"
    if evidence in ("hole", "sliding"):
        kind = evidence
    elif (check_leaf and not lined and 600 <= span <= 1100
          and np.median((gray.T if wall.axis else gray)[round(wall.center), round(start):round(end)]) > 220
          and max(leaves(gray, wall, start, end)) >= .7*(end-start)):
        kind = "door"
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


def connect(parts, gray, scale, bounds, blue=None):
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
            if bridge(prev, prev.end, part.start, gray, scale, enclosed or blocked, exterior(prev), blue=blue):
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
                if (w.end - w.start) * scale > 800 and bridge(
                        w, a, b, gray, scale, True, exterior(w), extend=True,
                        check_leaf=blue is not None and not close):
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


def supported_walls(walls, scale):
    """Ignore small groups of crossing furniture strokes with every end free."""
    links = [set() for _ in walls]
    supported = set()
    for i, w in enumerate(walls):
        if (w.end-w.start)*scale >= 3500:
            supported.add(i)
        for j, other in enumerate(walls):
            if w.axis == other.axis or not (w.start <= other.center <= w.end and
                                            other.start <= w.center <= other.end):
                continue
            links[i].add(j)
            if min(other.center-w.start, w.end-other.center) <= other.thickness:
                supported.add(i)
    pending = list(supported)
    while pending:
        for neighbor in links[pending.pop()] - supported:
            supported.add(neighbor)
            pending.append(neighbor)
    return [w for i, w in enumerate(walls) if i in supported or not links[i]]


def recognize(source, dest, width, *, use_text=False, furniture=True, vision=False):
    # The upstream 3-pixel opening treats enlarged dimension lines as walls.
    # Normalize only the analysis copy; the underlay keeps its original pixels.
    with tempfile.TemporaryDirectory(dir=dest) as folder, Image.open(source) as im:
        work = Path(folder)
        drawing = source
        original_size = im.size
        if max(original_size) < 1000:
            # Thin partitions otherwise vanish in the upstream 3-pixel opening.
            ink = np.uint8(np.asarray(im.convert("L")) < 165)
            bars = [w.thickness for w in strips(ink, max(im.size)//16)]
            if bars and 3 <= np.percentile(bars, 70) < 8:
                k = min(2, 1280 / max(im.size))
                im = im.resize((round(im.width*k), round(im.height*k)), Image.Resampling.BICUBIC)
        elif max(im.size) > 1280:
            im.thumbnail((1280, 1280))
        if im.size != original_size:
            drawing = work / "normalized.png"
            im.save(drawing)
        ratio = im.width / original_size[0]
        gray = np.asarray(im.convert("L"))
        rgb = np.asarray(im.convert("RGB"))
        rendered = reconstruct(gray, rgb, width)
        if rendered:
            joined, (x0, y0, x1, y1), thickness = rendered
            core = None
            retry = outlined = False
        else:
            if np.median(gray) < 90:
                gray = 255 - gray
            # A monochrome print may have dark blue or brown ink. The upstream
            # neutral-colour extractor would otherwise reject the whole drawing.
            ink = rgb[gray < 165]
            if len(ink) and (np.ptp(ink, axis=1) > 24).mean() > .8:
                drawing = work / "monochrome.png"
                Image.fromarray(gray).save(drawing)
                rgb = cv2.cvtColor(gray, cv2.COLOR_GRAY2RGB)
            for retry in (False, True):
                try:
                    mask, bounds, outlined = wall_mask(drawing, work, width, gray, retry=retry)
                    core, (x0, y0, x1, y1), thickness = clean_plan(mask, gray, rgb, list(bounds))
                    break
                except ValueError as exc:
                    if retry or str(exc) != NO_PLAN:
                        raise
    span = x1 - x0
    if span < 50:
        raise ValueError(NO_PLAN)
    marks, text_warning = read_text(source) if use_text else ([], "")
    dimension = None
    if width is None:
        guess = 240 * span / thickness
        dimension = dimension_width(marks, gray, (x0, y0, x1, y1), guess)
        width = dimension or (round(guess / 100) * 100 if 6000 <= guess <= 24000 else 12000)
        estimated = dimension is None
    else:
        estimated = False
    scale = width / span
    if (y1 - y0) * scale > 60000:
        raise ValueError("图纸高宽比异常，请只裁取一层后重新上传。")
    if rendered:
        parts = joined
    else:
        parts = [w for w in strips(mask, max(5, thickness * 1.2))
                 if 40 <= w.thickness * scale <= 650 and (w.end - w.start) * scale >= 240
                 and (w.thickness >= .4 * thickness or (w.end - w.start) * scale >= 1200)]
        if core is not None:
            parts = [w for w in parts if (core.T if w.axis else core)[round(w.center), w.start:w.end].any()
                     or long_partition(w, gray, scale)]
            candidates = list(strips(core, thickness * 1.2))
            for w in candidates:
                if not (.3 * thickness <= w.thickness <= 1.4 * thickness and
                        w.end - w.start > 1.7 * thickness):
                    continue
                aligned = [p for p in parts if p.axis == w.axis and abs(p.center-w.center) < .5 * thickness]
                if any(p.start < w.end and w.start < p.end for p in aligned):
                    continue
                anchored = any(p.axis != w.axis and p.start <= w.center <= p.end
                               and min(abs(w.start-p.center), abs(w.end-p.center)) < thickness for p in parts)
                if aligned or w.end-w.start > 5 * thickness or (anchored and any(
                        p.axis == w.axis and p is not w and abs(p.center-w.center) < 1.5 and
                        abs(p.thickness-w.thickness) < 2 for p in candidates)):
                    parts.append(w)
        parts = [w for w in parts if (x0 <= w.center <= x1 if w.axis else y0 <= w.center <= y1)
                 and (y0 <= w.start <= y1 if w.axis else x0 <= w.start <= x1)]
        if len(parts) > 280 or len(parts) < 3 or len({w.axis for w in parts}) != 2:
            raise ValueError(NO_PLAN)
        blue = (rgb[:, :, 2].astype(int) - rgb[:, :, 0] > 25) & (rgb[:, :, 1] > 100)
        joined = connect(parts, gray, scale, (x0, y0, x1, y1), blue=blue if core is not None else None)
        if core is not None:
            joined = supported_walls(joined, scale)
    walls = []
    for w in joined:
        if core is not None:
            w.openings = [result for a, b, kind in w.openings
                          if (result := refine_opening(gray, blue, w, a, b, kind, scale))]
            if not mark_rails(gray, core, w, joined, scale):
                continue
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
    if rendered:
        warnings.append("按重复墙带与门窗线补接，需核对敞开通道、挑空和外墙转角。")
    if retry:
        warnings.append("细线墙二次识别结果为待核草稿。请对照底图核对外墙闭合、面宽范围及门窗。")
    if max(original_size) < 1000:
        warnings.append("图纸分辨率较低，细隔墙与门窗可能丢失。建议换用原图，或裁出主体重新识别。")
    if use_text:
        spec["rooms"] = project_labels(marks, original_size, spec["underlay"])
        if not spec["rooms"]:
            warnings.append(text_warning or "未找到可确认的中文房名，可手动命名。")
    if dimension:
        warnings.append(f"面宽读自图上尺寸线（{width} mm），请确认标注范围和单位。")
    elif estimated:
        warnings.append(f"面宽暂估为 {width} mm，请以图上标注校正。")
    if outlined:
        warnings.append("检测到细线图，请检查墙厚与窗洞。")
    warnings.append("门窗类型、开向、墙体性质及净高需人工核对。")
    items = [item for wall in walls for item in wall["openings"]]
    windows = sum(item["type"] in ("window", "floorWindow") for item in items)
    report = dict(width=width, estimated=estimated, fromDimension=bool(dimension),
                  walls=len(walls), doors=len(items)-windows-sum(o["type"] == "hole" for o in items),
                  windows=windows, warnings=warnings)
    if furniture:
        from furnish import recognize_furniture
        # Both views use the full-resolution source and the same underlay transform.
        with Image.open(source) as original:
            bgr = cv2.cvtColor(np.asarray(original.convert("RGB")), cv2.COLOR_RGB2BGR)
        objects, details = recognize_furniture(bgr, spec["underlay"],vision=vision)
        if vision and details["vision"]["status"]!="covered":
            spec["studioVision"] = True
            if details["vision"]["status"] in ("failed","unavailable"):
                warnings.append("本机视觉模型不可用或响应异常，已保留图例匹配结果。")
            elif details["vision"]["status"] == "partial":
                warnings.append("局部复查未全部完成，已保留有效识别结果。")
            if details["vision"]["added"]:
                warnings.append("请对照底图核对家具轮廓和方向，特别是小件、组椅和贴墙柜。")
        report["furniture"] = details
        if objects:
            # Outdoor furniture can share the same library symbol as an indoor
            # chair. Use the measured building envelope rather than the image edge.
            corners = [wall[side] for wall in walls for side in ("a","b")]
            xs, ys = zip(*corners)
            for obj in objects:
                x, y = obj["at"]
                if (not (min(xs) <= x <= max(xs) and min(ys) <= y <= max(ys))
                        and obj["key"] in {"outdoorSink","plant","roundTable","stool","chair","armchair","car","suv"}):
                    obj["opt"] = {"site":True}
            spec.update(furniture=objects, studioDetected=True)
        else:
            warnings.append("未检出明确的图库构件，可在“更多构件”里补充。")
    else:
        report["furniture"] = {"count": 0, "disabled": True}
    for name, data in (("spec", spec), ("report", report)):
        (dest / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("dest", type=Path)
    parser.add_argument("--width", type=int)
    parser.add_argument("--read-text", action="store_true", help="使用本机文字识别核对房名与面宽")
    parser.add_argument("--no-furniture", action="store_true", help="只识别建筑平面和房名")
    parser.add_argument("--vision",action="store_true",help="图例不足时使用本机视觉模型补识别家具")
    args = parser.parse_args()
    if args.width is not None and not 1000 <= args.width <= 60000:
        sys.exit("请检查图纸的实际面宽，单位为毫米。")
    try:
        args.dest.mkdir(exist_ok=True, parents=True)
        recognize(args.source, args.dest, args.width, use_text=args.read_text, furniture=not args.no_furniture,vision=args.vision)
    except subprocess.TimeoutExpired:
        sys.exit("识别超时，请裁出单层户型图后重试。")
    except ValueError as exc:
        sys.exit(str(exc))
    except (OSError, cv2.error):
        sys.exit("图纸无法读取或处理，请检查图片后重试。")
