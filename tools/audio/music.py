# Compare music tracks: tempo, loudness, drive (onsets per second) and how well end meets start.
import sys, pathlib
from concurrent.futures import ProcessPoolExecutor
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import numpy as np, snd
from scipy import signal
def one(p):
    s = snd.load(p); x = s.mean(0); n = len(x)
    f, t, Z = signal.stft(x, snd.SR, nperseg=2048, noverlap=2048 - 480); M = np.log1p(100 * np.abs(Z))
    flux = np.maximum(0, np.diff(M, axis=1)).sum(0); flux = flux - signal.medfilt(flux, 51); fps = 100
    ac = np.correlate(flux - flux.mean(), flux - flux.mean(), 'full')[len(flux) - 1:]
    bpm = [(60 * fps / l, ac[l] / ac[0]) for l in range(30, 100)]; bpm.sort(key=lambda b: -b[1])
    pk = signal.find_peaks(flux, height=flux.std() * 1.2, distance=6)[0]
    lv = [snd.db(np.sqrt((c ** 2).mean())) for c in np.array_split(x, 16)]
    P = np.abs(Z) ** 2; low = P[f < 150].sum() / P.sum()
    m = np.abs(x) > 0.003; first = np.argmax(m) / snd.SR; last = (n - np.argmax(m[::-1])) / snd.SR
    return f"{p.name[:34]:34} {n/snd.SR:6.1f}s bpm {bpm[0][0]:.0f}({bpm[0][1]:.2f}) onsets/s {len(pk)/(n/snd.SR):.1f} low {low:.2f} peak {snd.db(np.abs(x).max()):.0f} sound {first:.2f}-{last:.2f} rms " + ' '.join('%.0f' % v for v in lv)
if __name__ == '__main__':
    with ProcessPoolExecutor(5) as ex:
        for r in ex.map(one, [pathlib.Path(a) for a in sys.argv[1:]]): print(r)
