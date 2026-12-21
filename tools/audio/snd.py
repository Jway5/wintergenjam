# Shared helpers for the sound tools: load any audio file, measure it, filter and mix.
import numpy as np, av
from scipy import signal
SR = 48000

def load(path, mono=False):
    """float32 array (channels, samples) at 48 kHz"""
    with av.open(str(path)) as c:
        st = c.streams.audio[0]
        rs = av.AudioResampler(format='fltp', layout='stereo', rate=SR)
        out = []
        for f in c.decode(st):
            f.pts = None
            out += [r.to_ndarray() for r in rs.resample(f)]
        out += [r.to_ndarray() for r in rs.resample(None)]
    x = np.concatenate(out, 1).astype(np.float32)
    return x.mean(0) if mono else x

def db(v): return 20 * np.log10(max(float(v), 1e-9))

def trim(x, floor=-45, pre=0.002):
    """cut silence before and after; x is (samples,) or (channels, samples)"""
    m = np.abs(x) if x.ndim == 1 else np.abs(x).max(0)
    if m.max() <= 0: return x
    idx = np.nonzero(m > m.max() * 10 ** (floor / 20))[0]
    return x[..., max(0, idx[0] - int(pre * SR)): idx[-1] + 1]

def measure(x):
    """what a sound is like, in numbers (mono input)"""
    x = trim(x); n = len(x); pk = np.abs(x).max() + 1e-9
    hop = 240; e = np.sqrt(np.convolve(x ** 2, np.ones(hop) / hop, 'same'))[::hop // 2]
    top = int(e.argmax()); above = np.nonzero(e > e.max() * 0.0316)[0]
    f, p = signal.welch(x, SR, nperseg=min(4096, n)); p = p + 1e-15
    tot = p.sum(); cum = np.cumsum(p) / tot
    band = lambda a, b: float(p[(f >= a) & (f < b)].sum() / tot)
    s = (f > 80) & (f < 12000)
    return dict(dur=n / SR, peak=db(pk), rms=db(np.sqrt((x ** 2).mean())), attack=top * hop / 2 / SR * 1000, body=(above[-1] - above[0]) * hop / 2 / SR,
                cent=float((f * p).sum() / tot), low=band(0, 200), mid=band(200, 2000), high=band(2000, 24000),
                flat=float(np.exp(np.log(p[s]).mean()) / p[s].mean()), f0=float(f[p.argmax()]))
