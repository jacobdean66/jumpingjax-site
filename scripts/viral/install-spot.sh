#!/bin/bash
set -eu
dest=/opt/cc-viral-intel
/usr/bin/python3 -c 'from PIL import Image,ImageFont;import numpy'
command -v ffmpeg
install -d "$dest/hoops"
install -m644 scripts/viral/hoops/{render.py,audio.py,Anton.ttf,OFL.txt} "$dest/hoops/"
install -m644 public/logo.png "$dest/hoops/"
install -m644 public/inflatables/inflatable-games/jumpingjax-basketball-shootout.webp "$dest/hoops/photo.webp"
