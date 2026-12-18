"""Find printed objects in the same calibrated pixel frame as the walls."""
import json
import math
from pathlib import Path

import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
CHIP_MM = 14  # reference print patches, stored in rows of color-symbols.png
COARSE_MM = 56
# A plan view alone cannot resolve the exact model for these print symbols.
PRINT_CHOICES = {
    "wardrobe":["cabWardrobe","cabSlide"], "cabWardrobe":["wardrobe","cabSlide"],
    "bedBench":["ottoman","stool"], "piano":["grandPiano","desk"],
    "washer":["dryer"], "dryer":["washer"], "cabBase":["sideboard","cabTall"],
}
PRINT_NAMES = {"longTable":"长餐桌", "bedBench":"沙发脚踏"}


def _references():
    rows = json.loads((HERE / "color-symbols.json").read_text(encoding="utf8"))
    image = cv2.imread(str(HERE / "color-symbols.png"))
    if image is None:
        raise ValueError("无法读取彩平构件图集，请检查工作台文件是否完整。")
    start = 0
    for row in rows:
        end = start + row["rows"]
        yield row, image[start:end, :row["cols"]]
        start = end


def _refine(gray, bgr, patch, center, pixels, factor):
    """Align a coarse response at higher resolution. Reject close-looking
    blank rectangles and graphics with very different contrast or colour."""
    x, y = center
    w, h = patch.shape[1]*factor, patch.shape[0]*factor
    margin = 5
    x0, y0 = max(0, int(x-w*.55)-margin), max(0, int(y-h*.55)-margin)
    rect = gray[y0:round(y+h*.55)+margin, x0:round(x+w*.55)+margin]
    best = None
    for ratio in (1, .96, 1.04):
        tw, th = round(w*ratio), round(h*ratio)
        if min(th,tw)<4 or th>rect.shape[0] or tw>rect.shape[1]:
            continue
        chip = cv2.resize(patch, (tw,th), interpolation=cv2.INTER_AREA)
        mono = cv2.cvtColor(chip, cv2.COLOR_BGR2GRAY)
        if cv2.meanStdDev(mono)[1].item() < 3:
            continue
        values = cv2.matchTemplate(rect, mono, cv2.TM_CCOEFF_NORMED)
        _, corr, _, (a,b) = cv2.minMaxLoc(values)
        if corr < .89:
            continue
        a += x0
        b += y0
        diff = cv2.absdiff(chip, bgr[b:b+th,a:a+tw])
        score = corr - diff.mean()/105
        if not best or score > best[0]:
            best = (float(score), (a+tw*.5)/pixels, (b+th*.5)/pixels, factor*ratio)
    return best


