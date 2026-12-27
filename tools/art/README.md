# Reward art

The rank crests and medals are 3D models, rendered in Blender by the scripts here. The apps only use the finished
WebP files in `src/assets/art/`; nothing here runs in the browser.

To make them again (Python 3.13, about 10 minutes on 4 cores, no graphics card needed):

```sh
python -m venv v && v/bin/pip install bpy==5.3.1 pillow svgelements
npm pack lucide-static && tar xf lucide-static-*.tgz     # gives package/icons, the coin emblems
for c in newcomer initiate builder tracker strategist optimizer champion master legend life-architect; do
  v/bin/python render.py crest $c out/crest
  v/bin/python render.py crest $c out/crest-spin --samples 24 --size 240 --spin 20
done
for m in bronze silver gold platinum; do v/bin/python render.py medal $m out/medal; done
v/bin/python pack.py out ../../src/assets/art crests
```

The shared pictures use larger stills, in `src/assets/art/large/`: the same commands with `--size 720 --samples 32`,
saved as WebP.

`--spin N` renders N frames of a turn that slows down and ends on the still. If N changes, change
`.rank-crest > i` in `src/index.css` to match: the width is N x 100% and the steps are N - 1.
Colours, metals and emblems are the tables at the top of `render.py`.

`render.py` and `pack.py` are the same in LifeXP, PennyWise+ and PennyWise+ Finance.
