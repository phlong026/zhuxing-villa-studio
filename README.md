# 筑形 · 乡墅户型工作台

把一张乡墅平面图导入浏览器，标出外墙总宽，就能对照原图检查墙体、门窗和家具。试着在平面上拖动一面墙，或在三维视图里移动沙发，两边会同步更新。

工作台在本机运行。识图结果适合讨论户型和比较方案，尺寸、承重、楼梯及洞口需要专业复核，不能直接用于施工。

## 先试一张图

准备 Python 3.11 和支持 WebGL 2 的桌面浏览器。以下命令适用于 macOS 或 Linux，虚拟环境放在仓库旁边。

```sh
git clone https://github.com/phlong026/zhuxing-villa-studio.git
cd zhuxing-villa-studio
python3.11 -m venv ../.venv-zhuxing
source ../.venv-zhuxing/bin/activate
python -m pip install numpy Pillow opencv-python PyMuPDF
python -B studio/server.py --open
```

浏览器打开 [本机工作台](http://127.0.0.1:8976/) 后，保留终端窗口。按下 Ctrl+C 可停止服务。

1. 点「导入户型图」→「试用乡墅彩平图」，保留预填尺寸，点「识别并生成」。
2. 打开「对照底图」，核对墙角和门窗。选中一件家具，在右侧三维视图中拖动，再用撤销还原。
3. 打开「尺寸联动」，选择车库，把净宽增加 600 毫米。在「看原方案」和「预览」之间切换，检查相邻房间和门窗的变化。

也可导入 JPG、PNG、WebP 或 PDF，每次选取一层。没有本地视觉模型时仍可识别墙体、匹配内置图例。详见[工作台使用说明](studio/README.md)。

## 选择版本

| 想试的功能 | 分支 | 启动后的入口 |
| --- | --- | --- |
| 彩平识别、墙体闭合、家具校正、二维与三维联动 | [main](https://github.com/phlong026/zhuxing-villa-studio/tree/main) | 首页「导入户型图」 |
| 用三层样例调面宽、进深和层高，核对楼板洞口 | [feat/villa-whole-building](https://github.com/phlong026/zhuxing-villa-studio/tree/feat/villa-whole-building) | 「三层乡墅联动」或 `/building` |
| 选择预设立面，或导入多个角度的立面图并比较三套平面 | [feat/villa-facade-demo](https://github.com/phlong026/zhuxing-villa-studio/tree/feat/villa-facade-demo) | 「从立面选房」或「导入立面图」 |

两个演示分支独立开发，尚未合入主分支。切换前保存当前方案并停止服务。例如，以下命令打开整栋联动版。

```sh
git switch feat/villa-whole-building
python -B studio/server.py --open
```

切换到立面版用 `git switch feat/villa-facade-demo`，回到当前版用 `git switch main`。切换后重新启动服务并刷新页面。首发时的单层工作台源码保留在 [feat/general-wall-closure](https://github.com/phlong026/zhuxing-villa-studio/tree/feat/general-wall-closure)。

## 测试与许可

测试还需要 Node.js。激活虚拟环境后，在仓库根目录运行以下命令。

```sh
python -B -m unittest discover -s studio/tests -v
```

立面分支有三项测试依赖额外的溪庭样图，缺少时会跳过。使用自己的立面图无需这些样图。导出的可编辑立面 HTML 会包含原图，请留意分享范围。

筑形基于 [ZWD11/house-plan-designer](https://github.com/ZWD11/house-plan-designer/tree/dd5a61070ea0a251fb13a141cd9a282be36fd292) 开发。原项目提供户型设计器、构建脚本和示例，工作台代码位于 [studio](studio/)。本仓库沿用 [MIT 许可证](LICENSE)，保留原作者署名和[上游使用说明](README.upstream.md)。
