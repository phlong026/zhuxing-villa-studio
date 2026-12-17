#!/bin/zsh
# 在本机启动，不安装依赖，不修改终端配置。
set -eu
cd "${0:A:h}"
for python_bin in /opt/homebrew/bin/python3.11 /usr/local/bin/python3.11 python3.11 python3; do
  if "$python_bin" -c 'import cv2, fitz, numpy, PIL' 2>/dev/null; then
    exec "$python_bin" -B studio/server.py --open
  fi
done
echo "未找到带有 OpenCV、PyMuPDF、NumPy 和 Pillow 的 Python，请检查原型运行环境。"
exit 1
