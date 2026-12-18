"""Optional on-device furniture proposals. Only fixed loopback, no remote API."""
import base64
import http.client
import json
import math
import time
from io import BytesIO

import cv2
from PIL import Image

MODEL = "unsloth/Qwen4-35B-A3B-GGUF:UD-Q4_K_M"
GENERAL = """找出这张建筑平面图里画出的每一件家具，输出紧贴家具自身边缘的矩形框。按房间从上到下逐件找。只检测床 bed、沙发 sofa、餐桌和茶台 table、餐椅和凳子 chair、卧室衣柜 wardrobe、床头柜 nightstand、书桌 desk、茶几 coffee。餐桌只框桌面，单独框它四周的每一把椅子；双人床的靠枕属于床，两旁小柜要单独框。不要标地毯、厨卫设备、门、窗、文字、房间本身。
只返回紧凑JSON，示例 {"items":[["bed",100,150,220,300,"L"],["nightstand",100,110,140,145,"N"]]}。
每行数组为 英文类别,左,上,右,下,靠背所在侧。坐标归一化到整张图片0到1000。最后的字母指枕头、床头板、沙发靠背、椅背或衣柜背板位于这个矩形的哪一侧：上T，下B，左L，右R；桌、茶几、床头柜用N。禁止额外字段。
"""
BEDROOM = """这是一张平面户型图。专门检查每个卧室，找出图上真实画出的床、床头柜、卧室衣柜。看枕头和铺盖辨认床，成对的床头柜在枕头两旁。衣柜为贴墙的长窄矩形，常带斜叉分格。不要包含厨房橱柜、卫浴设备、茶几、餐桌或窗帘。检测框紧贴物体本身，床不要包含床头柜或地毯。只输出紧凑JSON，例如 {"items":[["bed",100,200,310,450,"L"],["nightstand",100,140,140,200,"N"],["wardrobe",320,120,390,430,"R"]]} 。每行是英文类型,左,上,右,下,床头枕头或柜背位于矩形的哪一侧。整图归一化0到1000，T上 B下 L左 R右 N无方向。无则输出空数组。禁止额外字段。
"""
DINING = """这是正视住宅平面图的餐厅局部。逐个框出餐桌桌面以及围坐在这张桌子四周的每把座椅。按顺时针分别框每一把，斜着摆放的椅子也要各有独立的紧密外接框。注意圆桌上下左右及斜方的各把椅子。不要把地毯、文字、阴影、厨具算作桌面，不要标注无关物体。仅返回紧凑JSON，如 {"items":[["table",300,340,700,660,"N"],["chair",410,150,560,320,"T"]]}。每个数组为英文类别、左、上、右、下、椅背方位。整张图左上0,0右下1000,1000。椅背在上T,下B,左L,右R，桌面N。
"""
KINDS = ("bed","nightstand","wardrobe","sofa","chair","desk","coffee","table")
ROT = {"T":0,"R":90,"B":180,"L":270,"N":None,"TR":45,"BR":135,"BL":225,"TL":315}


def _request(path, payload=None, timeout=2):
    # No proxy, redirects or remote model names. Limit reply size before JSON decoding.
    conn = http.client.HTTPConnection("127.0.0.1", 8000, timeout=timeout)
    try:
        body = json.dumps(payload, ensure_ascii=False).encode() if payload else None
        conn.request("POST" if payload else "GET", path, body, {"Content-Type":"application/json"})
        response = conn.getresponse()
        if response.status != 200:
            raise ValueError("本机视觉服务未返回结果")
        doc = json.loads(response.read(262145))
        if not isinstance(doc,dict):
            raise ValueError("无法解析本机服务返回的数据")
        return doc
    finally:
        conn.close()


def find_local_model():
    for item in _request("/v1/models").get("data", []):
        if isinstance(item,dict) and item.get("id")==MODEL and item.get("vision") is True:
            return MODEL
    return None


