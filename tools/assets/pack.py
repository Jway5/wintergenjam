"""Turn a GLB from the image-to-3D pipeline into a small game asset.

    python pack.py in.glb out.glb [--rig NAME] [--tex 1024] [--normal] [--yaw DEG] [--report out.json]

What it does:
  * stands the model on the ground (y = 0), centres it and scales it to height 1
  * base colour gets the baked ambient occlusion multiplied in and is stored as WebP;
    its alpha channel marks the magenta "team colour" areas (alpha 0 = team colour)
  * normals and texture coordinates are quantised (KHR_mesh_quantization)
  * with --rig: finds a simple skeleton in the A-posed mesh (overridable through rigs.json)
    and binds the mesh to it with geodesic voxel binding

Only needs numpy, scipy and Pillow (all part of ComfyUI's Python).
"""
import argparse, io, json, os, struct, sys
import numpy as np
from PIL import Image, ImageFilter

CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


# ----------------------------------------------------------------------------- GLB in / out

def read_glb(path):
    data = open(path, 'rb').read()
    _, _, total = struct.unpack_from('<III', data, 0)
    off, js, blob = 12, None, b''
    while off < total:
        ln, typ = struct.unpack_from('<II', data, off)
        off += 8
        chunk = data[off:off + ln]
        off += ln
        if typ == 0x4E4F534A:
            js = json.loads(chunk)
        elif typ == 0x004E4942:
            blob = chunk
    return js, blob


def accessor(js, blob, i):
    a = js['accessors'][i]
    bv = js['bufferViews'][a['bufferView']]
    dt = np.dtype(CT[a['componentType']])
    n = NC[a['type']]
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = bv.get('byteStride', 0) or dt.itemsize * n
    arr = np.ndarray((a['count'], n), dt, blob, off, (stride, dt.itemsize)).copy()
    if a.get('normalized') and dt.kind != 'f':
        arr = arr.astype(np.float32) / np.iinfo(dt).max
    return arr


def image_of(js, blob, tex_index):
    src = js['textures'][tex_index]
    src = src.get('source', src.get('extensions', {}).get('EXT_texture_webp', {}).get('source'))
    bv = js['bufferViews'][js['images'][src]['bufferView']]
    o = bv.get('byteOffset', 0)
    return Image.open(io.BytesIO(blob[o:o + bv['byteLength']]))


class GlbWriter:
    def __init__(self):
        self.bin = bytearray()
        self.views, self.accessors = [], []

    def view(self, raw, target=None, stride=None):
        while len(self.bin) % 4:
            self.bin.append(0)
        v = {'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(raw)}
        if target:
            v['target'] = target
        if stride:
            v['byteStride'] = stride
        self.bin += raw
        self.views.append(v)
        return len(self.views) - 1

    def acc(self, arr, typ, ctype, normalized=False, target=None, minmax=False, pad_to=None):
        arr = np.ascontiguousarray(arr)
        count = arr.shape[0]
        stride = None
        if pad_to and arr.strides[0] != pad_to:
            padded = np.zeros((count, pad_to), np.uint8)
            padded[:, :arr.strides[0]] = arr.view(np.uint8).reshape(count, -1)
            raw, stride = padded.tobytes(), pad_to
        else:
            raw = arr.tobytes()
        a = {'bufferView': self.view(raw, target, stride), 'componentType': ctype, 'count': count, 'type': typ}
        if normalized:
            a['normalized'] = True
        if minmax:
            a['min'] = [float(x) for x in arr.min(0)]
            a['max'] = [float(x) for x in arr.max(0)]
        self.accessors.append(a)
        return len(self.accessors) - 1

    def write(self, path, js):
        js['buffers'] = [{'byteLength': len(self.bin)}]
        js['bufferViews'] = self.views
        js['accessors'] = self.accessors
        text = json.dumps(js, separators=(',', ':')).encode()
        text += b' ' * (-len(text) % 4)
        while len(self.bin) % 4:
            self.bin.append(0)
        total = 12 + 8 + len(text) + 8 + len(self.bin)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, total))
            f.write(struct.pack('<II', len(text), 0x4E4F534A))
            f.write(text)
            f.write(struct.pack('<II', len(self.bin), 0x004E4942))
            f.write(self.bin)


# ----------------------------------------------------------------------------- textures

def team_mask(rgb, centre=308.0, half=30.0):
    """1 where the texture is magenta (the part the game recolours per team)."""
    a = rgb.astype(np.float32) / 255
    mx, mn = a.max(2), a.min(2)
    d = mx - mn
    sat = np.where(mx > 1e-5, d / np.maximum(mx, 1e-5), 0)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    with np.errstate(divide='ignore', invalid='ignore'):
        hue = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    hue = np.nan_to_num(hue)
    soft = min(12.0, half * 0.6)
    dh = np.abs(((hue - centre + 180) % 360) - 180)
    m = np.clip((half + soft - dh) / soft, 0, 1) * np.clip((sat - 0.38) / 0.15, 0, 1) * np.clip((mx - 0.16) / 0.1, 0, 1)
    return m


def hue_of(rgb):
    a = rgb.astype(np.float32) / 255
    mx, mn = a.max(2), a.min(2)
    d = mx - mn
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    with np.errstate(divide='ignore', invalid='ignore'):
        hue = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return np.nan_to_num(hue), np.where(mx > 1e-5, d / np.maximum(mx, 1e-5), 0), mx


