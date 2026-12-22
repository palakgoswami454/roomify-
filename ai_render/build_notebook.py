"""
Rebuild roomify_render_colab.ipynb from render_server.py.
Run after editing render_server.py:   python ai_render/build_notebook.py
"""

import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
server = (HERE / "render_server.py").read_text(encoding="utf-8")
geometry = (HERE / "room_geometry.py").read_text(encoding="utf-8")


def md(text):
    return {"cell_type": "markdown", "metadata": {}, "source": text.strip("\n").splitlines(keepends=True)}


def code(text):
    return {"cell_type": "code", "metadata": {}, "execution_count": None, "outputs": [],
            "source": text.strip("\n").splitlines(keepends=True)}


cells = [
    md("""
# roomify. AI room render server

This notebook runs the AI picture feature of Roomify on Google Colab's free GPU.
It draws the furniture from your floor plan into your room photo. Your room stays exactly
as photographed: only the inside of each piece's outline is painted, and windows, doors
and the ceiling are never touched.

**Steps**
1. `Runtime > Change runtime type > T4 GPU`, then `Save`.
2. `Runtime > Run all`.
3. When the last cell prints a `https://...trycloudflare.com` address and says the models are ready,
   copy the address into Roomify (Your design > See it in your room > Render server address).
4. Keep this tab open while you use it. Close it (or `Runtime > Disconnect`) when you're done.

The first run downloads about 7.5 GB of models, which takes 5 to 10 minutes. Each picture then
takes about 15 to 25 seconds per piece of furniture. The address changes every time you restart the notebook.
"""),
    code("!nvidia-smi -L || echo 'No GPU: Runtime > Change runtime type > T4 GPU'"),
    code("""
!pip install -q "diffusers>=0.30" "transformers>=4.44,<6" accelerate safetensors fastapi "uvicorn[standard]" pillow numpy
!wget -q -O cloudflared https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 && chmod +x cloudflared
"""),
    md("Room geometry: where each piece of the floor plan lands in the photo (`ai_render/room_geometry.py`):"),
    code("%%writefile room_geometry.py\n" + geometry),
    md("The render server (the same file as `ai_render/render_server.py` in the Roomify repo):"),
    code("%%writefile render_server.py\n" + server),
    code("""
import re, subprocess, time, json, urllib.request

server = subprocess.Popen(["python", "render_server.py", "--port", "8100"],
                          stdout=open("server.log", "w"), stderr=subprocess.STDOUT)
tunnel = subprocess.Popen(["./cloudflared", "tunnel", "--url", "http://localhost:8100", "--no-autoupdate"],
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)

url = None
for line in tunnel.stdout:
    found = re.search(r"https://[a-z0-9-]+\\.trycloudflare\\.com", line)
    if found:
        url = found.group(0)
        break
print("Render server address:", url)
print("Paste it into Roomify. Waiting for the models to load...")

last = None
while True:
    try:
        state = json.load(urllib.request.urlopen("http://localhost:8100/health", timeout=5))
    except Exception:
        state = {"status": "starting", "detail": "Starting the server"}
    if state != last:
        print(time.strftime("%H:%M:%S"), state["status"], "-", state.get("detail") or "")
        last = state
    if state["status"] in ("ready", "error"):
        break
    time.sleep(5)

if state["status"] == "ready":
    print("\\nReady. Address:", url)
else:
    print("\\nThe models failed to load. Last lines of server.log:")
    print(open("server.log").read()[-3000:])
"""),
    md("Optional: check the server log if something goes wrong."),
    code("print(open('server.log').read()[-3000:])"),
]

notebook = {
    "nbformat": 4, "nbformat_minor": 0,
    "metadata": {"accelerator": "GPU", "colab": {"provenance": [], "gpuType": "T4"},
                 "kernelspec": {"name": "python3", "display_name": "Python 3"},
                 "language_info": {"name": "python"}},
    "cells": cells,
}
out = HERE / "roomify_render_colab.ipynb"
out.write_text(json.dumps(notebook, indent=1, ensure_ascii=False), encoding="utf-8")
print(f"Wrote {out.name}")
