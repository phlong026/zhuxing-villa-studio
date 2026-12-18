"""本机单用户原型。原图与识图过程文件仅存活于本次请求。"""
import argparse
import io
import json
import subprocess
import sys
import tempfile
import threading
import webbrowser
from uuid import UUID
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from urllib.request import urlopen

import fitz
from PIL import Image, ImageOps

from editor import adapt


STUDIO = Path(__file__).resolve().parent
ROOT = STUDIO.parent
PORT = 8976
MAX_BODY = 24 * 1024 * 1024
STATIC = {"/": "index.html", "/app.js": "app.js", "/app.css": "app.css",
          "/villa.png": "villa.png"}
TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
         ".js": "text/javascript; charset=utf-8", ".png": "image/png"}
# PyMuPDF 不并行处理多份文档，同时限制本机识图进程的峰值内存。
BUSY = threading.Lock()


class InputError(Exception):
    pass


def number(query, key, lo, hi, default=None):
    if key not in query:
        return default
    raw = query[key][0]
    if not raw.isdecimal() or len(raw) > 6 or not lo <= int(raw) <= hi:
        raise InputError("尺寸或页码超出支持范围，请检查后重试。")
    return int(raw)


def page_png(data, page):
    try:
        with fitz.open(stream=data, filetype="pdf") as doc:
            if not doc.is_pdf or doc.needs_pass or not 1 <= page <= len(doc):
                raise InputError("页码不存在或 PDF 已加密，请改用清晰的截图。")
            sheet = doc[page - 1]
            scale = 3000 / max(1, sheet.rect.width, sheet.rect.height)
            pix = sheet.get_pixmap(matrix=fitz.Matrix(scale, scale), alpha=False)
            return pix.tobytes("png"), len(doc)
    except (RuntimeError, ValueError, fitz.FileDataError, fitz.EmptyFileError) as exc:
        raise InputError("这份 PDF 无法读取，请用单层平面截图。") from exc


def prepare(data, path):
    try:
        with Image.open(io.BytesIO(data), formats=["JPEG", "PNG", "WEBP"]) as src:
            if min(src.size) < 180 or src.width * src.height > 40_000_000:
                raise InputError("图片每边至少 180 像素，总像素不超过 4000 万。")
            src.thumbnail((3600, 3600))
            im = ImageOps.exif_transpose(src)
            if "A" in im.getbands() or "transparency" in im.info:
                rgba = im.convert("RGBA")
                im = Image.new("RGB", im.size, "white")
                im.paste(rgba, mask=rgba.getchannel("A"))
            if min(im.size) < 180:
                raise InputError("图纸过长，请先框选一层平面。")
            im = im.convert("RGB")
            im.info.clear()
            im.save(path)
    except (OSError, ValueError, Image.DecompressionBombError) as exc:
        raise InputError("无法读取图片，请换用清晰的 JPG、PNG 或 WebP。") from exc


def build(folder, spec, report, debug):
    source = folder / "spec.json"
    target = folder / "model.html"
    for floor in spec.get("floors") or [spec]:
        floor.update(phase="original", autoElec=False)
    if spec.get("floors"):
        report["heights"] = [floor["height"] for floor in spec["floors"]]
    else:
        report["height"] = spec["height"]
    source.write_text(json.dumps(spec, ensure_ascii=False), encoding="utf-8")
    command = [sys.executable, "-B", str(ROOT / "scripts/build.py"), str(source), "-o", str(target)]
    if not report.get("example"):
        command.append("--detail-underlay")
    subprocess.run(command, capture_output=True, check=True, timeout=15)
    html = adapt(target.read_text(encoding="utf-8"), debug=debug)
    css = "\n".join((STUDIO / file).read_text(encoding="utf-8") for file in ("editor.css", "sizing.css", "edit3d.css"))
    js = "\n".join((STUDIO / file).read_text(encoding="utf-8") for file in ("toolbar.js", "sizing-panel.js"))
    html = html.replace("</head>", "<style>" + css + "</style></head>", 1)
    html = html.replace("</body>\n</html>", "<script>" + js + "</script></body>\n</html>")
    if "studioTools" not in html:
        raise RuntimeError("模板工具栏插入失败")
    return {"report": report, "editor": html}


def example(debug):
    reference = ROOT / "reference"
    spec = json.loads((reference / "example-spec.json").read_text(encoding="utf-8"))
    spec["underlay"]["image"] = str(reference / "example-input.jpg")
    spec["name"] = "三室两卫 · 已校示例"
    openings = [o for wall in spec["walls"] for o in wall.get("openings", [])]
    windows = sum("window" in o["type"].lower() for o in openings)
    report = dict(example=True, width=12340, estimated=False, warnings=[],
                  walls=len(spec["walls"]), doors=len(openings)-windows, windows=windows)
    with tempfile.TemporaryDirectory() as work:
        return build(Path(work), spec, report, debug)