def build_texture(base, orm, size, ao_strength=0.7, mask=True, hue=(308.0, 30.0), snow=None):
    base = base.convert('RGB')
    if snow:
        # a coloured patch that should have been snow (the generator sometimes paints the
        # shadow under an object purple): repaint that hue range white
        px = np.asarray(base).astype(np.float32)
        h, s, v = hue_of(px)
        m = ((h >= snow[0]) & (h <= snow[1]) & (s > 0.22)).astype(np.float32)
        m = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.5))).astype(np.float32)[..., None] / 255
        white = np.array([232, 240, 252], np.float32) * (0.82 + 0.18 * v[..., None])
        base = Image.fromarray(np.clip(px * (1 - m) + white * m, 0, 255).astype(np.uint8))
    rgb = np.asarray(base).astype(np.float32)
    if orm is not None and ao_strength > 0:
        ao = np.asarray(orm.convert('RGB').resize(base.size, Image.BILINEAR))[..., 0].astype(np.float32) / 255
        rgb *= (1 - ao_strength + ao_strength * ao)[..., None]
    rgb = np.clip(rgb, 0, 255).astype(np.uint8)
    out = Image.fromarray(rgb)
    cover = 0.0
    if mask:
        m = team_mask(np.asarray(base), hue[0], hue[1])
        mi = Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
        cover = float(np.asarray(mi).mean() / 255)
        out.putalpha(Image.eval(mi, lambda v: 255 - v))
    if out.size[0] != size:
        out = out.resize((size, size), Image.LANCZOS)
    return out, cover


def webp_bytes(img, quality=90):
    b = io.BytesIO()
    img.save(b, 'WEBP', quality=quality, method=6, exact=True)
    return b.getvalue()


# ----------------------------------------------------------------------------- skeleton

def groups_1d(vals, gap):
    """Split sorted 1D values into runs separated by more than `gap`; returns [(lo, hi), ...]."""
    s = np.sort(vals)
    cut = np.where(np.diff(s) > gap)[0]
    lo = np.concatenate([[0], cut + 1])
    hi = np.concatenate([cut, [len(s) - 1]])
    return [(float(s[a]), float(s[b])) for a, b in zip(lo, hi)]


def mid(pts, axis):
    return float((pts[:, axis].min() + pts[:, axis].max()) / 2)


def find_legs(V, grid, zmin=None):
    """Go up through the solid model slice by slice; as long as there is an empty column in the
    middle, the two sides are legs. Returns the height where they join and their centres."""
    solid, lo, vox = grid
    low = V[V[:, 1] < 0.06]
    reach = np.abs(low[:, 0]).max() + 0.03
    xs = lo[0] + (np.arange(solid.shape[0]) + 0.5) * vox
    zs = lo[2] + (np.arange(solid.shape[2]) + 0.5) * vox
    zsel = zs > zmin if zmin is not None else np.ones(len(zs), bool)
    crotch, centres, miss = None, {}, 0
    for iy in range(solid.shape[1]):
        y = lo[1] + (iy + 0.5) * vox
        if y < 0.03:
            continue
        if y > 0.75:
            break
        sl = solid[:, iy, :][:, zsel]
        col = sl.any(1) & (np.abs(xs) < reach)
        ok = False
        idx = np.where(col)[0]
        if len(idx) > 4:
            empty = ~col[idx[0]:idx[-1] + 1]
            # the widest run of empty columns that touches the middle
            best, run, start = None, 0, 0
            for k, e in enumerate(np.append(empty, False)):
                if e:
                    if run == 0:
                        start = k
                    run += 1
                elif run:
                    a, b = xs[idx[0] + start], xs[idx[0] + k - 1]
                    if a < 0.07 and b > -0.07 and (best is None or run > best[0]):
                        best = (run, a, b)
                    run = 0
            if best is not None and best[0] >= 2:
                split = (best[1] + best[2]) / 2
                cen = []
                for side in (xs > split, xs < split):
                    occ = sl & (side & col)[:, None]
                    ix, iz = np.where(occ)
                    if len(ix) < 3:
                        cen = None
                        break
                    zz = zs[zsel][iz]
                    cen.append([float((xs[ix].min() + xs[ix].max()) / 2), float(y), float((zz.min() + zz.max()) / 2)])
                if cen:
                    centres[round(float(y), 3)] = (cen[0], cen[1])
                    crotch, ok = float(y), True
        if not ok:
            miss += 1
            if miss >= 3 and crotch is not None or miss >= 8:
                break
        else:
            miss = 0
    return crotch, centres


def find_arm(V, side, ymin):
    """Walk from the hand tip towards the body in thin slices; stop where the slice suddenly
    gets tall (the torso). Returns the centre line of the arm, tip first."""
    X = V[:, 0] * side
    cand = V[:, 1] > ymin
    tip = float(X[cand].max())
    dx = 0.012
    line, thick, prev = [], [], None
    x = tip
    while x > 0.03:
        m = cand & (X <= x) & (X > x - dx)
        pts = V[m]
        x -= dx
        if len(pts) < 3:
            continue
        runs = groups_1d(pts[:, 1], 0.035)
        if prev is None:
            run = max(runs, key=lambda r: r[1])  # the tip slice: there is only the hand
        else:
            over = [r for r in runs if r[0] <= prev[1] + 0.02 and r[1] >= prev[0] - 0.02]
            if not over:
                break
            run = max(over, key=lambda r: min(r[1], prev[1]) - max(r[0], prev[0]))
        t = run[1] - run[0]
        if len(thick) >= 4 and (t > min(thick[-3:]) + 0.075 or t > 0.36):
            break  # the slice suddenly reaches down the side of the body: this is the armpit
        sel = pts[(pts[:, 1] >= run[0]) & (pts[:, 1] <= run[1])]
        line.append([side * (x + dx / 2), (run[0] + run[1]) / 2, mid(sel, 2)])
        thick.append(t)
        prev = run
    return np.array(line), (float(np.median(thick)) if thick else 0.05)


