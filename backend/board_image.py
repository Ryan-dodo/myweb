"""RGB scanlines with PNG filter 0, using only the deployment's standard library."""
from math import ceil, floor, hypot, sqrt
from struct import pack
import zlib

SIZE = 1024
STRIDE = 1 + 3 * SIZE


def canvas(compressed):
    raw = zlib.decompress(compressed) if compressed else (b"\0"+b"\xff"*(SIZE*3))*SIZE
    if len(raw) != STRIDE * SIZE:
        raise ValueError("Invalid board snapshot")
    return bytearray(raw)


def paint(raw, stroke):
    color = bytes.fromhex(stroke.color[1:])
    r = stroke.width / 2
    points = stroke.points
    # Each segment is a rectangle with a round cap at each end. Intersect
    # horizontal pixel-centre scanlines with the caps and both long edges.
    for (x, y), (u, v) in zip(points, points[1:] or points):
        dx, dy = u-x, v-y
        length = hypot(dx, dy) or 1
        ox, oy = -dy*r/length, dx*r/length
        for row in range(max(0, floor(min(y,v)-r)), min(SIZE, ceil(max(y,v)+r))):
            cy = row + .5
            xs = []
            for cx, center in ((x,y),(u,v)):
                d = r*r - (cy-center)**2
                if d >= 0:
                    w = sqrt(d)
                    xs.extend((cx-w,cx+w))
            if dy:
                for sign in (-1,1):
                    t = (cy-y-sign*oy)/dy
                    if 0 <= t <= 1:
                        xs.append(x+sign*ox+t*dx)
            if xs:
                left = max(0, ceil(min(xs)-.5))
                right = min(SIZE, floor(max(xs)-.5)+1)
                if right > left:
                    pos = row*STRIDE+1
                    raw[pos+3*left:pos+3*right] = color*(right-left)


def png(compressed, size=SIZE):
    def chunk(kind, data):
        return pack(">I",len(data))+kind+data+pack(">I",zlib.crc32(kind+data))
    header = pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",header)+chunk(b"IDAT",compressed)+chunk(b"IEND",b"")