def color_symbols(bgr, mm_per_px):
    """A colour-print bank supplements the CAD symbols. No plan-specific
    origin is stored. The visible fragment can be offset from an object's
    centre, e.g. where the room name obscures half of a bed or counter."""
    if float(np.mean(np.ptp(cv2.resize(bgr, (160,160)), axis=2))) < 1.5:
        return []
    # Keep both search images bounded even on a long or incorrectly scaled page.
    coarse = min(mm_per_px/COARSE_MM, 800/max(bgr.shape[:2]))
    fine = min(mm_per_px/CHIP_MM, 3000/max(bgr.shape[:2]))
    def resample(f):
        h,w = bgr.shape[:2]
        return cv2.resize(bgr,(max(1,round(w*f)),max(1,round(h*f))),interpolation=cv2.INTER_AREA)
    plain = cv2.cvtColor(resample(coarse),cv2.COLOR_BGR2GRAY)
    detail = resample(fine)
    gray = cv2.cvtColor(detail,cv2.COLOR_BGR2GRAY)
    candidates = []
    shrink = coarse * CHIP_MM / mm_per_px
    for row, patch in _references():
        w,h = round(patch.shape[1]*shrink), round(patch.shape[0]*shrink)
        if min(w,h)<5 or max(w,h)>max(plain.shape):
            continue
        small = cv2.cvtColor(cv2.resize(patch,(w,h),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2GRAY)
        for turn in range(4):
            tpl = np.rot90(small,-turn)
            th,tw = tpl.shape
            if th>plain.shape[0] or tw>plain.shape[1]:
                continue
            heat = cv2.matchTemplate(plain,tpl,cv2.TM_CCOEFF_NORMED)
            # Suppress neighbours before refinement, with a cap for repetitive
            # textures such as hardwood flooring and tile grids.
            cutoff = .48 if min(w,h) < 12 else .62
            ys,xs = np.where((heat>cutoff) & (heat==cv2.dilate(heat,np.ones((5,5),np.uint8))))
            rotated = np.ascontiguousarray(np.rot90(patch,-turn))
            for i in np.argsort(heat[ys,xs])[-16:]:
                center = ((xs[i]+tw*.5)*fine/coarse,(ys[i]+th*.5)*fine/coarse)
                match = _refine(gray,detail,rotated,center,fine,shrink*fine/coarse)
                # Cropped fragments need stronger evidence than a complete silhouette.
                threshold = .9 if row["dx"] or row["dy"] else .89
                if not match or match[0] < threshold:
                    continue
                score,x,y,magnification = match
                dx,dy = row["dx"],row["dy"]
                for _ in range(turn):
                    dx,dy = -dy,dx
                w0,d0 = row["w"],row["d"]
                if row["rot"]%180:
                    w0,d0 = d0,w0
                k = magnification/(CHIP_MM*fine)
                candidates.append(dict(key=row["key"],cx=x+dx*k,cy=y+dy*k,width=w0*k,
                                       depth=d0*k,rot=(row["rot"]+turn*90)%360,score=score,
                                       printed=True,alternatives=PRINT_CHOICES.get(row["key"],[])))
    return candidates


def _box(d):
    w,h = d["width"], d["depth"]
    if d["rot"]%90:
        a = math.radians(d["rot"])
        c,s = abs(math.cos(a)),abs(math.sin(a))
        w,h = c*w+s*h,s*w+c*h
    elif d["rot"]%180:
        w,h = h,w
    return d["cx"]-w/2,d["cy"]-h/2,d["cx"]+w/2,d["cy"]+h/2


def _duplicate(a,b):
    # A rug or landscape surface legitimately lies under another object.
    flooring = {"rug","roundRug","doormat","playMat","lawn","landLawn",
                "landDeck","landPaver","landGravel","landWater","landBed"}
    if (a["key"] in flooring) != (b["key"] in flooring):
        return False
    x,y,r,s = _box(a)
    u,v,p,q = _box(b)
    both = max(0,min(r,p)-max(u,x))*max(0,min(s,q)-max(v,y))
    return both > .55*min((r-x)*(s-y),(p-u)*(q-v))


def project_items(candidates, transform, shape):
    catalog = {i["key"]:i for i in json.loads((HERE/"catalog.json").read_text(encoding="utf8"))}
    items, details, kept = [], [], []
    scale = transform["mmPerPx"]
    for hit in sorted(candidates,key=lambda d:-d["score"]):
        key = hit["key"]
        if key not in catalog or not (0 <= hit["cx"] < shape[1] and 0 <= hit["cy"] < shape[0]):
            continue
        if any(_duplicate(hit, other) for other in kept):
            continue
        kept.append(hit)
    # The editor paints outdoor items in insertion order and picks in reverse.
    def draw_order(hit):
        surface = catalog[hit["key"]].get("opt",{}).get("land",False)
        return not surface, round(hit["cy"]*scale/100), hit["cx"]
    for hit in sorted(kept,key=draw_order):
        key = hit["key"]
        at = [round(transform[axis]+hit["c"+axis]*scale) for axis in ("x","y")]
        item = dict(key=key, at=at, w=round(hit["width"]*scale),d=round(hit["depth"]*scale),rot=hit["rot"])
        if catalog[key].get("opt",{}).get("land"):
            # The print gives only a surface footprint. Avoid burying chair legs.
            item["h"] = 5
        if key in ("counter","lCounter","uCounter"):
            # A top view does not identify hanging cupboards above windows.
            item["kit"] = {"wall":False}
        if hit.get("printed") and key in PRINT_NAMES:
            item["name"] = PRINT_NAMES[key]
        if hit.get("alternatives"):
            item["studioChoices"] = hit["alternatives"]
        items.append(item)
        result = {"name":catalog[key]["name"], **item, "alternatives":hit.get("alternatives",[])}
        if hit.get("vision"):
            result.update(source="vision", adjusted=hit["adjusted"])
        else:
            result["similarity"] = round(hit["score"],3)
        details.append(result)
    return items,dict(count=len(items),catalogCount=len(catalog),objects=details)


def recognize_furniture(bgr, transform, *, vision=False):
    from symbol_match import detect_symbols
    scale = transform["mmPerPx"]
    native = color_symbols(bgr,scale)+detect_symbols(bgr,scale)
    objects, report = project_items(native,transform,bgr.shape)
    if not vision:
        return objects,report

    # Avoid a second layout over a sheet with substantial native coverage.
    stats = dict(status="covered",added=0,adjusted=0)
    keys = {item["key"] for item in objects}
    represented = (keys.intersection({"bed12","bed15","bed18","bed20"}) and
                   keys.intersection({"sofa","loveseat","armchair"}) and len(keys)>=3)
    if len(objects)<8 or not represented:
        from vision_furniture import scan, detect
        rows,stats["status"] = scan(bgr)
        if rows:
            proposals = detect(bgr,scale,*rows,native=native)
            # Native detections always have priority over model guesses.
            objects,report = project_items(native+proposals,transform,bgr.shape)
            additions = [o for o in report["objects"] if o.get("source")=="vision"]
            stats.update(added=len(additions),adjusted=sum(o["adjusted"] for o in additions))
    report["vision"] = stats
    return objects, report