def find_ears(grid, floor_y):
    """Two separate things sticking up from the head (ears, antlers, horns): scan down from the
    top while the slices have an empty middle. Returns (base, tip) of the left one, or None."""
    solid, lo, vox = grid
    xs = lo[0] + (np.arange(solid.shape[0]) + 0.5) * vox
    zs = lo[2] + (np.arange(solid.shape[2]) + 0.5) * vox
    levels = []
    for iy in range(solid.shape[1] - 1, 0, -1):
        y = lo[1] + (iy + 0.5) * vox
        if y < floor_y:
            break
        sl = solid[:, iy, :]
        col = sl.any(1)
        idx = np.where(col)[0]
        if len(idx) == 0:
            continue
        left, right = col & (xs > 0.012), col & (xs < -0.012)
        middle = col & (np.abs(xs) <= 0.012)
        if middle.any() or not left.any() or not right.any():
            if levels:
                break
            if middle.any() and len(idx) > 6:
                break   # the top of the head itself: nothing sticks up
            continue
        ix, iz = np.where(sl & left[:, None])
        levels.append([float((xs[ix].min() + xs[ix].max()) / 2), float(y), float((zs[iz].min() + zs[iz].max()) / 2)])
    if len(levels) < 5:
        return None
    return levels[-1], levels[0]


def symmetry_plane(V):
    """The vertical plane the body is a mirror image about: (x offset, yaw in radians). Judged by
    the upper body, because a tail or a bag further down is not symmetric. A trimmed distance
    ignores the parts that have no counterpart."""
    from scipy.spatial import cKDTree
    U = V[V[:, 1] > 0.42]
    if len(U) > 5000:
        U = U[np.random.default_rng(1).choice(len(U), 5000, replace=False)]
    def cost(x, yaw):
        c, s = np.cos(yaw), np.sin(yaw)
        P = np.stack([(U[:, 0] - x) * c + U[:, 2] * s, U[:, 1], -(U[:, 0] - x) * s + U[:, 2] * c], 1)
        d = cKDTree(P).query(P * [-1, 1, 1])[0]
        return float(np.sort(d)[:int(len(d) * 0.8)].mean())
    x, yaw = float((U[:, 0].min() + U[:, 0].max()) / 2), 0.0
    for sx, sa in ((0.03, 0.08), (0.01, 0.03), (0.003, 0.01), (0.001, 0.004)):
        for _ in range(8):
            c = [(cost(x + i * sx, yaw + j * sa), x + i * sx, yaw + j * sa) for i in (-1, 0, 1) for j in (-1, 0, 1)]
            b = min(c)
            if (b[1], b[2]) == (x, yaw):
                break
            x, yaw = b[1], b[2]
    return x, yaw


def drop_loose(V, F, grid):
    """Faces of small pieces that float free of the body are generator noise."""
    from scipy import ndimage
    solid, lo, vox = grid
    lab, n = ndimage.label(solid, np.ones((3, 3, 3)))
    if n < 2:
        return F, 0
    size = np.bincount(lab.ravel()); size[0] = 0
    cell = np.floor((V - lo) / vox).astype(int)
    ok = size[lab[cell[:, 0], cell[:, 1], cell[:, 2]]] > size.max() * 0.03
    keep = ok[F].all(1)
    return F[keep], int((~keep).sum())


