#!/usr/bin/env bash
# Follows haryai-media's references/opendesign-tv.md step by step against a
# running OpenDesign TV, with the $0 format-check key: adds HaryAI the way an
# agent would, then checks what the app lists. Nothing is charged.
set -euo pipefail
API=http://127.0.0.1:41730/api
KEY=$HARYAI_FORMAT_KEY

curl -sf "$API/providers" | jq -r '.providers[].id' | tr '\n' ' '; echo
if curl -sf "$API/providers" | jq -e '.providers[] | select(.id == "haryai")' >/dev/null; then
  echo "haryai is built in"
fi

catalog=$(curl -sf https://api.haryai.com/v1/models -H "Authorization: Bearer $KEY")
images=$(echo "$catalog" | jq '[.data[] | select(.kind == "image")
  | { id, name: .display_name, displayName: .display_name, modality: "image", categories: ["TEXT-TO-IMAGE", "IMAGE-TO-IMAGE"] }]')
custom=$(curl -sf https://api.haryai.com/v1/models -H "Authorization: Bearer $KEY" | jq '[.data[]
  | select(.kind == "video" and (.id | startswith("doubao-seedance-")))
  | { id, name: .display_name, displayName: .display_name, modality: "video", categories: [] }]')
echo "customModels: $(echo "$custom" | jq -r 'map(.id) | join(" ")')"

jq -n --arg k "$KEY" --argjson m "$images" '{ id: "haryai", kind: "openai-compatible", name: "HaryAI", enabled: true,
  baseUrl: "https://api.haryai.com/v1", apiKey: $k, customModels: $m }' |
  curl -sf "$API/providers" -H 'Content-Type: application/json' -d @- | jq -c '.provider | {id, enabled, baseUrl, hasApiKey}'
jq -n --arg k "$KEY" --argjson m "$custom" '{ id: "ark-haryai", kind: "openai-compatible", name: "Ark HaryAI", enabled: true,
  baseUrl: "https://api.haryai.com/api/v3", apiKey: $k, customModels: $m }' |
  curl -sf "$API/providers" -H 'Content-Type: application/json' -d @- | jq -c '.provider | {id, enabled, baseUrl, hasApiKey, models: (.customModels | length)}'

models=$(curl -sf "$API/models?refresh=true")
echo "$models" | jq -r '.models[] | select(.providerId == "haryai" or .providerId == "ark-haryai") | "\(.providerId)\t\(.modality)\t\(.id)"' | sort
echo "$models" | jq -c '.warnings // empty'

fail=0
want() { echo "$models" | jq -e "$1" >/dev/null && echo "ok   $2" || { echo "FAIL $2"; fail=1; }; }
want '[.models[] | select(.providerId == "ark-haryai" and .modality == "video")] | length > 0' "Seedance listed as video under Ark HaryAI"
want '[.models[] | select(.providerId == "haryai" and .modality == "image")] | length > 0' "image models under HaryAI"
want '.models[] | select(.providerId == "haryai" and .id == "gemini-nano-banana-3" and .modality == "image")' "Nano Banana 3 as an image model"
want '[.models[] | select(.providerId == "haryai" and .modality == "text")] | length > 0' "chat models under HaryAI"
exit $fail
