#!/bin/bash
# 改完先过一遍：能不能打包
cd "$(dirname "$0")/.." && node_modules/.bin/esbuild src/main.js --bundle --format=esm --outfile=/tmp/ck.js --log-level=error && echo 打包通过
