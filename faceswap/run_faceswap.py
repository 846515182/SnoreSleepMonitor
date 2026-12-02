# -*- coding: utf-8 -*-
"""
换脸脚本：把视频里主角的脸换成你的脸（仅换脸，不改原视频其他画面）

用法（在你的电脑上，Windows / Mac 都行）：
  1. 安装 Python 3.10+ 和 ffmpeg
  2. 安装依赖：
       pip install insightface onnxruntime opencv-python numpy
  3. 把原视频改名为 video.mp4 放到本脚本同目录
  4. 建一个 photos 文件夹，放 1~3 张你的正面照片（jpg/png，越清晰越正越好）
  5. 运行：
       python run_faceswap.py
  6. 输出文件：output.mp4（带原视频音轨）

说明：
  - 首次运行会自动下载两个模型（inswapper_128.onnx 约 554MB、检测模型 buffalo_l 约 280MB），
    从 GitHub 下载，国内可能需要代理或耐心等待。
  - 有 N 卡会自动用 GPU 加速（快很多）；没 GPU 会自动用 CPU（较慢但能跑）。
"""

import os
import sys
import glob
import subprocess

import cv2
import numpy as np
import insightface
from insightface.app import FaceAnalysis

VIDEO = "video.mp4"
PHOTOS_DIR = "photos"
TMP_NO_AUDIO = "swapped_noaudio.mp4"
OUT_VIDEO = "output.mp4"


def pick_providers():
    """优先 GPU，没有就 CPU。"""
    try:
        import onnxruntime as ort
        avail = ort.get_available_providers()
        if "CUDAExecutionProvider" in avail:
            return ["CUDAExecutionProvider", "CPUExecutionProvider"], 0
    except Exception:
        pass
    return ["CPUExecutionProvider"], -1


def main():
    providers, ctx_id = pick_providers()
    print(f"[1/4] 使用设备: {'GPU' if ctx_id == 0 else 'CPU'}")

    # 换脸模型（首次自动下载）
    print("[1/4] 加载换脸模型（首次会自动下载 554MB，请等待）...")
    swapper = insightface.model_zoo.get_model(
        "inswapper_128.onnx", download=True, download_zip=False, providers=providers
    )

    # 人脸检测 + 识别模型（首次自动下载 buffalo_l）
    print("[1/4] 加载检测模型（首次会自动下载 280MB，请等待）...")
    app = FaceAnalysis(name="buffalo_l", providers=providers)
    app.prepare(ctx_id=ctx_id, det_size=(640, 640))

    # 选源脸：照片里面积最大的一张脸
    print("[2/4] 从照片里选你的脸 ...")
    exts = ("*.jpg", "*.jpeg", "*.png", "*.JPG", "*.PNG")
    best, best_area = None, 0
    for ext in exts:
        for p in sorted(glob.glob(os.path.join(PHOTOS_DIR, ext))):
            im = cv2.imread(p)
            if im is None:
                continue
            faces = app.get(im)
            print("    ", os.path.basename(p), "->", len(faces), "张脸")
            for f in faces:
                b = f.bbox
                a = (b[2] - b[0]) * (b[3] - b[1])
                if a > best_area:
                    best_area, best = a, f
    if best is None:
        print("错误：photos 里没检测到人脸，请放更清晰的正面照。")
        sys.exit(1)

    # 读视频
    print("[3/4] 开始逐帧换脸 ...")
    cap = cv2.VideoCapture(VIDEO)
    if not cap.isOpened():
        print("错误：打不开", VIDEO)
        sys.exit(1)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    writer = cv2.VideoWriter(
        TMP_NO_AUDIO, cv2.VideoWriter_fourcc(*"mp4v"), fps, (w, h)
    )

    i = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        faces = app.get(frame)
        if faces:
            faces = sorted(
                faces,
                key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]),
                reverse=True,
            )
            frame = swapper.get(frame, faces[0], best, paste_back=True)
        writer.write(frame)
        i += 1
        if i % 50 == 0:
            print("    进度", i, "/", total if total else "?", flush=True)
    cap.release()
    writer.release()
    print("    共处理", i, "帧")

    # 合成原音轨
    print("[4/4] 合成音轨并输出 ...")
    subprocess.run(
        [
            "ffmpeg", "-y",
            "-i", TMP_NO_AUDIO,
            "-i", VIDEO,
            "-map", "0:v:0",
            "-map", "1:a:0?",
            "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "128k",
            "-shortest",
            OUT_VIDEO,
        ],
        check=True,
    )
    os.remove(TMP_NO_AUDIO)
    print("完成！输出文件：", os.path.abspath(OUT_VIDEO))


if __name__ == "__main__":
    main()