def parse(raw):
    doc = json.loads(raw)
    rows = doc.get("items") if isinstance(doc,dict) else None
    if not isinstance(rows,list) or len(rows)>120:
        raise ValueError("未返回家具数组")
    result = []
    for row in rows:
        if not isinstance(row,list):
            continue
        if len(row)==3 and isinstance(row[1],list):
            row = [row[0],*row[1],row[2]]
        if len(row)!=6 or row[0] not in KINDS or not isinstance(row[5],str) or row[5] not in ROT:
            continue
        if not all(type(v) in (int,float) and 0<=v<=1000 for v in row[1:5]):
            continue
        if row[1]<row[3] and row[2]<row[4]:
            result.append(row)
    if rows and not result:
        raise ValueError("无有效的家具坐标")
    return result


def _ask(model, im, text, deadline):
    buf = BytesIO()
    im.save(buf,"PNG")
    url = "data:image/png;base64,"+base64.b64encode(buf.getvalue()).decode()
    content = [dict(type="image_url",image_url=dict(url=url)),dict(type="text",text=text)]
    payload = dict(model=model,messages=[dict(role="user",content=content)],temperature=0,
                   response_format={"type":"json_object"},max_tokens=1600,
                   chat_template_kwargs={"enable_thinking":False},reasoning_effort="low")
    for attempt in range(2):
        remaining = deadline-time.monotonic()
        if remaining < 1:
            raise TimeoutError()
        data = _request("/v1/chat/completions",payload,timeout=min(56,remaining))
        try:
            return parse(data["choices"][0]["message"]["content"])
        except ValueError:
            if attempt:
                raise
            content[1]["text"] += "严格按示例返回 items 下的六列数组，不能增加字段。"


def _dining_region(rows, size):
    """Revisit only the densest group. Include a margin around chair backs."""
    w,h = size
    chairs = [r for r in rows if r[0]=="chair"]
    def near(a,b):
        return max(abs((a[1]+a[3]-b[1]-b[3])*w),
                   abs((a[2]+a[4]-b[2]-b[4])*h)) < max(w,h)*340
    group = max(([c for c in chairs if near(q,c)] for q in chairs),key=len,default=[])
    if len(group)<4:
        return None
    x = min(c[1] for c in group)*w/1000
    y = min(c[2] for c in group)*h/1000
    r = max(c[3] for c in group)*w/1000
    b = max(c[4] for c in group)*h/1000
    m = max(r-x,b-y)*.21
    if min(r-x,b-y)<24:
        return None
    return max(0,round(x-m)),max(0,round(y-m)),min(w,round(r+m)),min(h,round(b+m))


def project_crop(rows, roi, size):
    x,y,r,b = roi
    w,h = size
    def px(v):
        return round((x*1000+v*(r-x))/w,3)
    def py(v):
        return round((y*1000+v*(b-y))/h,3)
    return [[k,px(i),py(j),px(u),py(v),side] for k,i,j,u,v,side in rows
            if k in ("chair","table")]


def scan(bgr):
    """Full plan, bedroom check and an optional high-resolution dining crop."""
    scans = []
    deadline = time.monotonic()+112
    try:
        model = find_local_model()
        if not model:
            return scans, "unavailable"
        source = Image.fromarray(cv2.cvtColor(bgr,cv2.COLOR_BGR2RGB))
        im = source.copy()
        im.thumbnail((1120,1120))
        for text in (GENERAL,BEDROOM):
            scans.append(_ask(model,im,text,deadline))
        roi = _dining_region(scans[0],source.size)
        if roi:
            crop = source.crop(roi)
            crop = crop.resize((768,round(768*crop.height/crop.width)))
            crop.thumbnail((896,896))
            scans.append(project_crop(_ask(model,crop,DINING,deadline),roi,source.size))
    except (OSError,http.client.HTTPException,ValueError,TypeError,IndexError,KeyError,RecursionError) as exc:
        if not scans and isinstance(exc,ConnectionRefusedError):
            return [], "unavailable"
        return scans, "partial" if scans else "failed"
    return scans, "ok"


# Loose bounds on the short and long sides in millimetres. These filter room
# outlines, line fragments and tiny fixtures, not the exact catalogue sizes.
LIMITS = {
    "bed": (700,2450,1350,3100), "wardrobe": (220,1040,820,5400),
    "nightstand": (200,850,245,1050), "chair": (230,920,270,1160),
    "table": (470,2250,650,3700), "desk": (300,1300,740,3400),
    "coffee": (300,1750,450,2400), "sofa": (465,2100,600,5100)
}


