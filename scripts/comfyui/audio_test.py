"""comfyui-haryai's audio nodes in a real ComfyUI, against mock_seed_audio.py.

Checks that ComfyUI loads the nodes with the model list the mock serves, that every example workflow's
HaryAI nodes carry as many widget values as the node has widgets, and runs one
prompt per task (core LoadAudio / LoadVideo in, core PreviewAudio and
GetVideoComponents taking the outputs), plus an error inside a 200 that must
fail the node. Writes out/comfyui-audio/report.json; exits 1 on a failure.

    python audio_test.py <ComfyUI url> <comfyui-haryai folder>
"""
import glob
import json
import os
import sys
import time
import urllib.error
import urllib.request

URL, PACK = sys.argv[1], sys.argv[2]
OUT = "out/comfyui-audio"
os.makedirs(OUT, exist_ok=True)
report, failed = {}, False


def get(path):
    with urllib.request.urlopen(URL + path, timeout=60) as r:
        return json.loads(r.read())


def run(name, prompt, expect_error=False):
    global failed
    req = urllib.request.Request(URL + "/prompt", data=json.dumps({"prompt": prompt}).encode(), headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            pid = json.loads(r.read())["prompt_id"]
    except urllib.error.HTTPError as e:
        report[name] = {"ok": False, "rejected": json.loads(e.read())}
        failed = True
        return
    for _ in range(300):
        h = get(f"/history/{pid}")
        if pid in h and h[pid].get("status", {}).get("completed") is not None:
            break
        time.sleep(1)
    entry = h.get(pid, {})
    status = entry.get("status", {})
    error = [m for m in status.get("messages", []) if m[0] == "execution_error"]
    ok = (status.get("status_str") == "error") if expect_error else (status.get("status_str") == "success")
    report[name] = {"ok": ok, "status": status.get("status_str"),
                    "error": error[0][1].get("exception_message") if error else None,
                    "outputs": {k: list(v) for k, v in entry.get("outputs", {}).items()},
                    "ui_audio": [a["filename"] for v in entry.get("outputs", {}).values() for a in v.get("audio", [])]}
    failed = failed or not ok


info = get("/object_info")
report["nodes"] = {n: n in info for n in ("HaryAI_Audio", "HaryAI_DubVideo", "HaryAI_SeparateAudio", "HaryAI_Video", "HaryAI_Image", "HaryAI_Chat")}
failed = failed or not all(report["nodes"].values())

# The list the mock serves has one model more than the pack's copy, and one
# called in a way the pack doesn't know, which it must leave out.
video = info["HaryAI_Video"]["input"]["required"]
report["live model list"] = {"ok": "Seedance Next" in video["model"][0] and "Unknown API" not in video["model"][0]
                             and "Seedance Next" in info["HaryAI_Video"]["description"] and video["duration"][1]["max"] == 99,
                             "models": video["model"][0], "max": video["duration"][1]["max"]}
failed = failed or not report["live model list"]["ok"]

# Widget values per node in the example workflows: one per widget input, and
# one more after every seed (control_after_generate).
for path in sorted(glob.glob(os.path.join(PACK, "example_workflows", "*.json"))):
    wf = json.load(open(path))
    for node in wf["nodes"]:
        if not node["type"].startswith("HaryAI_"):
            continue
        spec = info[node["type"]]["input"]
        widgets = 0
        for group in ("required", "optional"):
            for name, (kind, *rest) in spec.get(group, {}).items():
                if isinstance(kind, list) or kind in ("STRING", "INT", "FLOAT", "BOOLEAN", "COMBO"):
                    widgets += 1 + (name == "seed")
        ok = widgets == len(node["widgets_values"])
        report[f"example {os.path.basename(path)} {node['type']}"] = {"ok": ok, "widgets": widgets, "values": len(node["widgets_values"])}
        failed = failed or not ok

MODEL = next(iter(info["HaryAI_Audio"]["input"]["required"]["model"][0]))
KEY = {"api_key": "test-key"}
audio_in = {"class_type": "LoadAudio", "inputs": {"audio": "voice.wav"}}
video_in = {"class_type": "LoadVideo", "inputs": {"file": "clip.mp4"}}
run("t2a, PreviewAudio", {
    "1": {"class_type": "HaryAI_Audio", "inputs": {"prompt": 'A man: "Hello."', "model": MODEL, "seed": 1, **KEY}},
    "2": {"class_type": "PreviewAudio", "inputs": {"audio": ["1", 0]}}})
run("voices and a preset", {
    "1": audio_in,
    "2": {"class_type": "HaryAI_Audio", "inputs": {"prompt": '@Audio 1 says "hi", @Audio 2 says "bye"', "model": MODEL, "seed": 2,
                                                   "voice_1": ["1", 0], "preset_voices": "zh_female_vv_uranus_bigtts", **KEY}}})
run("sound for a video, GetVideoComponents", {
    "1": video_in,
    "2": {"class_type": "HaryAI_Audio", "inputs": {"prompt": 'Train sounds, a voice: "almost there"', "model": MODEL, "seed": 3, "video": ["1", 0], **KEY}},
    "3": {"class_type": "GetVideoComponents", "inputs": {"video": ["2", 1]}},
    "4": {"class_type": "PreviewAudio", "inputs": {"audio": ["3", 1]}}})
run("dub, GetVideoComponents", {
    "1": video_in,
    "2": {"class_type": "HaryAI_DubVideo", "inputs": {"video": ["1", 0], "model": MODEL, "language": "ja", "dialogue_enhancement": "medium",
                                                      "glossary": "HaryAI = ハリーAI", "seed": 4, **KEY}},
    "3": {"class_type": "GetVideoComponents", "inputs": {"video": ["2", 1]}},
    "4": {"class_type": "PreviewAudio", "inputs": {"audio": ["2", 0]}}})
run("separate, PreviewAudio of track 2", {
    "1": audio_in,
    "2": {"class_type": "HaryAI_SeparateAudio", "inputs": {"audio": ["1", 0], "prompt": "two tracks", "model": MODEL, "seed": 5, **KEY}},
    "3": {"class_type": "PreviewAudio", "inputs": {"audio": ["2", 1]}}})
run("error inside a 200 fails the node", {
    "1": {"class_type": "HaryAI_Audio", "inputs": {"prompt": 'FAIL "x"', "model": MODEL, "seed": 6, **KEY}}}, expect_error=True)

report["requests"] = [json.loads(line) for line in open(os.environ["MOCK_DIR"] + "/requests.jsonl")] if os.path.exists(os.environ.get("MOCK_DIR", "") + "/requests.jsonl") else []
json.dump(report, open(os.path.join(OUT, "report.json"), "w"), indent=1, ensure_ascii=False)
for k, v in report.items():
    if isinstance(v, dict) and "ok" in v:
        print(("PASS " if v["ok"] else "FAIL ") + k, "" if v["ok"] else json.dumps(v, ensure_ascii=False)[:600])
print("nodes:", report["nodes"])
sys.exit(1 if failed else 0)
