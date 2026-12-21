# Checks the built sound: how fast effects start, clipping, and whether music loops join in time.
import sys, json, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import numpy as np, snd
from scipy import signal
from concurrent.futures import ProcessPoolExecutor
A = pathlib.Path(__file__).resolve().parents[2] / 'assets/audio'; SR = snd.SR
def sfx():
    x = snd.load(A / 'sfx.mp3', True); t = json.loads((A / 'sfx.json').read_text()); off = np.abs(x[:int(.3 * SR)]).argmax() / SR - t['click']
    bad = []; out = []
    for k, vs in t['sounds'].items():
        for a, d in vs:
            y = np.abs(x[int((a + off) * SR):int((a + off + d) * SR)]); e = np.convolve(y, np.ones(96) / 96, 'same'); ms = np.argmax(e > e.max() * .4) / 48
            out.append((k, ms))
    print('decoder delay %.1f ms, peak %.2f' % (off * 1000, np.abs(x).max()))
    print('ms until 40 %% of the peak: ' + ', '.join('%s %.0f' % o for o in out))
def seam(name):
    info = json.loads((A / 'music.json').read_text())[name]; x = snd.load(A / (name + '.mp3'), True); a, n = int(.2 * SR), int(info['len'] * SR); y = x[a:a + n]
    z = np.concatenate([y[-12 * SR:], y[:12 * SR]]); f, t, Z = signal.stft(z, SR, nperseg=1024, noverlap=1024 - 240); M = np.log1p(200 * np.abs(Z)); fl = np.maximum(0, np.diff(M, axis=1)).sum(0); fl -= signal.medfilt(fl, 81); fl = np.maximum(fl, 0); h = len(fl) // 2
    # does the pulse before the seam predict the pulse after it?
    def pulse(v):
        best = (0, 0, 0)
        for p in np.arange(55, 140, .25):
            i = np.arange(len(v)); c = (v * np.exp(-2j * np.pi * i / p)).sum() / v.sum()
            if abs(c) > best[0]: best = (abs(c), p, np.angle(c))
        return best
    s, p, ph = pulse(fl[:h]); v = fl[h:]; i = np.arange(len(v)) + h; c = (v * np.exp(-2j * np.pi * i / p)).sum() / v.sum(); d = np.angle(np.exp(1j * (np.angle(c) - ph))) / (2 * np.pi)
    lv = lambda q: snd.db(np.sqrt((q ** 2).mean()))
    return '%-8s pulse %.0f ms (strength %.2f, after seam %.2f) phase error %.0f ms | level before %.0f, last 0.3 s %.0f, first 0.3 s %.0f, after %.0f | jump %.3f' % (name, p * 5, s, abs(c), d * p * 5, lv(y[-3 * SR:]), lv(y[-SR // 3:]), lv(y[:SR // 3]), lv(y[:3 * SR]), abs(y[-1] - y[0]))
if __name__ == '__main__':
    sfx()
    with ProcessPoolExecutor(4) as ex: print('\n'.join(ex.map(seam, ['menu', 'battle1', 'battle2', 'finale'])))
