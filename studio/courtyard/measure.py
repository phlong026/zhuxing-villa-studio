"""Independent outline measurements for the four 溪庭 reference renders.

Only wall corners are manually marked, in 1536 x 1024 reference coordinates.
All opening boxes, railing features, relative positions and rows come from pixels.
"""
import argparse
from hashlib import sha256
import json
from pathlib import Path

import cv2
import numpy as np


# Clockwise from the upper-left, as seen in each source image. On oblique views
# these delimit only the side plane. They exclude the overlapping front facade.
CORNERS = {
    "front": [(175, 292), (1359, 292), (1359, 875), (175, 875)],
    "rear": [(176, 292), (1359, 292), (1359, 856), (176, 856)],
    "left": [(159, 402), (452, 230), (452, 844), (159, 803)],
    "right": [(1073, 255), (1401, 448), (1401, 800), (1073, 848)],
}


def geometry(box, transform):
    """Convert the bounding box centre and mid-edge points to wall coordinates."""
    x0, y0, x1, y1 = box
    cx, cy = (x0+x1)/2, (y0+y1)/2
    points = np.float32([[(cx, cy), (x0, cy), (x1, cy), (cx, y0), (cx, y1)]])
    p, left, right, top, bottom = cv2.perspectiveTransform(points, transform)[0]
    return {
        "bbox_px": box,
        "center_ratio": round(float(p[0]), 4),
        "width_ratio": round(float(right[0]-left[0]), 4),
        "center_y_ratio": round(float(p[1]), 4),
        "height_ratio": round(float(bottom[1]-top[1]), 4),
    }


def balcony_and_frame(gray, box, transform):
    """Separate rails spanning the lower part from dark vertical glazing frames."""
    x0, y0, x1, y1 = box
    patch = gray[y0:y1, x0:x1]
    height, width = patch.shape
    rows = np.flatnonzero((patch < 120).mean(axis=1) > .96)
    rails = rows[rows > height*.38]
    if not len(rails) or rails[-1]-rails[0] < height*.23:
        return None
    # The glazing extends behind the railing. Only the strip above the first
    # rail is clear enough to estimate its two jambs and intermediate mullions.
    columns = np.flatnonzero((patch[:rails[0]] < 75).mean(axis=0) > .88)
    jambs = [run for run in np.split(columns, np.where(np.diff(columns) > 1)[0]+1)
             if len(run) >= width*.008]
    if len(jambs) < 3:
        return None
    left, right = x0+int(jambs[0][0]), x0+int(jambs[-1][-1])+1
    if not .4*width < right-left < .86*width:
        return None
    railing = geometry([x0, y0+int(rails[0]), x1, y0+int(rails[-1])+1], transform)
    railing["evidence"] = "多道横向暗线横跨组合框，栏杆宽于上部可见玻璃门框。下边界按最下方暗线估计，未量阳台出挑。"
    return railing, [left, y0, right, y1]


