#!/usr/bin/env bash
cd "$(dirname "$0")"
[ -f logs/pids ] && xargs -r kill < logs/pids && rm -f logs/pids && echo "stopped" || echo "nothing running"