def rotation_between(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v, c = np.cross(a, b), float(a @ b)
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def centre_tail(V, N, J, names, joints, weights, scale=1.0, goal_dir=None):
    """Swing a tail that was drawn to one side round to the middle of the back."""
    ids = [names.index(n) for n in ('tail', 'tail2')]
    w = (np.isin(joints, ids) * weights).sum(1) / 255.0
    base = J['tail'][1].astype(np.float64)
    far = V[w > 0.9]
    if len(far) < 20:
        return V, N
    out = np.linalg.norm(far - base, axis=1)
    tip = far[out > np.quantile(out, 0.8)].mean(0)
    # first round the vertical axis to the back, then roll the end under the root
    d = tip - base
    goal = np.array([0.0, d[1], -np.hypot(d[0], d[2])])
    yaw = np.arctan2(d[0], -d[2])
    c, s = np.cos(yaw), np.sin(yaw)
    R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    if abs((R @ d)[0]) > 0.02:
        R = R.T
    if goal_dir is not None:
        R = rotation_between(d, np.array(goal_dir, np.float64))
    k = (w * w * (3 - 2 * w))[:, None]
    P = (V - base) @ R.T * scale + base
    P[:, 0] -= base[0]
    V2 = V * (1 - k) + P * k
    N2 = N * (1 - k) + (N @ R.T) * k
    for n in ('tail', 'tail2'):
        par, pos = J[n]
        q = R @ (pos - base) * scale + base
        J[n] = (par, np.array([0.0 if n == 'tail' else q[0] - base[0], q[1], q[2]], np.float32))
    return V2.astype(np.float32), N2


def paddle_tail(V, N, UV, F, tex, J, names, joints, weights):
    """A beaver's flat scaly tail, built by hand: the root sits at the tail joint, the paddle
    sweeps down and out behind. Its picture goes into a strip added to the side of the texture."""
    from PIL import ImageDraw
    size, keep = tex.size[0], 0.86
    sw = size - int(size * keep)
    strip = Image.new('RGB', (sw, size), (78, 50, 38)); d = ImageDraw.Draw(strip)
    rng = np.random.default_rng(3); ch, cw = size // 26, sw // 5
    for r in range(27):
        for c in range(-1, 6):
            x, y, g = c * cw + (r % 2) * cw // 2, r * ch, int(rng.integers(-9, 10))
            d.rounded_rectangle([x + 2, y + 2, x + cw - 2, y + ch - 2], ch // 4, fill=(112 + g, 74 + g, 56 + g))
            d.line([x + 6, y + 5, x + cw - 7, y + 5], fill=(140 + g, 98 + g, 76 + g), width=3)
    strip = strip.filter(ImageFilter.GaussianBlur(1.4))
    new = Image.new('RGBA', (size, size)); new.paste(tex.convert('RGBA').resize((int(size * keep), size), Image.LANCZOS), (0, 0)); new.paste(strip.convert('RGBA'), (int(size * keep), 0))
    UV = UV * [int(size * keep) / size, 1]
    base = J['tail'][1].astype(np.float64); base[0] = 0
    P = np.array([base + [0, 0.03, 0.05], [0, base[1] - 0.10, base[2] - 0.13], [0, 0.055, base[2] - 0.24], [0, 0.085, base[2] - 0.43]])
    m, n = 18, 16
    pos, uv, tt = [], [], []
    for i in range(m + 1):
        t = i / m; b = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3]; c = sum(k * p for k, p in zip(b, P))
        tan = 3 * (1 - t) ** 2 * (P[1] - P[0]) + 6 * t * (1 - t) * (P[2] - P[1]) + 3 * t * t * (P[3] - P[2]); tan /= np.linalg.norm(tan)
        up = np.cross(tan, [1, 0, 0]); up *= np.sign(up[1]) or 1
        s = np.clip((t - 0.1) / 0.45, 0, 1); wide = 0.05 + 0.085 * s * s * (3 - 2 * s)
        if t > 0.62: wide *= np.sqrt(max(0.0, 1 - ((t - 0.62) / 0.38) ** 2))
        thick = (0.045 - 0.03 * min(1, t * 1.6)) * (1 if t < 0.8 else np.sqrt(max(0.0, 1 - ((t - 0.8) / 0.2) ** 2)))
        for j in range(n + 1):
            a = 2 * np.pi * j / n; x, y = np.cos(a), np.sin(a)
            pos.append(c + np.array([x * wide, 0, 0]) + up * y * thick); tt.append(t)
            uv.append([(int(size * keep) + sw * (0.06 + 0.88 * (x + 1) / 2)) / size, 0.02 + 0.96 * t])
    pos, uv, tt = np.array(pos), np.array(uv), np.array(tt)
    f = []
    for i in range(m):
        for j in range(n):
            a, b = i * (n + 1) + j, (i + 1) * (n + 1) + j
            f += [[a, a + 1, b], [a + 1, b + 1, b]]
    f = np.array(f); fn = np.cross(pos[f[:, 1]] - pos[f[:, 0]], pos[f[:, 2]] - pos[f[:, 0]])
    mid_line = pos.reshape(m + 1, n + 1, 3).mean(1)[f[:, 0] // (n + 1)]
    if ((pos[f].mean(1) - mid_line) * fn).sum() < 0:
        f, fn = f[:, ::-1], -fn
    nn = np.zeros_like(pos)
    for k in range(3): np.add.at(nn, f[:, k], fn)
    nn = nn.reshape(m + 1, n + 1, 3); nn[:, 0] += nn[:, n]; nn[:, n] = nn[:, 0]; nn = nn.reshape(-1, 3)
    nn /= np.maximum(1e-9, np.linalg.norm(nn, axis=1, keepdims=True))
    half = pos.reshape(m + 1, n + 1, 3)[m // 2].mean(0)
    J['tail'] = (J['tail'][0], base.astype(np.float32)); J['tail2'] = ('tail', half.astype(np.float32))
    w2 = np.clip((tt - 0.35) / 0.35, 0, 1); q2 = np.round(255 * w2).astype(np.uint8)
    jt = np.zeros((len(pos), 4), np.uint8); jt[:, 0], jt[:, 1] = names.index('tail'), names.index('tail2')
    wt = np.zeros((len(pos), 4), np.uint8); wt[:, 1] = q2; wt[:, 0] = 255 - q2
    F = np.concatenate([F, f + len(V)])
    return np.concatenate([V, pos]).astype(np.float32), np.concatenate([N, nn]), np.concatenate([UV, uv]), F, new, np.concatenate([joints, jt]), np.concatenate([weights, wt])


def find_tail(V, lm):
    """Whatever hangs out behind the hips. Returns (base, tip) or None."""
    hz, hy = lm['hips'][2], lm['hips'][1]
    sel = V[(V[:, 2] < hz - 0.13) & (V[:, 1] > 0.05) & (V[:, 1] < hy + 0.3) & (np.abs(V[:, 0]) < 0.5)]
    if len(sel) < 120:
        return None
    d = hz - sel[:, 2]
    tip = sel[d > np.quantile(d, 0.9)].mean(0)
    near = sel[d < np.quantile(d, 0.15)].mean(0)
    base = np.array([near[0] * 0.5, near[1], hz - 0.09])
    if np.linalg.norm(tip - base) < 0.1:
        return None
    return [float(v) for v in base], [float(v) for v in tip]


def auto_landmarks(V, grid):
    lm = {}
    crotch, legs = find_legs(V, grid)
    if crotch is None or crotch < 0.07:
        # a tail on the ground hides the gap between the legs: look at the front half only
        low = V[V[:, 1] < 0.1]
        c2, l2 = find_legs(V, grid, (low[:, 2].min() + low[:, 2].max()) / 2 - 0.02)
        if c2 is not None and c2 >= 0.07:
            crotch, legs = c2, l2
    legless = crotch is None or crotch < 0.07
    lm['legless'] = bool(legless)
    hips_y = 0.2 if legless else crotch + 0.035
    if not legless:
        ys = sorted(legs)
        def at(y):
            k = min(ys, key=lambda v: abs(v - y))
            L, R = legs[k]
            return [(L[0] - R[0]) / 2, y, (L[2] + R[2]) / 2]
        top = at(crotch - 0.02)
        ankle_y = 0.07
        knee_y = (crotch + ankle_y) / 2 + 0.01
        shin = at(min(0.16, knee_y))
        lm['hipL'] = [top[0], hips_y - 0.01, top[2]]
        lm['kneeL'] = [at(knee_y)[0], knee_y, at(knee_y)[2]]
        lm['ankleL'] = [at(ankle_y)[0], ankle_y, shin[2]]
        lm['toeL'] = [at(0.03)[0], 0.02, at(0.03)[2] + 0.04]
    arms = []
    for side in (1, -1):
        line, th = find_arm(V, side, hips_y + 0.02)
        arms.append((line, th))
    if all(len(a[0]) >= 6 for a in arms):
        L, R = arms[0][0].copy(), arms[1][0].copy()
        n = min(len(L), len(R))
        R[:, 0] *= -1
        line = (L[:n] + R[:n]) / 2  # symmetric model: average both sides
        th = (arms[0][1] + arms[1][1]) / 2
        tip, end = line[0], line[-1]
        d = (end - tip) / max(1e-6, np.linalg.norm(end - tip))
        shoulder = end + d * 0.03
        lm['shoulderL'] = [float(v) for v in shoulder]
        lm['handL'] = [float(v) for v in (tip + d * 0.03)]
        lm['wristL'] = [float(v) for v in (tip + d * 0.085)]
        lm['elbowL'] = [float(v) for v in line[int(round((n - 1) * 0.56))]]
        lm['armThick'] = th
    else:
        lm['shoulderL'] = [0.2, 0.62, 0.0]; lm['elbowL'] = [0.3, 0.52, 0.0]; lm['wristL'] = [0.38, 0.44, 0.0]; lm['handL'] = [0.42, 0.4, 0.0]
    sh_y, sh_x = lm['shoulderL'][1], abs(lm['shoulderL'][0])
    def centre_z(y, half=0.1):
        pts = V[(np.abs(V[:, 1] - y) < 0.015) & (np.abs(V[:, 0]) < half)]
        return mid(pts, 2) if len(pts) > 3 else 0.0
    # neck: the narrowest place between the shoulders and the head
    best, neck_y = 1e9, sh_y + 0.07
    for y in np.arange(sh_y + 0.035, min(0.9, sh_y + 0.125), 0.01):
        pts = V[(np.abs(V[:, 1] - y) < 0.012) & (np.abs(V[:, 0]) < max(0.12, sh_x * 0.9))]
        if len(pts) < 6:
            continue
        w = (pts[:, 0].max() - pts[:, 0].min()) * (pts[:, 2].max() - pts[:, 2].min())
        if w < best:
            best, neck_y = w, float(y)
    chest_y = hips_y + (sh_y - hips_y) * 0.5
    # a tail would pull the centre of the hip slice backwards, so take the legs' depth there
    lm['hips'] = [0.0, hips_y, centre_z(hips_y) if legless else lm['hipL'][2]]
    lm['chest'] = [0.0, chest_y, centre_z(chest_y)]
    lm['neck'] = [0.0, neck_y, centre_z(neck_y)]
    lm['top'] = [0.0, 1.0, centre_z(0.9)]
    return lm


def mirror(p):
    return [-p[0], p[1], p[2]]


def build_skeleton(lm, extras):
    """Joints as {name: (parent, position)} and the line segments that belong to each bone."""
    J, S = {}, {}
    def joint(name, parent, pos, segs):
        J[name] = (parent, np.array(pos, np.float32))
        S[name] = [(np.array(a, np.float32), np.array(b, np.float32)) for a, b in segs]
    hips, chest, neck, top = lm['hips'], lm['chest'], lm['neck'], lm['top']
    shL, elL, wrL, haL = lm['shoulderL'], lm['elbowL'], lm['wristL'], lm['handL']
    shR, elR, wrR, haR = mirror(shL), mirror(elL), mirror(wrL), mirror(haL)
    inner = lambda p: [p[0] * 0.55, p[1], p[2]]
    joint('root', None, [0, 0, 0], [])
    hip_segs = [(hips, chest)]
    if not lm['legless']:
        hip_segs.append((lm['hipL'], mirror(lm['hipL'])))
    else:
        hip_segs.append(([0, 0.02, hips[2]], hips))
    joint('hips', 'root', hips, hip_segs)
    joint('chest', 'hips', chest, [(chest, neck), (inner(shL), inner(shR))])
    joint('head', 'chest', neck, [(neck, top)])
    joint('top', 'head', top, [])
    for s, sh, el, wr, ha in (('L', shL, elL, wrL, haL), ('R', shR, elR, wrR, haR)):
        joint('arm' + s + '1', 'chest', sh, [(sh, el)])
        joint('arm' + s + '2', 'arm' + s + '1', el, [(el, ha)])
        joint('hand' + s, 'arm' + s + '2', wr, [])
    if not lm['legless']:
        for s, f in (('L', lambda p: p), ('R', mirror)):
            hp, kn, an, toe = f(lm['hipL']), f(lm['kneeL']), f(lm['ankleL']), f(lm['toeL'])
            joint('leg' + s + '1', 'hips', hp, [(hp, kn)])
            joint('leg' + s + '2', 'leg' + s + '1', kn, [(kn, an), (an, toe)])
            joint('foot' + s, 'leg' + s + '2', an, [])
    for e in extras or []:
        joint(e['name'], e['parent'], e['from'], [(e['from'], e['to'])])
        if e.get('mirror'):
            joint(e['mirror'], e['parent'], mirror(e['from']), [(mirror(e['from']), mirror(e['to']))])
    return J, S


# ----------------------------------------------------------------------------- binding

def voxelise(V, F, vox):
    from scipy import ndimage
    lo = V.min(0) - vox * 2.5
    dims = np.ceil((V.max(0) + vox * 2.5 - lo) / vox).astype(int)
    grid = np.zeros(dims, bool)
    tri = V[F]
    edge = np.maximum.reduce([np.linalg.norm(tri[:, 0] - tri[:, 1], axis=1), np.linalg.norm(tri[:, 1] - tri[:, 2], axis=1), np.linalg.norm(tri[:, 2] - tri[:, 0], axis=1)])
    steps = np.clip(np.ceil(edge / (vox * 0.45)).astype(int), 1, 40)
    for n in np.unique(steps):
        t = tri[steps == n]
        i, j = np.meshgrid(np.arange(n + 1), np.arange(n + 1), indexing='ij')
        keep = i + j <= n
        a, b = (i[keep] / n)[None, :, None], (j[keep] / n)[None, :, None]
        pts = t[:, None, 0] * (1 - a - b) + t[:, None, 1] * a + t[:, None, 2] * b
        idx = np.floor((pts.reshape(-1, 3) - lo) / vox).astype(int)
        grid[idx[:, 0], idx[:, 1], idx[:, 2]] = True
    solid = ndimage.binary_fill_holes(grid)
    return solid, lo


def bind(V, F, J, S, grid, power=4.0, smooth=3):
    from scipy import sparse
    from scipy.sparse.csgraph import dijkstra
    from scipy.spatial import cKDTree
    solid, lo, vox = grid
    ids = -np.ones(solid.shape, np.int64)
    cells = np.argwhere(solid)
    ids[solid] = np.arange(len(cells))
    rows, cols, wts = [], [], []
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                if (dx, dy, dz) <= (0, 0, 0):
                    continue
                nb = cells + (dx, dy, dz)
                ok = (nb >= 0).all(1) & (nb < solid.shape).all(1)
                a, nbk = np.where(ok)[0], nb[ok]
                b = ids[nbk[:, 0], nbk[:, 1], nbk[:, 2]]
                good = b >= 0
                rows.append(a[good]); cols.append(b[good])
                wts.append(np.full(good.sum(), vox * np.sqrt(dx * dx + dy * dy + dz * dz)))
    rows, cols, wts = np.concatenate(rows), np.concatenate(cols), np.concatenate(wts)
    n = len(cells)
    graph = sparse.csr_matrix((np.concatenate([wts, wts]), (np.concatenate([rows, cols]), np.concatenate([cols, rows]))), shape=(n, n))
    centres = lo + (cells + 0.5) * vox
    tree = cKDTree(centres)
    names = [k for k in J if S[k]]
    vcell = ids[tuple(np.floor((V - lo) / vox).astype(int).T)]
    miss = vcell < 0
    if miss.any():
        vcell[miss] = tree.query(V[miss])[1]
    D = np.zeros((len(V), len(names)), np.float32)
    for bi, name in enumerate(names):
        pts = []
        for a, b in S[name]:
            k = max(2, int(np.linalg.norm(b - a) / (vox * 0.5)) + 1)
            pts.append(a[None] + (b - a)[None] * np.linspace(0, 1, k)[:, None])
        src = np.unique(tree.query(np.concatenate(pts))[1])
        dist = dijkstra(graph, directed=False, indices=src, min_only=True)
        dist[~np.isfinite(dist)] = 1e3
        D[:, bi] = dist[vcell]
    r = (D + vox * 1.5) / (D.min(1, keepdims=True) + vox * 1.5)
    W = r ** -power
    # smooth over the welded surface so that duplicated seam vertices stay identical
    key = np.round(V / (vox * 0.02)).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    Ww = W[first]
    Fw = inv[F]
    e = np.concatenate([Fw[:, [0, 1]], Fw[:, [1, 2]], Fw[:, [2, 0]]])
    m = len(first)
    A = sparse.csr_matrix((np.ones(len(e) * 2, np.float32), (np.concatenate([e[:, 0], e[:, 1]]), np.concatenate([e[:, 1], e[:, 0]]))), shape=(m, m))
    A.data[:] = 1
    deg = np.maximum(1, np.asarray(A.sum(1)).reshape(-1, 1))
    for _ in range(smooth):
        Ww = Ww * 0.5 + (A @ Ww) / deg * 0.5
    W = Ww[inv]
    order = np.argsort(-W, axis=1)[:, :4]
    top = np.take_along_axis(W, order, 1)
    top[top < 0.03 * top[:, :1]] = 0
    top /= top.sum(1, keepdims=True)
    q = np.round(top * 255).astype(np.int32)
    q[:, 0] += 255 - q.sum(1)
    order = np.where(q > 0, order, 0)
    return names, order.astype(np.uint8), q.astype(np.uint8), int(n)


# ----------------------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src'); ap.add_argument('dst')
    ap.add_argument('--rig', default=None, help='name in rigs.json; binds the mesh to a skeleton')
    ap.add_argument('--tex', type=int, default=1024)
    ap.add_argument('--normal', action='store_true', help='keep the normal map')
    ap.add_argument('--yaw', type=float, default=0, help='turn the model around the vertical axis (degrees)')
    ap.add_argument('--ao', type=float, default=0.7)
    ap.add_argument('--nomask', action='store_true')
    ap.add_argument('--keepsize', action='store_true', help='do not scale to height 1 (still put on the ground)')
    ap.add_argument('--quality', type=int, default=90)
    ap.add_argument('--maskhue', default='308,30', help='hue in degrees and half width of the colour that becomes the team colour')
    ap.add_argument('--align', action='store_true', help='turn long objects so that their long side is the x axis')
    ap.add_argument('--level', nargs='?', const='base', default='', help='stand a tilted object upright: by its base (default) or by its axis of symmetry ("axis")')
    ap.add_argument('--snowhue', default='', help='hue range "from,to" (degrees) that is repainted as snow')
    a = ap.parse_args()

    js, blob = read_glb(a.src)
    prim = js['meshes'][0]['primitives'][0]
    V = accessor(js, blob, prim['attributes']['POSITION']).astype(np.float64)
    N = accessor(js, blob, prim['attributes']['NORMAL']).astype(np.float64)
    UV = accessor(js, blob, prim['attributes']['TEXCOORD_0']).astype(np.float64)
    F = accessor(js, blob, prim['indices']).reshape(-1, 3).astype(np.int64)
    if a.yaw:
        c, s = np.cos(np.radians(a.yaw)), np.sin(np.radians(a.yaw))
        rot = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
        V, N = V @ rot.T, N @ rot.T
    if a.level == 'axis':
        # Trees: stand the line from the centre of mass to the tip exactly upright.
        # (for a cone the tip is the point furthest from the centre of mass, which is more
        # reliable than principal axes when the tree is as wide as it is tall)
        c = V - V.mean(0)
        up = c[:, 1] > 0
        d = np.linalg.norm(c, axis=1) * up
        tip = c[d > np.quantile(d[up], 0.995)].mean(0)
        ax = tip / np.linalg.norm(tip)
        t = np.array([0.0, 1.0, 0.0])
        v, cth = np.cross(ax, t), float(ax @ t)
        level = float(np.degrees(np.arccos(np.clip(cth, -1, 1))))
        if 0.5 < level < 50:
            vx = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
            rot = np.eye(3) + vx + vx @ vx / (1 + cth)
            V, N = V @ rot.T, N @ rot.T
    elif a.level:
        # Objects drawn from above come out tilted towards the camera. Stand them upright: try
        # tilts and keep the one where most of the model's underside lies flat on the ground.
        # The side it stands on is the biggest flat patch of its convex hull that faces down.
        from scipy.spatial import ConvexHull
        hull = ConvexHull(V)
        tri = V[hull.simplices]
        area = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) / 2
        nrm = hull.equations[:, :3]
        down = nrm[:, 1] < -0.84   # within about 33 degrees of straight down
        best_n, best_a = None, 0.0
        for i in np.argsort(-area * down)[:12]:
            if not down[i]:
                continue
            same = down & (nrm @ nrm[i] > np.cos(np.radians(5)))
            tot = area[same].sum()
            if tot > best_a:
                best_a, best_n = tot, (nrm[same] * area[same][:, None]).sum(0)
        level = 0.0
        if best_n is not None:
            n0 = best_n / np.linalg.norm(best_n)
            t = np.array([0.0, -1.0, 0.0])
            v, c = np.cross(n0, t), float(n0 @ t)
            level = float(np.degrees(np.arccos(np.clip(c, -1, 1))))
            if 0.5 < level < 34:
                vx = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
                rot = np.eye(3) + vx + vx @ vx / (1 + c)
                V, N = V @ rot.T, N @ rot.T
    else:
        level = 0.0
    if a.align:
        # turn the model so that its smallest bounding rectangle lies along the axes, long side on x
        best = None
        for deg in np.arange(0, 180, 1.0):
            c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg))
            x, z = V[:, 0] * c + V[:, 2] * s, -V[:, 0] * s + V[:, 2] * c
            dx, dz = x.max() - x.min(), z.max() - z.min()
            if best is None or dx * dz < best[0]:
                best = (dx * dz, deg, dx, dz)
        deg = best[1] + (90 if best[3] > best[2] else 0)
        c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg))
        rot = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
        V, N = V @ rot.T, N @ rot.T
    V[:, 1] -= V[:, 1].min()
    h = V[:, 1].max()
    if not a.keepsize:
        V /= h
    low = V[V[:, 1] < V[:, 1].max() * 0.12]
    V[:, 0] -= (low[:, 0].min() + low[:, 0].max()) / 2
    V[:, 2] -= (low[:, 2].min() + low[:, 2].max()) / 2
    sym = (0.0, 0.0)
    if a.rig:
        sym = symmetry_plane(V)
        c, s = np.cos(sym[1]), np.sin(sym[1])
        rot = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
        V[:, 0] -= sym[0]
        V, N = V @ rot.T, N @ rot.T
    V = V.astype(np.float32)

    lm, cfg, auto = None, {}, None
    if a.rig:
        rigs_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'rigs.json')
        rigs = json.load(open(rigs_path)) if os.path.exists(rigs_path) else {}
        cfg = rigs.get(a.rig, {})
        vox = 1 / 110
        solid, lo = voxelise(V, F, vox)
        grid = (solid, lo, vox)
        F, loose = drop_loose(V, F, grid)
        if loose:
            solid, lo = voxelise(V, F, vox)
            grid = (solid, lo, vox)
        lm = auto_landmarks(V, grid)
        # the body's axis, not the toes, is the centre the hero turns around
        shift = lm['hips'][2]
        V[:, 2] -= shift
        lo[2] -= shift
        for k, v in lm.items():
            if isinstance(v, list):
                v[2] -= shift
        for k, v in cfg.get('set', {}).items():
            lm[k] = v
        # things that swing: ears and a tail get a bone each if the model has them
        extras = list(cfg.get('extras', []))
        if cfg.get('ears', True):
            ears = find_ears(grid, lm['neck'][1] + 0.12)
            if ears:
                extras.append({'name': 'earL', 'parent': 'head', 'from': ears[0], 'to': ears[1], 'mirror': 'earR'})
                lm['earL'] = [ears[0], ears[1]]
        if cfg.get('tail', True):
            tail = find_tail(V, lm)
            if tail:
                half = [(a + b) / 2 for a, b in zip(tail[0], tail[1])]
                extras.append({'name': 'tail', 'parent': 'hips', 'from': tail[0], 'to': half})
                extras.append({'name': 'tail2', 'parent': 'tail', 'from': half, 'to': tail[1]})
                lm['tail'] = [tail[0], tail[1]]
        cfg = dict(cfg, extras=extras)
        auto = {k: ([round(float(x), 3) for x in v] if isinstance(v, list) and not isinstance(v[0], list) else v) for k, v in lm.items()}

    mat = js['materials'][prim['material']]
    pbr = mat['pbrMetallicRoughness']
    base = image_of(js, blob, pbr['baseColorTexture']['index'])
    orm = image_of(js, blob, mat['occlusionTexture']['index']) if 'occlusionTexture' in mat else None
    tex, cover = build_texture(base, orm, a.tex, a.ao, not a.nomask, tuple(float(v) for v in a.maskhue.split(',')), tuple(float(v) for v in a.snowhue.split(',')) if a.snowhue else None)

    if a.rig:
        J, S = build_skeleton(lm, cfg.get('extras'))
        names, joints, weights, cells = bind(V, F, J, S, grid, power=cfg.get('power', 4.0))
        if cfg.get('rigid'):
            # a hard thing worn on the body (life ring) follows one bone instead of bending
            px = np.asarray(image_of(js, blob, js['materials'][prim['material']]['pbrMetallicRoughness']['baseColorTexture']['index']).convert('RGB')).astype(np.float32)
            hh, ss, vv = hue_of(px)
            iy = np.clip((UV[:, 1] * px.shape[0]).astype(int), 0, px.shape[0] - 1); ix = np.clip((UV[:, 0] * px.shape[1]).astype(int), 0, px.shape[1] - 1)
            r = cfg['rigid']
            hit = (hh[iy, ix] >= r['hue'][0]) & (hh[iy, ix] <= r['hue'][1]) & (ss[iy, ix] > r.get('sat', 0.5)) & (V[:, 1] > r['y'][0]) & (V[:, 1] < r['y'][1])
            from scipy.spatial import cKDTree
            near = np.clip(1 - cKDTree(V[hit]).query(V)[0] / 0.1, 0, 1)   # the skin next to it gives way gradually
            b = names.index(r['bone'])
            for i in np.where(near > 0)[0]:
                full = np.zeros(len(names)); np.add.at(full, joints[i], weights[i] * (1 - near[i])); full[b] += 255 * near[i]
                o = np.argsort(-full)[:4]; q = np.round(full[o] / full[o].sum() * 255).astype(int); q[0] += 255 - q.sum()
                joints[i], weights[i] = o, q
        if cfg.get('tailBehind') and 'tail' in J:
            # a tail that lies against a leg: everything behind this plane and below this height is tail
            z0, y0 = cfg['tailBehind']
            u = np.clip((z0 - V[:, 2]) / 0.03, 0, 1) * np.clip((y0 - V[:, 1]) / 0.08, 0, 1)
            sel = V[u > 0.95]
            top = sel[sel[:, 1] > np.quantile(sel[:, 1], 0.88)].mean(0)
            end = sel[np.linalg.norm(sel - top, axis=1) > np.quantile(np.linalg.norm(sel - top, axis=1), 0.8)].mean(0)
            J['tail'] = ('hips', top.astype(np.float32)); J['tail2'] = ('tail', ((top + end) / 2).astype(np.float32))
            far = np.linalg.norm(V - top, axis=1) > np.linalg.norm(end - top) / 2
            for i in np.where(u > 0)[0]:
                t = int(round(255 * u[i])); o = joints[i, 0]
                joints[i] = [names.index('tail2' if far[i] else 'tail'), o, 0, 0]; weights[i] = [t, 255 - t, 0, 0]
        if 'tail' in J:
            V, N = centre_tail(V, N, J, names, joints, weights, cfg.get('tailScale', 1.0), cfg.get('tailGoal'))
        if cfg.get('paddle'):
            V, N, UV, F, tex, joints, weights = paddle_tail(V, N, UV, F, tex, J, names, joints, weights)
    w = GlbWriter()
    attrs = {
        'POSITION': w.acc(V, 'VEC3', 5126, target=34962, minmax=True),
        'NORMAL': w.acc(np.round(N / np.maximum(1e-9, np.linalg.norm(N, axis=1, keepdims=True)) * 127).astype(np.int8), 'VEC3', 5120, normalized=True, target=34962, pad_to=4),
        'TEXCOORD_0': w.acc(np.round(np.clip(UV, 0, 1) * 65535).astype(np.uint16), 'VEC2', 5123, normalized=True, target=34962),
    }
    report = {'verts': int(len(V)), 'tris': int(len(F)), 'team_cover': round(cover, 4), 'height_src': float(h), 'level': level}
    nodes = [{'name': 'mesh', 'mesh': 0}]
    out = {'asset': {'version': '2.0', 'generator': 'pack.py'}, 'scene': 0, 'extensionsUsed': ['KHR_mesh_quantization', 'EXT_texture_webp'], 'extensionsRequired': ['KHR_mesh_quantization', 'EXT_texture_webp']}

    if a.rig:
        report['auto'] = auto
        report['voxels'] = cells
        report['sym'] = [round(sym[0], 4), round(float(np.degrees(sym[1])), 2)]
        report['loose'] = loose
        order = list(J)
        index = {n: i for i, n in enumerate(order)}
        remap = np.array([index[n] for n in names], np.uint8)
        attrs['JOINTS_0'] = w.acc(remap[joints], 'VEC4', 5121, target=34962)
        attrs['WEIGHTS_0'] = w.acc(weights, 'VEC4', 5121, normalized=True, target=34962)
        ibm = np.zeros((len(order), 16), np.float32)
        for i, n in enumerate(order):
            parent, pos = J[n]
            m = np.eye(4, dtype=np.float32)
            m[:3, 3] = -pos
            ibm[i] = m.T.reshape(-1)
            local = pos - (J[parent][1] if parent else 0)
            node = {'name': n, 'translation': [float(x) for x in local]}
            kids = [index[k] + 1 for k in order if J[k][0] == n]
            if kids:
                node['children'] = kids
            nodes.append(node)
        nodes[0]['skin'] = 0
        out['skins'] = [{'joints': [i + 1 for i in range(len(order))], 'skeleton': 1, 'inverseBindMatrices': w.acc(ibm, 'MAT4', 5126)}]
        out['scenes'] = [{'nodes': [0, 1]}]
        report['bones'] = order
    else:
        out['scenes'] = [{'nodes': [0]}]

    idx = w.acc(F.reshape(-1, 1).astype(np.uint16 if len(V) < 65536 else np.uint32), 'SCALAR', 5123 if len(V) < 65536 else 5125, target=34963)
    images = [{'bufferView': w.view(webp_bytes(tex, a.quality)), 'mimeType': 'image/webp'}]
    textures = [{'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': 0}}}]
    material = {'name': 'm', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': 0.9}}
    if a.normal and 'normalTexture' in mat:
        nm = image_of(js, blob, mat['normalTexture']['index']).convert('RGB').resize((a.tex, a.tex), Image.LANCZOS)
        images.append({'bufferView': w.view(webp_bytes(nm, 88)), 'mimeType': 'image/webp'})
        textures.append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': 1}}})
        material['normalTexture'] = {'index': 1}
    out.update({
        'nodes': nodes,
        'meshes': [{'primitives': [{'attributes': attrs, 'indices': idx, 'material': 0}]}],
        'materials': [material], 'textures': textures, 'images': images,
        'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
    })
    os.makedirs(os.path.dirname(os.path.abspath(a.dst)), exist_ok=True)
    w.write(a.dst, out)
    report['bytes'] = os.path.getsize(a.dst)
    print(json.dumps(report))


if __name__ == '__main__':
    main()
