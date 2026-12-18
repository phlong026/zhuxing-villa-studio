"""Compare two furniture runs against the same human boxes in source pixels.

Run with image, truth.json, before.json, after.json, output-directory.
Each JSON object has items [[kind, left, top, right, bottom, degrees, ...], ...].
Only truth supplies the classes to score. Clockwise angles start facing down.
"""
import argparse
from functools import lru_cache
from glob import glob
import json
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

LABELS = dict(bed="床", sofa="沙发", table="餐桌", wardrobe="衣柜", chair="椅",
              nightstand="床头柜", desk="书桌", coffee="茶几")
COLORS = dict(hit="#007F65", miss="#C77508", extra="#CB3941", wrong="#6E47C5", unknown="#487196")


def _iou(a, b):
    _, x, y, r, s, *_ = a
    _, u, v, p, q, *_ = b
    common = max(0, min(r,p)-max(x,u)) * max(0, min(s,q)-max(y,v))
    total = (r-x)*(s-y) + (p-u)*(q-v) - common
    return common/total if total else 0


def _match(truth, predictions):
    # Look for the largest number of one-to-one matches. Try stronger overlaps
    # first, but let a competing box take an alternative instead of missing it.
    edges = []
    for item in truth:
        pairs = [(_iou(item, p), j) for j, p in enumerate(predictions) if item[0] == p[0]]
        edges.append([j for iou, j in sorted(pairs, key=lambda pair: -pair[0]) if iou >= .5])
    owner = {}

    def assign(i, seen):
        for j in edges[i]:
            if j not in owner:
                owner[j] = i
                return True
        for j in edges[i]:
            if j in seen:
                continue
            seen.add(j)
            if assign(owner[j], seen):
                owner[j] = i
                return True
        return False

    def best_overlap(i):
        return _iou(truth[i], predictions[edges[i][0]]) if edges[i] else 0

    for i in sorted(range(len(truth)), key=best_overlap, reverse=True):
        assign(i, set())
    return {i:j for j,i in owner.items()}


def _counts(matches, missed, extras):
    tp, fp, fn = len(matches), len(extras), len(missed)
    correct = sum(m["direction"] == "correct" for m in matches)
    wrong = sum(m["direction"] == "wrong" for m in matches)
    unknown = sum(m["direction"] == "unknown" for m in matches)
    total = correct + wrong + unknown

    def ratio(n, d):
        return n / d if d else None

    return dict(tp=tp, fp=fp, fn=fn, precision=ratio(tp, tp+fp), recall=ratio(tp, tp+fn),
                f1=ratio(2*tp, 2*tp+fp+fn), direction_correct=correct, direction_wrong=wrong,
                direction_unknown=unknown, direction_total=total, direction_accuracy=ratio(correct, total),
                direction_annotated=total + sum(item[5] is not None for item in missed))


def score(gt, pred):
    classes = gt["classes"]
    truth = [item for item in gt["items"] if item[0] in classes]
    predictions = [item for item in pred["items"] if item[0] in classes]
    paired = _match(truth, predictions)
    matches = []
    for i, j in sorted(paired.items()):
        item, found = truth[i], predictions[j]
        angle = None
        if item[5] is not None:
            if found[5] is None:
                angle = "unknown"
            else:
                angle = "correct" if (found[5] - item[5]) % 360 == 0 else "wrong"
        matches.append(dict(truth=item, prediction=found, iou=_iou(item, found), direction=angle))
    missed = [item for i, item in enumerate(truth) if i not in paired]
    used = set(paired.values())
    extras = [item for j, item in enumerate(predictions) if j not in used]
    by_class = {c: _counts([m for m in matches if m["truth"][0] == c],
                            [item for item in missed if item[0] == c],
                            [item for item in extras if item[0] == c]) for c in classes}
    return dict(**_counts(matches, missed, extras), by_class=by_class, matches=matches,
                missed=missed, false_positives=extras,
                ignored=[item for item in pred["items"] if item[0] not in classes])


@lru_cache(maxsize=16)
def _font(size, bold=False):
    ping = glob("/System/Library/AssetsV2/com_apple_MobileAsset_Font*/*/AssetData/PingFang.ttc")
    paths = [(path, 11 if bold else 3) for path in ping + ["/System/Library/Fonts/PingFang.ttc"]]
    paths.extend([("/System/Library/Fonts/STHeiti Medium.ttc", 1), ("NotoSansCJK-Regular.ttc", 2),
                  ("msyh.ttc", 0), ("DejaVuSans.ttf", 0)])
    for path, idx in paths:
        try:
            return ImageFont.truetype(path, size, index=idx)
        except OSError:
            continue
    return ImageFont.load_default()


