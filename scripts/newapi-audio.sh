#!/usr/bin/env bash
# The HaryAI plugin's Seed Audio route on a fresh New API (the gateway a
# reseller runs), against api.haryai.com with a $0 key: nothing is charged.
# A valid request passes the plugin, is held on the reseller's side, reaches
# HaryAI and is refused there for balance (402); a malformed one is refused
# by the plugin before anything is held (400). Also: the plugin loads, the
# models New API lists, Seedance on the same plugin still reaches HaryAI,
# and a refused request leaves the reseller's balance as it was.
#
#   NEWAPI=http://127.0.0.1:3000 NEWAPI_PASSWORD=... HARYAI_KEY=... PLUGIN_URL=... bash newapi-audio.sh
set -uo pipefail
B=${NEWAPI:-http://127.0.0.1:3000}
OUT=out/newapi-audio; mkdir -p "$OUT"
J=$OUT/cookies
fail=0
api() { curl -s -b "$J" -c "$J" -H "Authorization: Bearer $ADMIN" -H "New-Api-User: 1" -H "Content-Type: application/json" -X "$1" "$B$2" ${3:+--data-binary "$3"}; }
check() { # name, want status, got status, body
  local ok=FAIL; [ "$2" = "$3" ] && ok=PASS || fail=1
  printf '%s %s (want %s, got %s) %s\n' "$ok" "$1" "$2" "$3" "$(echo "$4" | head -c 300)" | tee -a "$OUT/report.txt"
}

# The admin API takes the access token login answers with, as a Bearer key.
LOGIN=$(curl -s -c "$J" -H "Content-Type: application/json" -X POST "$B/api/user/login" --data-binary "{\"username\":\"root\",\"password\":\"$NEWAPI_PASSWORD\"}")
echo "$LOGIN" | jq -c '{success, message, has_token: (.data.access_token != null)}'
ADMIN=$(echo "$LOGIN" | jq -r '.data.access_token // empty')
echo "version: $(curl -s "$B/api/status" | jq -r '.data.version')" | tee -a "$OUT/report.txt"

# The plugin, from its branch or tag.
SRC=$(curl -sf "$PLUGIN_URL/plugin.js") || { echo "no plugin at $PLUGIN_URL"; exit 1; }
api POST /api/plugin/task "$(jq -n --arg s "$SRC" '{source: $s, enabled: true}')" | jq -c '{success, message}' | tee -a "$OUT/report.txt"
api GET /api/plugin/task | jq -c '.data[]? | select(.meta.key == "sunsiyuan_haryai") | {version: .meta.version, enabled, active, skipped_routes, error}' | tee -a "$OUT/report.txt"

AUDIO_CN=doubao-seed-audio-1-5-261128
AUDIO_INTL=dola-seed-audio-1-5-261128
VIDEO=doubao-seedance-2-5-flash-261115
MODELS="$AUDIO_CN,$AUDIO_INTL,$VIDEO"

# Official prices from the plugin's README, the one copy, as model-level
# expressions.
README=$(curl -sf "$PLUGIN_URL/README.md")
expr_of() { echo "$README" | grep "^| \`$1\` |" | head -1 | awk -F'`' '{print $4}'; }
EXPRS=$(jq -n --arg a "$AUDIO_CN" --arg ae "$(expr_of $AUDIO_CN)" --arg b "$AUDIO_INTL" --arg be "$(expr_of $AUDIO_INTL)" --arg v "$VIDEO" --arg ve "$(expr_of $VIDEO)" '{($a): $ae, ($b): $be, ($v): $ve}')
MODES=$(echo "$EXPRS" | jq -c 'with_entries(.value = "tiered_expr")')
api PUT /api/option/ "$(jq -n --arg v "$EXPRS" '{key: "billing_setting.billing_expr", value: $v}')" | jq -c '{success, message}'
api PUT /api/option/ "$(jq -n --arg v "$MODES" '{key: "billing_setting.billing_mode", value: $v}')" | jq -c '{success, message}'

channel() { # type, setting
  api POST /api/channel/ "$(jq -n --argjson t "$1" --arg k "$HARYAI_KEY" --arg m "$MODELS" --arg s "$2" \
    '{mode: "single", channel: {name: ("haryai-" + ($t|tostring)), type: $t, key: $k, base_url: "https://api.haryai.com", models: $m, group: "default", setting: $s, model_mapping: ""}}')" | jq -c '{success, message}' | tee -a "$OUT/report.txt"
}

TOKEN_NAME=audio-test
api POST /api/token/ '{"name":"audio-test","remain_quota":0,"unlimited_quota":true,"expired_time":-1}' | jq -c '{success, message}'
TID=$(api GET "/api/token/?p=1&page_size=50" | jq -r '.data.items[]? // .data[]? | select(.name == "audio-test") | .id' | head -1)
K=$(api POST "/api/token/$TID/key" | jq -r '.data.key // .data')
case "$K" in sk-*) ;; *) K="sk-$K";; esac