def _boxes(gray, scale, rows):
    h,w = gray.shape
    for kind,l,t,r,b,side in rows:
        x0,y0,x1,y1 = l*w/1000,t*h/1000,r*w/1000,b*h/1000
        dx,dy = x1-x0,y1-y0
        small,big = sorted((dx*scale,dy*scale))
        low,high,lo,hi = LIMITS[kind]
        # Several pixels on a thumbnail may represent a large fraction of a chair.
        tol = min(scale*4,high*.16)
        if not (low-tol<=small<=high+tol and lo-tol<=big<=hi+tol):
            continue
        # An unmarked piece of blank floor isn't a symbol.
        patch = gray[int(y0):math.ceil(y1),int(x0):math.ceil(x1)]
        if cv2.meanStdDev(patch)[1].item() < 3:
            continue
        yield dict(kind=kind,cx=(x0+x1)/2,cy=(y0+y1)/2,dx=dx,dy=dy,side=ROT[side])


def _near(item, others, kinds, gap):
    """Find adjacent boxes by edge distance, then break ties by centre distance."""
    candidates = []
    for other in others:
        if other["kind"] not in kinds:
            continue
        x,y = other["cx"]-item["cx"],other["cy"]-item["cy"]
        u,v = (item["dx"]+other["dx"])/2,(item["dy"]+other["dy"])/2
        distance = math.hypot(max(0,abs(x)-u),max(0,abs(y)-v))
        if distance<=gap:
            candidates.append((distance,math.hypot(x,y),x,y,other))
    return sorted(candidates,key=lambda c:c[:2])


def _towards(x,y):
    if abs(x)>abs(y):
        return 270 if x>0 else 90
    return 0 if y>0 else 180


def _heading(item, boxes, scale):
    kind = item["kind"]
    angle = item["side"]
    w,h = item["dx"],item["dy"]
    if kind in ("table","coffee","nightstand"):
        return 90 if h>w else 0
    if kind=="bed":
        # Nightstands flank the headboard. The line between them resolves
        # square beds even if the pillow is hidden behind a room label.
        stands = _near(item,boxes,{"nightstand"},440/scale)
        for _,_,x,y,_ in stands:
            for _,_,u,v,_ in stands:
                if x*u<0 and abs(x-u)>.72*w and abs(y-v)<.25*h and abs(y+v)>.32*h:
                    return 0 if y<0 else 180
                if y*v<0 and abs(y-v)>.72*h and abs(x-u)<.25*w and abs(x+u)>.32*w:
                    return 270 if x<0 else 90
        if stands and angle is None:
            _,_,x,y,_ = stands[0]
            if abs(x)/w>abs(y)/h and abs(y)>.16*h:
                return 0 if y<0 else 180
            if abs(x)>.16*w:
                return 270 if x<0 else 90
    if kind=="wardrobe":
        # Closets on opposite sides of a narrow dressing room face the aisle.
        for _,_,x,y,other in _near(item,boxes,{"wardrobe"},1800/scale):
            ow,oh = other["dx"],other["dy"]
            if h>w*2 and oh>ow*2 and abs(y)<min(h,oh)*.38 and abs(x)>1.6*max(w,ow):
                return 270 if x>0 else 90
            if w>h*2 and ow>oh*2 and abs(x)<min(w,ow)*.38 and abs(y)>1.6*max(h,oh):
                return 0 if y>0 else 180
    if kind in ("chair","sofa","wardrobe","desk"):
        targets, gap = {"chair":({"table","desk","coffee"},580), "sofa":({"coffee"},1550),
                        "wardrobe":({"bed"},2300), "desk":({"chair"},480)}[kind]
        for _,_,x,y,other in _near(item,boxes,targets,gap/scale):
            if kind=="chair":
                tw,th = other["dx"],other["dy"]
                if other["kind"]=="table" and abs(tw-th)<tw*.17:
                    radial = round(math.degrees(math.atan2(-x,y))/5)*5 % 360
                    if abs((radial+45)%90-45)>15:
                        return radial
                # Compare with the table sides rather than aiming all chairs
                # towards the centre of a long table.
                return _towards(x/tw,y/th)
            # A tall narrow cabinet or sofa faces across its short axis.
            if h>w*1.18 and abs(x)>w*.5:
                return 270 if x>0 else 90
            if w>h*1.18 and abs(y)>h*.5:
                return 0 if y>0 else 180
            if kind=="sofa" and max(w,h)<1.18*min(w,h):
                return _towards(x,y)
    if kind=="bed" and max(w,h)>min(w,h)*1.35:
        if angle is None or (angle%180==0)!=(h>w):
            return 0 if h>w else 270
    if kind in ("wardrobe","sofa","desk") and max(w,h)>min(w,h)*1.18:
        if angle is None or (angle%180==0)!=(w>h):
            return 0 if w>h else 270
    return angle or 0