def recognize(data, query, debug):
    width = number(query, "width", 2000, 60000)
    height = number(query, "height", 2000, 6000, 3200)
    with tempfile.TemporaryDirectory(prefix="villa-") as work:
        folder = Path(work)
        image = folder / "plan.png"
        prepare(data, image)
        args = [sys.executable, "-B", str(STUDIO / "recognize.py"), str(image), work, "--read-text"]
        furniture = number(query, "furniture", 0, 1, 1)
        vision = number(query, "vision", 0, 1, 0) and furniture
        run = None
        if vision:
            if "visionRun" in query:
                try:
                    run = str(UUID(query["visionRun"][0]))
                except ValueError as exc:
                    raise InputError("无效的识别记录编号。") from exc
            args.append("--vision")
        if not furniture:
            args.append("--no-furniture")
        if width:
            args.extend(["--width", str(width)])
        result = subprocess.run(args, capture_output=True, timeout=170 if vision else 73, text=True)
        if result.returncode:
            message = result.stderr.strip().splitlines()[-1:] or [""]
            if not message[0] or message[0][0].isascii() or len(message[0]) > 140 or "/" in message[0]:
                raise InputError("未能识别，请框选单层户型，尽量保留完整的外墙。")
            raise InputError(message[0])
        spec = json.loads((folder / "spec.json").read_text(encoding="utf-8"))
        report = json.loads((folder / "report.json").read_text(encoding="utf-8"))
        if run and spec.get("studioVision"):
            spec["studioVisionRun"] = run
        # Preserve OCR anchors separately from the editable room names.
        report["labels"] = spec["rooms"]
        report["other"] = sum(len(wall.get("openings", [])) for wall in spec["walls"]) - report["doors"] - report["windows"]
        spec.update(name="乡墅平面 · 识别草稿", height=height)
        return build(folder, spec, report, debug)


class StudioHandler(BaseHTTPRequestHandler):
    timeout = 30

    def respond(self, status, body, mime="application/json; charset=utf-8", **headers):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy",
                         "default-src 'self'; frame-ancestors 'self'; object-src 'none'; "
                         "img-src 'self' data: blob:; script-src 'self' 'unsafe-inline' blob:; "
                         "style-src 'self' 'unsafe-inline'; font-src 'self' data:; worker-src blob:; "
                         "connect-src 'self' blob: data:; base-uri 'none'; form-action 'none'")
        for key, value in headers.items():
            self.send_header(key, str(value))
        self.end_headers()
        self.wfile.write(body)

    def local(self):
        return self.headers.get("Host") == f"127.0.0.1:{self.server.server_port}"

    def do_GET(self):
        if not self.local():
            return self.respond(403, {"error": "请使用本机地址。"})
        url = urlsplit(self.path)
        if url.path in STATIC:
            path = STUDIO / STATIC[url.path]
            return self.respond(200, path.read_bytes(), TYPES[path.suffix])
        if url.path == "/building":
            from building_demo import build_page
            try:
                return self.respond(200, build_page(build).encode(), TYPES[".html"])
            except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
                print("三层样例生成失败", type(exc).__name__, file=sys.stderr)
                return self.respond(500, {"error": "整栋样例生成失败，请检查工作台版本。"})
        if url.path == "/health":
            return self.respond(200, {"service": "villa-plan-studio"})
        if url.path == "/api/example":
            return self.job(lambda: example(url.query == "debug"))
        return self.respond(404, {"error": "找不到该资源"})

    def do_POST(self):
        origin = f"http://127.0.0.1:{self.server.server_port}"
        if not self.local() or self.headers.get("Origin") != origin or self.headers.get("X-Studio") != "1":
            return self.respond(403, {"error": "只接受本机工作台的请求。"})
        url = urlsplit(self.path)
        if url.path not in ("/api/recognize", "/api/page"):
            return self.respond(404, {"error": "未知操作"})
        raw = self.headers.get("Content-Length", "")
        if not raw.isdecimal() or len(raw) > 9 or not 0 < int(raw) <= MAX_BODY:
            return self.respond(413, {"error": "请选择不超过 24 MB 的非空文件。"})
        data = self.rfile.read(int(raw))
        query = parse_qs(url.query)
        if url.path == "/api/page":
            return self.job(lambda: page_png(data, number(query, "page", 1, 9999, 1)))
        self.job(lambda: recognize(data, query, "debug" in query))

    def job(self, action):
        if not BUSY.acquire(blocking=False):
            return self.respond(429, {"error": "正在处理另一张图，请稍后再试。"})
        try:
            result = action()
        except InputError as exc:
            return self.respond(400, {"error": str(exc)})
        except subprocess.TimeoutExpired:
            return self.respond(408, {"error": "处理超时，请缩小框选范围或换一张清晰的单层图。"})
        except Exception as exc:
            print("本机生成失败", type(exc).__name__, file=sys.stderr)
            return self.respond(500, {"error": "生成失败，请用单层平面图重试，或检查启动窗口。"})
        finally:
            BUSY.release()
        if isinstance(result, tuple):
            return self.respond(200, result[0], "image/png", **{"X-Pages":result[1]})
        self.respond(200, result)

    def log_message(self, fmt, *args):
        # 不记录上传名称、图纸数据或尺寸参数。
        if len(args) >= 2:
            print(self.command, args[1], flush=True)


def local_server(port):
    return ThreadingHTTPServer(("127.0.0.1", port), StudioHandler)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--open", action="store_true", help="启动后在默认浏览器打开")
    parser.add_argument("--port", type=int, default=PORT)
    args = parser.parse_args()
    url = f"http://127.0.0.1:{args.port}/"
    try:
        app = local_server(args.port)
    except OSError as exc:
        try:
            with urlopen(url + "health", timeout=2) as existing:
                ours = json.loads(existing.read(100))["service"] == "villa-plan-studio"
        except (OSError, ValueError, KeyError):
            ours = False
        if not ours:
            sys.exit(f"端口 {args.port} 已被其他程序使用，请改用 --port 指定空闲端口。")
        if args.open:
            webbrowser.open(url)
        sys.exit(0)
    print("乡墅工作台已启动", url, "  保留本窗口即可使用，按 Control+C 停止。", flush=True)
    if args.open:
        webbrowser.open(url)
    with app:
        try:
            app.serve_forever()
        except KeyboardInterrupt:
            print("工作台已停止。")
