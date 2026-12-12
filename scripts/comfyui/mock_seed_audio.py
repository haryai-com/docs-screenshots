"""A stand-in for HaryAI's Seed Audio endpoint (POST /api/v3/contents/generations),
answering in the shapes the real one returned on 2026-12-11: spaces before the
JSON (TokenMart's keep-alive), audios[] with type and description on a
separation, video_url and subtitles when include asks for them, and an error
inside a 200 when the prompt says FAIL. Every request body is appended to
requests.jsonl in the served folder, data URLs shortened.

    python mock_seed_audio.py <folder with out.wav, out.mp4, out.srt> <port>
"""
import json
import os
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

FOLDER, PORT = sys.argv[1], int(sys.argv[2])


def short(value):
    if isinstance(value, str) and value.startswith("data:"):
        return value[:40] + f"...({len(value)} chars)"
    if isinstance(value, dict):
        return {k: short(v) for k, v in value.items()}
    if isinstance(value, list):
        return [short(v) for v in value]
    return value


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        path = os.path.join(FOLDER, os.path.basename(self.path))
        if not os.path.isfile(path):
            self.send_error(404)
            return
        with open(path, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        with open(os.path.join(FOLDER, "requests.jsonl"), "a") as f:
            f.write(json.dumps(short(body)) + "\n")
        base = f"http://127.0.0.1:{PORT}"
        if self.headers.get("Authorization") != "Bearer test-key":
            return self.answer(401, {"error": {"code": "AuthenticationError", "message": "invalid key"}})
        roles = [item.get("role") for item in body.get("content", []) if item.get("role")]
        text = " ".join(item.get("text", "") for item in body.get("content", []) if item.get("type") == "text")
        include = body.get("include") or []
        content = {}
        if "FAIL" in text:
            return self.answer(200, {"error": {"code": "OutputAudioSensitiveContentDetected", "message": "The output may contain sensitive information."}})
        if "separate_audio" in roles:
            content["audios"] = [{"url": f"{base}/out.wav", "type": "speaker", "description": "All voices"},
                                 {"url": f"{base}/out.wav", "type": "composite", "description": "Music and sound effects"}]
        else:
            content["audios"] = [{"url": f"{base}/out.wav"}]
        if "video_url" in include:
            content["video_url"] = f"{base}/out.mp4"
        if "subtitles.srt" in include:
            content["subtitles"] = [{"format": "srt", "url": f"{base}/out.srt"}]
        if "subtitles_source.srt" in include:
            content["subtitles_source"] = [{"format": "srt", "url": f"{base}/out.srt"}]
        self.answer(200, {"id": "0217-mock-" + re.sub(r"\W", "", str(len(roles))), "model": body.get("model"), "created": 1797000000,
                          "content": content, "output_format": body.get("output_format", "wav"),
                          "usage": {"duration_ms": 5040, "final_duration_ms": 5040}}, keepalive=True)

    def answer(self, status, payload, keepalive=False):
        data = (b" \n" * 3 if keepalive else b"") + json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
