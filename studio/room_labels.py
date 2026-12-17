"""Read plan labels and verify overall dimensions with optional macOS Vision OCR."""
import json
from pathlib import Path
import subprocess
import sys

import numpy as np


ROOM_NAMES = set("""
客厅 起居室 大厅 堂屋 祠堂 家庭厅 会客厅 门厅 玄关 过厅 走廊 过道 回廊 楼梯 楼梯间 电梯 电梯厅 挑空
餐厅 餐厨 厨房 中厨 西厨 中厨房 西厨房 早餐厅 水吧 吧台 储藏间 储物间 杂物间 储藏室 储物室
卧室 主卧 主卧室 次卧 次卧室 客卧 客房 长辈房 老人房 父母房 儿童房 女儿房 男孩房 保姆房 套房
卫生间 洗手间 公卫 主卫 客卫 次卫 公共卫生间 浴室 盥洗室 淋浴间 干区 湿区 衣帽间 更衣室
书房 工作室 办公室 学习室 茶室 茶厅 棋牌室 娱乐室 影音室 视听室 休闲厅 健身房 健身区 台球室
阳台 生活阳台 景观阳台 露台 庭院 内院 前院 后院 花园 天井 门廊 雨棚 车库 车位 设备间 洗衣房 家政间
""".split())


def room_name(text):
    # A common OCR substitution in small stair labels. Match whole words only.
    parts = "".join(text.split()).replace("＋", "+").split("+")
    names = ["楼梯" if part == "楼様" else part for part in parts]
    if len(names) <= 3 and all(name in ROOM_NAMES for name in names):
        return " + ".join(names)
    return None


def read_text(image: Path) -> tuple[list[dict], str]:
    if sys.platform != "darwin":
        return [], "当前系统不支持本机中文房名识别，可手动命名。"
    try:
        script = Path(__file__).with_suffix(".js")
        result = subprocess.run(
            ["/usr/bin/osascript", "-l", "JavaScript", str(script), str(image.resolve())],
            check=True, capture_output=True, encoding="utf-8", timeout=25)
        items = json.loads(result.stdout)
        marks = [item for item in items if isinstance(item["text"], str)
                 and 0 <= item["x"] <= 1 and 0 <= item["y"] <= 1 and item["confidence"] >= .25]
    except subprocess.TimeoutExpired:
        return [], "本机房名识别超时，已保留墙体和门窗结果，可手动命名。"
    except (OSError, subprocess.CalledProcessError, ValueError, TypeError, KeyError, AttributeError):
        return [], "本机房名识别未完成，可手动命名。"
    return marks, ""


def project_labels(marks, size, underlay):
    width, height = size
    scale = underlay["mmPerPx"]
    labels = []
    for item in marks:
        name = room_name(item["text"])
        if name:
            at = [round(underlay["x"] + item["x"] * width * scale),
                  round(underlay["y"] + item["y"] * height * scale)]
            labels.append({"name": name, "at": at})
    return labels


def dimension_width(marks, gray, bounds, estimate):
    """Only trust a centred millimetre label with a matching full-width dimension line."""
    left, top, right, bottom = bounds
    h, w = gray.shape
    span = right - left
    margin = max(4, round(span * .02))
    if left < margin or right + margin > w:
        return None
    readings = set()
    for mark in marks:
        text = mark["text"].strip().replace("，", ",")
        digits = text.replace(",", "")
        if not (digits.isascii() and digits.isdecimal() and 4 <= len(digits) <= 5):
            continue
        value = int(digits)
        if (text not in (str(value), format(value, ",")) or mark["confidence"] < .5
                or not 2000 <= value <= 60000 or abs(value-estimate) > estimate * .15):
            continue
        x, y = mark["x"] * w, round(mark["y"] * h)
        if abs(x - (left + right) / 2) > span * .018 or top <= y <= bottom:
            continue
        # Reject partial dimensions, title rules and page frames crossing the endpoints.
        scan = gray[max(0, y-margin):min(h, y+margin+1), left-margin:right+margin] < 212
        continuous = scan[:, margin:-margin].mean(axis=1) > .91
        bounded = (scan[:, :margin].mean(axis=1) < .25) & (scan[:, -margin:].mean(axis=1) < .25)
        if np.any(continuous & bounded):
            readings.add(value)
    return readings.pop() if len(readings) == 1 else None