quota() { api GET /api/user/self | jq -r '.data.quota'; }
call() { # name, want, path, body
  local before after got body
  before=$(quota)
  body=$(curl -s -m 120 -o "$OUT/body.json" -w '%{http_code}' -H "Authorization: Bearer $K" -H "Content-Type: application/json" -X POST "$B$3" --data-binary "$4")
  got=$body; body=$(cat "$OUT/body.json")
  sleep 1; after=$(quota)
  check "$1" "$2" "$got" "$body"
  [ "$before" = "$after" ] || { echo "FAIL $1: balance $before -> $after" | tee -a "$OUT/report.txt"; fail=1; }
}

run_calls() { # label
  local P=/api/v3/contents/generations
  call "$1 t2a $AUDIO_CN reaches HaryAI (402 there)" 402 $P "{\"model\":\"$AUDIO_CN\",\"content\":[{\"type\":\"text\",\"text\":\"A woman: \\\"Hello.\\\"\"}],\"output_format\":\"mp3\"}"
  call "$1 dubbing $AUDIO_INTL reaches HaryAI (402 there)" 402 $P "{\"model\":\"$AUDIO_INTL\",\"content\":[{\"type\":\"video_url\",\"video_url\":{\"url\":\"https://haryai.com/home/clips/subway.mp4\"},\"role\":\"dubbing_video\"}],\"dubbing_config\":{\"target_language\":\"en\"},\"include\":[\"video_url\",\"subtitles.srt\"]}"
  call "$1 separation $AUDIO_INTL reaches HaryAI (402 there)" 402 $P "{\"model\":\"$AUDIO_INTL\",\"content\":[{\"type\":\"text\",\"text\":\"Two tracks: voices, and the rest.\"},{\"type\":\"audio_url\",\"audio_url\":{\"url\":\"https://www.w3schools.com/html/horse.mp3\"},\"role\":\"separate_audio\"}]}"
  call "$1 preset voice $AUDIO_CN reaches HaryAI (402 there)" 402 $P "{\"model\":\"$AUDIO_CN\",\"content\":[{\"type\":\"text\",\"text\":\"@Audio 1: \\\"Hi.\\\"\"},{\"type\":\"audio_url\",\"audio_url\":{\"url\":\"speaker://zh_female_vv_uranus_bigtts\"},\"role\":\"reference_audio\"}]}"
  call "$1 bad: field seed refused by the plugin" 400 $P "{\"model\":\"$AUDIO_CN\",\"seed\":1,\"content\":[{\"type\":\"text\",\"text\":\"A woman: \\\"Hello.\\\"\"}]}"
  call "$1 bad: file:// voice refused" 400 $P "{\"model\":\"$AUDIO_CN\",\"content\":[{\"type\":\"text\",\"text\":\"@Audio 1: \\\"hi\\\"\"},{\"type\":\"audio_url\",\"audio_url\":{\"url\":\"file://abc\"},\"role\":\"reference_audio\"}]}"
  call "$1 bad: speech_rate on dubbing refused" 400 $P "{\"model\":\"$AUDIO_INTL\",\"content\":[{\"type\":\"video_url\",\"video_url\":{\"url\":\"https://e.com/a.mp4\"},\"role\":\"dubbing_video\"}],\"dubbing_config\":{\"target_language\":\"en\"},\"audio_config\":{\"speech_rate\":10}}"
  call "$1 bad: video model on the audio route refused" 400 $P "{\"model\":\"$VIDEO\",\"content\":[{\"type\":\"text\",\"text\":\"x\"}]}"
  call "$1 bad: audio model on the video route refused" 400 $P/tasks "{\"model\":\"$AUDIO_CN\",\"content\":[{\"type\":\"text\",\"text\":\"x\"}]}"
  call "$1 Seedance still reaches HaryAI (402 there)" 402 $P/tasks "{\"model\":\"$VIDEO\",\"content\":[{\"type\":\"text\",\"text\":\"A cat\"}],\"duration\":4,\"resolution\":\"480p\"}"
}

# A New API channel extended with the plugin (the README's way).
channel 60 '{"task_extend_plugin_keys":["sunsiyuan_haryai"]}'
curl -s "$B/v1/models" -H "Authorization: Bearer $K" | jq -c '[.data[]? | select(.id | test("seed-audio")) | {id, supported_endpoint_types}]' | sed 's/^/models: /' | tee -a "$OUT/report.txt"
run_calls "type 60:"

# A Task Plugin channel bound to the plugin instead.
CH=$(api GET "/api/channel/?p=1&page_size=50" | jq -r '.data.items[]? | select(.name == "haryai-60") | .id')
api DELETE "/api/channel/$CH" | jq -c '{success}'
channel 61 '{"task_plugin_key":"sunsiyuan_haryai"}'
run_calls "type 61:"

api GET "/api/log/?p=1&page_size=40" | jq -c '.data.items[]? | {type, model_name, quota, content: (.content|.[0:160])}' > "$OUT/logs.jsonl"
exit $fail
