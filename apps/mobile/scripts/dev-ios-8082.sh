#!/usr/bin/env bash
set -euo pipefail
ulimit -n 65536 || true
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
cd "$(dirname "$0")/.."

lsof -ti :8082 | xargs kill -9 2>/dev/null || true
sleep 1

npx react-native start --port 8082 &
METRO_PID=$!
cleanup() { kill "$METRO_PID" 2>/dev/null || true; }
trap cleanup EXIT

for _ in $(seq 1 60); do
  if curl -sf --max-time 1 http://127.0.0.1:8082/status >/dev/null; then
    break
  fi
  sleep 1
done

npx react-native run-ios --simulator "iPhone 17" --port 8082 --no-packager

# Native builds default to :8081; pin the simulator packager host so DEBUG loads from :8082.
xcrun simctl spawn booted defaults write com.shopynn RCT_jsLocation "localhost:8082"
xcrun simctl terminate booted com.shopynn 2>/dev/null || true
sleep 1
xcrun simctl launch booted com.shopynn

wait "$METRO_PID"
