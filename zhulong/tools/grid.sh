#!/bin/bash
# grid.sh 输出 图1 图2 图3 图4：四宫格
o=$1; shift; ffmpeg -v error -y -i $1 -i $2 -i $3 -i $4 -filter_complex "[0]scale=900:506[a];[1]scale=900:506[b];[2]scale=900:506[c];[3]scale=900:506[d];[a][b]hstack[x];[c][d]hstack[y];[x][y]vstack" -q:v 3 $o
