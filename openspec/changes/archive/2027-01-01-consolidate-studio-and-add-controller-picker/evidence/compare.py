"""只读取截图，统计原始像素差异，生成相对链接索引。"""
from pathlib import Path
from PIL import Image, ImageChops
import json

root = Path(__file__).resolve().parent
before, after = root/'before', root/'after'
assert json.loads((before/'storage.json').read_text(encoding='utf8')) == json.loads((after/'storage.json').read_text(encoding='utf8'))
baseline = sorted(before.glob('*.png'))
assert len(baseline)==45
extras = sorted(p for p in after.glob('*.png') if not (before/p.name).exists())
lines = [
    '# 原型对照索引', '',
    '共 45 对全视口截图。逐像素比较原始 RGB 值，不裁剪、不遮盖。边界列给出任一通道绝对差值大于 10 的最小外接矩形，帮助定位变化。差值为 1～10 的像素同样计入总数。坐标从左上角开始，右、下边界不含在内。最终判定见[验收记录](results.md)。', '',
    '| 视口与状态 | 基线 | 实施后 | 不同像素数 | 最大通道差 | 变化边界 |',
    '|---|---|---|---:|---:|---|',
]
for a in baseline:
    b=after/a.name
    with Image.open(a) as left, Image.open(b) as right:
        assert left.size==right.size==tuple(map(int,a.name.split('-')[0].split('x')))
        diff=ImageChops.difference(left.convert('RGB'),right.convert('RGB'))
        r,g,blue=diff.split()
        maximum=ImageChops.lighter(ImageChops.lighter(r,g),blue)
        changed=left.width*left.height-maximum.histogram()[0]
        peak=maximum.getextrema()[1]
        box=maximum.point(lambda x: 255 if x>10 else 0).getbbox()
    lines.append(f'| {a.stem} | [前](before/{a.name}) | [后](after/{b.name}) | {changed} | {peak} | {box or "无"} |')
    print(a.stem,changed,peak,box)
lines.extend(['','## 新菜单与轮次样例',''])
for file in extras:
    with Image.open(file) as im: im.verify()
    lines.append(f'- [{file.stem}](after/{file.name})')
(root/'comparison.md').write_text('\n'.join(lines)+'\n',encoding='utf8')
print('可读截图总数',2*len(baseline)+len(extras))
