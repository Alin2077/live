"""Generate white/transparent notification small icons (pulse waveform) with stdlib only."""
import os
import struct
import zlib

ROOT = os.path.join('android', 'app', 'src', 'main', 'res')
SIZES = {'mdpi': 24, 'hdpi': 36, 'xhdpi': 48, 'xxhdpi': 72, 'xxxhdpi': 96}


def make_icon(size):
    # RGBA canvas, fully transparent
    px = [[(0, 0, 0, 0)] * size for _ in range(size)]
    thickness = max(2, round(size / 12))

    def dot(x, y):
        for dy in range(-thickness // 2, thickness // 2 + 1):
            for dx in range(-thickness // 2, thickness // 2 + 1):
                xx, yy = x + dx, y + dy
                if 0 <= xx < size and 0 <= yy < size:
                    px[yy][xx] = (255, 255, 255, 255)

    def line(x1, y1, x2, y2):
        steps = int(max(abs(x2 - x1), abs(y2 - y1)) * 2)
        for i in range(steps + 1):
            t = i / steps
            dot(round(x1 + (x2 - x1) * t), round(y1 + (y2 - y1) * t))

    m = size * 0.62
    pts = [
        (0, m),
        (size * 0.24, m),
        (size * 0.38, size * 0.22),
        (size * 0.52, size * 0.82),
        (size * 0.66, m),
        (size, m),
    ]
    for a, b in zip(pts, pts[1:]):
        line(*a, *b)
    return px


def write_png(path, px):
    h = len(px)
    w = len(px[0])
    raw = b''.join(b'\x00' + b''.join(bytes(p) for p in row) for row in px)

    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)

    out = b'\x89PNG\r\n\x1a\n'
    out += chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
    out += chunk(b'IDAT', zlib.compress(raw, 9))
    out += chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(out)


for density, size in SIZES.items():
    d = os.path.join(ROOT, 'drawable-' + density)
    os.makedirs(d, exist_ok=True)
    p = os.path.join(d, 'ic_stat_live.png')
    write_png(p, make_icon(size))
    print(p, size)