def _overlay(source, result):
    layer = source.copy()
    draw = ImageDraw.Draw(layer)
    stroke = max(2, round(max(layer.size)/510))
    font = _font(max(10, round(max(layer.size)/80)), True)

    def mark(item, state):
        kind, x, y, r, s, rot = item[:6]
        color = COLORS[state]
        # Keep the truth border outside the predicted one. A wrong class
        # with the right footprint is both a miss and a false positive.
        if state == "miss":
            x, y, r, s = x-stroke+1, y-stroke+1, r+stroke-1, s+stroke-1
        draw.rectangle((x, y, r, s), outline=color, width=stroke)
        if state == "miss":
            # White gaps on top of the orange outline keep it legible on timber.
            for a in range(round(x)+3*stroke, round(r)-2*stroke, 6*stroke):
                for b in [y, s-stroke+1]:
                    draw.rectangle((a,b,a+2*stroke-1,b+stroke-1), fill="white")
            for b in range(round(y)+3*stroke, round(s)-2*stroke, 6*stroke):
                for a in [x, r-stroke+1]:
                    draw.rectangle((a,b,a+stroke-1,b+2*stroke-1), fill="white")
        name = LABELS.get(kind, kind)
        width = round(draw.textlength(name, font))+3*stroke
        height = font.getbbox(name)[3]+stroke
        if width <= r-x and height < (s-y)*.4:
            draw.rectangle((x,y,x+width,y+height), fill=color)
            draw.text((x+width/2,y+height/2), name, "white", font, anchor="mm")
        if rot is None or state == "miss":
            return
        angle = math.radians(rot)
        dx, dy = -math.sin(angle), math.cos(angle)
        length = min(stroke*6, (r-x)*.26, (s-y)*.26)
        cx, cy = (x+r)/2, (y+s)/2
        end = (cx+dx*length, cy+dy*length)
        for ink, weight in [("white", stroke*2), (color, stroke)]:
            draw.line((cx-dx*length, cy-dy*length, *end), fill=ink, width=weight)
            draw.line([(cx+(dx*.3+dy*.65)*length,cy+(dy*.3-dx*.65)*length),
                       end,(cx+(dx*.3-dy*.65)*length,cy+(dy*.3+dx*.65)*length)],
                      fill=ink, width=weight, joint="curve")

    for item in result["missed"]:
        mark(item, "miss")
    for item in result["false_positives"]:
        mark(item, "extra")
    for pair in result["matches"]:
        mark(pair["prediction"], pair["direction"] if pair["direction"] in ("wrong","unknown") else "hit")
    return layer


def _board(title, layers, results):
    # Individual overlays stay at native resolution. Bound only the overview.
    pad, width = 42, 1080
    height = min(1530, round(width * layers[0].height/layers[0].width))
    board = Image.new("RGB", (width*2+pad*3, height+314), "#F0F4F5")
    draw = ImageDraw.Draw(board)
    ink = "#15333B"
    heading = title+"  /  家具识别对照"
    title_size = min(44, round(44*1350/draw.textlength(heading, _font(44,True))))
    draw.text((pad,60), heading, ink, _font(max(12,title_size),True), anchor="lm")
    for i,(key,label) in enumerate([("hit","命中"),("miss","漏识"),("extra","误判"),
                                     ("wrong","方向错"),("unknown","方向未知")]):
        x = board.width-804+153*i
        draw.rounded_rectangle((x,53,x+22,75), radius=4, fill=COLORS[key])
        draw.text((x+32,44), label, ink, _font(26))
    for i, (layer, metrics) in enumerate(zip(layers, results)):
        x = pad+i*(pad+width)
        color = "#007F65" if i else "#46616A"
        draw.rounded_rectangle((x,120,x+width,224+height), radius=15, fill="white")
        draw.rounded_rectangle((x+20,139,x+165,197), radius=10, fill=color)
        draw.text((x+92,167), "优化后" if i else "优化前", "white", _font(31,True), anchor="mm")
        facing = f'{metrics["direction_correct"]}/{metrics["direction_total"]}' if metrics["direction_total"] else "—"
        summary = f'命中 {metrics["tp"]}    漏识 {metrics["fn"]}    误判 {metrics["fp"]}    朝向正确 {facing}'
        draw.text((x+199,167), summary, ink, _font(32,True), anchor="lm")
        scale = min(width/layer.width, height/layer.height)
        view = layer.resize((round(scale*layer.width),round(scale*layer.height)), Image.Resampling.LANCZOS)
        board.paste(view, (x+(width-view.width)//2,208+(height-view.height)//2))
    draw.text((pad,height+248), "同类框交并比 ≥ 0.50 才算命中，每件只计一次。虚线为漏识的人工框，实线与箭头为预测。朝向只统计命中且可判方向的物件。",
              "#47616A", _font(26))
    return board


def compare(image, gt, before, after, outdir):
    outdir = Path(outdir)
    outdir.mkdir(parents=True, exist_ok=True)
    if Path(image).resolve() in [(outdir/name).resolve() for name in ("before.png","after.png","compare.png")]:
        raise ValueError("请使用独立输出目录，避免覆盖原图。")
    with Image.open(image) as im:
        source = im.convert("RGB")
    data = dict(title=gt.get("title",Path(image).stem), classes=gt["classes"], image_size=source.size,
                iou_threshold=.5, before=score(gt,before), after=score(gt,after))
    layers = []
    for name in ("before", "after"):
        layer = _overlay(source, data[name])
        layer.save(outdir/(name+".png"))
        layers.append(layer)
    _board(data["title"], layers, (data["before"],data["after"])).save(outdir/"compare.png")
    (outdir/"metrics.json").write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding="utf8")
    return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ("image","truth","before","after","outdir"):
        parser.add_argument(arg, type=Path)
    args = parser.parse_args()
    docs = [json.loads(p.read_text(encoding="utf8")) for p in (args.truth,args.before,args.after)]
    compare(args.image, *docs, args.outdir)