def analyze(image, view):
    height, width = image.shape[:2]
    corners = np.rint(np.array(CORNERS[view])*[width/1536, height/1024]).astype(np.int32)
    transform = cv2.getPerspectiveTransform(corners.astype(np.float32),
                                           np.float32([[0, 0], [1, 0], [1, 1], [0, 1]]))
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    wall = cv2.fillConvexPoly(np.zeros_like(gray), corners, 1)
    dark = wall & (gray < 85).astype(np.uint8)
    merged = cv2.morphologyEx(dark, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    contours, _ = cv2.findContours(merged, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    openings, balcony = [], None
    for contour in contours:
        x, y, w, h = cv2.boundingRect(contour)
        fill = cv2.contourArea(contour)/(w*h)
        if fill < .55:
            continue
        box = [x, y, x+w, y+h]
        item = geometry(box, transform)
        if not (.07 < item["width_ratio"] < .48 and .19 < item["height_ratio"] < .49):
            continue
        item["kind"] = "window_candidate"
        if view == "front" and abs(item["center_ratio"]-.5) < .12:
            b, _, r, _ = cv2.mean(image[y:y+h, x:x+w])
            if item["center_y_ratio"] > .6 and r-b > 25:
                # Reddish wood can connect to neighbouring porch shadows. Trim
                # columns without a persistent dark vertical edge or door panel.
                cols = np.flatnonzero((gray[y:y+h, x:x+w] < 95).mean(axis=0) > .74)
                if len(cols):
                    item = geometry([x+int(cols[0]), y, x+int(cols[-1])+1, y+h], transform)
                item["kind"] = "entry_candidate"
                item["mean_red_minus_blue"] = round(r-b, 1)
            elif item["center_y_ratio"] < .4:
                result = balcony_and_frame(gray, box, transform)
                if result:
                    balcony, frame = result
                    item = geometry(frame, transform)
                    item["kind"] = "balcony_opening_candidate"
        item["contour_fill"] = round(fill, 3)
        if view in ("left", "right"):
            u = item["center_ratio"]
            item["front_to_rear_ratio"] = round(1-u if view == "left" else u, 4)
        openings.append(item)

    # Infer the number of opening rows instead of presupposing a floor split.
    # No detections yield an unknown number of floors.
    rows = []
    for item in sorted(openings, key=lambda value: -value["center_y_ratio"]):
        if not rows or rows[-1][0]["center_y_ratio"]-item["center_y_ratio"] > .19:
            rows.append([])
        item["floor"] = len(rows)
        rows[-1].append(item)
    return {
        "size_px": [width, height],
        "manual_wall_corners_px": corners.tolist(),
        "inferred_levels": len(rows) or None,
        "window_candidates_by_floor": [sum(o["kind"] == "window_candidate" for o in row) for row in rows],
        "openings": sorted(openings, key=lambda o: (o["floor"], o["center_ratio"])),
        "balcony": balcony,
    }


def report(directory):
    views = {}
    for view in CORNERS:
        path = directory / (view + ".png")
        data = path.read_bytes()
        image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
        if image is None:
            raise ValueError(f"无法解码 {path.name}")
        views[view] = {"file": path.name, "sha256": sha256(data).hexdigest(), **analyze(image, view)}
    return {
        "method": "溪庭四图专项交叉验证。人工在原图标出墙面四角，侧视图只取可见侧墙。灰度 < 85，3×3 闭运算，筛选填充率和相对尺寸合适的外轮廓。用四角单应矩阵归一化开口中心和边中点，按纵坐标聚类推测楼层。",
        "coordinates": "bbox_px 为原图左上原点 [左, 上, 右, 下]，右下不含。center_ratio 按观察者从图左到右，center_y_ratio 从上到下。侧面另给前墙到后墙的 front_to_rear_ratio。各视图独立，背立面与正立面对齐时需左右翻转。",
        "interpretation": "window_candidate 为窗候选。首层中央暖色暗面为 entry_candidate，二层中央有横栏遮挡且可见竖框的开口为 balcony_opening_candidate。balcony 框只量可见栏杆。窗数按一层、二层顺序给出，不含两类门候选。",
        "limits": "人工标定与灰度阈值仅适用于本组图。contour_fill 是原始外轮廓面积与包围框面积之比，不是识别置信度。遮挡、阴影和斜透视会影响边界，正面二层中央下沿按遮挡范围估计。照片不提供尺度，不能由此确定实际进深、开口毫米数、房间布局或承重结构。楼层按可见开口行推测，门窗用途与阳台仍需人工确认。",
        "opencv": cv2.__version__,
        "views": views,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="只读测量溪庭四张立面原图，导出检测结果")
    parser.add_argument("directory", type=Path, help="含 front、rear、left、right 四个 PNG 的目录")
    parser.add_argument("-o", "--output", type=Path, required=True)
    args = parser.parse_args()
    payload = report(args.directory)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
