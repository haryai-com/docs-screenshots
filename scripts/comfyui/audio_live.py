"""One paid Seed Audio run in a real ComfyUI against the real HaryAI gateway.

HaryAI Dub Video on input/clip.mp4 (a local file, sent as base64, which the
gateway stores in R2 and measures before TokenMart gets it), into English.
The key comes from HARYAI_KEY (a funded test key, a repository secret).
Writes out/comfyui-audio-live/report.json and copies the node's files there.

    HARYAI_KEY=... python audio_live.py <ComfyUI url> <ComfyUI folder>
"""
import glob
import json
import os
import shutil
import sys
import time
import urllib.request

URL, APP = sys.argv[1], sys.argv[2]
OUT = "out/comfyui-audio-live"
os.makedirs(OUT, exist_ok=True)


def get(path):
    with urllib.request.urlopen(URL + path, timeout=60) as r:
        return json.loads(r.read())


prompt = {
    "1": {"class_type": "LoadVideo", "inputs": {"file": "clip.mp4"}},
    "2": {"class_type": "HaryAI_DubVideo", "inputs": {"video": ["1", 0], "model": "dola-seed-audio-1-5-261128", "language": "en",
                                                      "dialogue_enhancement": "off", "glossary": "", "seed": 1, "api_key": os.environ["HARYAI_KEY"]}},
    "3": {"class_type": "GetVideoComponents", "inputs": {"video": ["2", 1]}},
    "4": {"class_type": "PreviewAudio", "inputs": {"audio": ["2", 0]}},
}
req = urllib.request.Request(URL + "/prompt", data=json.dumps({"prompt": prompt}).encode(), headers={"Content-Type": "application/json"})
with urllib.request.urlopen(req, timeout=60) as r:
    pid = json.loads(r.read())["prompt_id"]
start = time.time()
while time.time() - start < 900:
    h = get(f"/history/{pid}")
    if pid in h and h[pid].get("status", {}).get("completed") is not None:
        break
    time.sleep(2)
entry = h.get(pid, {})
status = entry.get("status", {})
error = [m for m in status.get("messages", []) if m[0] == "execution_error"]
report = {"status": status.get("status_str"), "seconds": round(time.time() - start),
          "error": error[0][1].get("exception_message") if error else None,
          "outputs": entry.get("outputs", {})}
for f in glob.glob(os.path.join(APP, "output", "haryai", "*")) + glob.glob(os.path.join(APP, "output", "*.srt")):
    shutil.copy(f, OUT)
report["files"] = sorted(os.listdir(OUT))
json.dump(report, open(os.path.join(OUT, "report.json"), "w"), indent=1, ensure_ascii=False)
print(json.dumps({k: v for k, v in report.items() if k != "outputs"}, ensure_ascii=False))
sys.exit(0 if report["status"] == "success" else 1)