def _catalog_key(kind, width, depth):
    if kind=="bed":
        return min(("bed12","bed15","bed18","bed20"),key=lambda k:abs(int(k[3:])*100-width))
    if kind=="sofa":
        return "armchair" if width<1200 else "loveseat" if width<1950 else "sofa"
    if kind in ("coffee","table"):
        square = abs(width-depth)<width*.14
        if kind=="coffee":
            return "roundCoffee" if square else "coffeeTable"
        return "roundTable" if square else "longTable" if width>2050 else "diningTable"
    return kind


def detect(bgr, scale, primary, bedrooms=(), dining=(), *, native=()):
    from furnish import _duplicate
    gray = cv2.cvtColor(bgr,cv2.COLOR_BGR2GRAY)
    # Merge the two passes before assessing orientation. The second pass
    # cannot introduce non-bedroom objects unsupported by the full plan.
    boxes = []
    rows = primary + [row for row in bedrooms if row[0] in ("bed","nightstand","wardrobe")]
    proposals = list(_boxes(gray,scale,rows))
    detail = list(_boxes(gray,scale,dining))
    tables = [d for d in detail if d["kind"]=="table"]
    if len(tables)==1 and len(detail)>=4:
        table = tables[0]
        seats = [c for *_,c in _near(table,detail,{"chair"},460/scale)]
        if len(seats)>=3 and _near(table,proposals,{"chair"},460/scale):
            # Only supersede a supported group, not isolated furniture elsewhere.
            proposals = [b for b in proposals if b["kind"] not in ("chair","table")
                         or not _near(b,tables,{"table"},520/scale)]
            proposals = [table,*seats,*proposals]
    for box in proposals:
        footprint = dict(key=box["kind"],cx=box["cx"],cy=box["cy"],width=box["dx"],depth=box["dy"],rot=0)
        if any(_duplicate(footprint,other["footprint"]) for other in boxes):
            continue
        boxes.append(dict(**box,footprint=footprint))
    anchors = list(boxes)
    for item in native:
        if item["key"] in ("bed12","bed15","bed18","bed20"):
            w,h = item["width"],item["depth"]
            if item["rot"]%180:
                w,h = h,w
            anchors.append(dict(kind="bed",cx=item["cx"],cy=item["cy"],dx=w,dy=h))
    hits = []
    for obj in boxes:
        kind = obj["kind"]
        if kind=="nightstand" and (max(obj["dx"],obj["dy"])>1.95*min(obj["dx"],obj["dy"])
                                   or not _near(obj,anchors,{"bed"},480/scale)):
            continue
        if kind=="chair" and min(obj["dx"],obj["dy"])*scale<400 and not _near(
                obj,anchors,{"desk","table","coffee","sofa"},800/scale):
            continue
        angle = _heading(obj,anchors,scale)
        w,d = obj["dx"],obj["dy"]
        if angle%90:
            # For diagonal seats the detected box includes the rotated corners.
            a = math.radians(angle)
            w = d = (w+d)/(2*(abs(math.cos(a))+abs(math.sin(a))))
        elif angle%180:
            w,d = d,w
        key = _catalog_key(kind,w*scale,d*scale)
        choices = {"wardrobe":["cabSlide","cabWardrobe"],"desk":["diningTable"],
                   "table":["desk"],"chair":["armchair","stool"],"coffee":["roundCoffee","coffeeTable"]}
        hits.append(dict(key=key, cx=obj["cx"],cy=obj["cy"],width=w,depth=d,rot=angle,
                         score=0,vision=True,adjusted=obj["side"] not in (None,angle),
                         alternatives=[k for k in choices.get(kind,[]) if k!=key]))
    return hits
