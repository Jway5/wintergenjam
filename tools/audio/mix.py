# Builds the game's sound from CC0 recordings (sources: assets/audio/CREDITS.md).
#   python tools/audio/mix.py [sfx] [music]       reads .assets/audio, writes assets/audio
# Every effect is layered from several recordings, made equally loud by ear weighting, and packed
# into one file (sfx.mp3) with a table of positions (sfx.json).
import sys, json, pathlib
from concurrent.futures import ProcessPoolExecutor
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import numpy as np, av
from scipy import signal
import snd
from snd import SR
ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC, OUT = ROOT / '.assets/audio', ROOT / 'assets/audio'
INDEX = {}
def index():
    if not INDEX:
        for p in sorted(SRC.rglob('*')):
            if p.is_file() and not p.name.startswith('._') and p.suffix.lower() in ('.wav', '.ogg', '.flac', '.mp3'):
                INDEX.setdefault(p.name.split('.')[0], p); INDEX.setdefault(p.parent.name + '/' + p.name.split('.')[0], p)
    return INDEX
cache = {}
def src(name):
    if name not in cache:
        x = snd.trim(snd.load(index()[name], True), -50); cache[name] = x / (np.abs(x).max() + 1e-9)
    return cache[name]
def filt(x, kind, f, order=2): return signal.sosfilt(signal.butter(order, f, kind, fs=SR, output='sos'), x)

# ---- layers: each returns (start in samples, signal)
def L(name, g=0, rate=1.0, at=0.0, lp=0, hp=0, start=0.0, dur=0.0, att=0.0, rel=0.03, rev=False):
    x = src(name).copy()
    if start: x = x[int(start * SR):]
    if rate != 1: x = signal.resample(x, int(len(x) / rate))
    if dur: x = x[:int(dur * SR)]
    if lp: x = filt(x, 'low', lp)
    if hp: x = filt(x, 'high', hp)
    if rev: x = x[::-1]
    a, r = max(int(att * SR), 24), min(int(rel * SR), len(x))
    x[:a] *= np.linspace(0, 1, a); x[-r:] *= np.linspace(1, 0, r) ** 1.5
    return int(at * SR), x * 10 ** (g / 20)
def T(f0, f1, dur, g=0, at=0.0):                      # a thump: falling sine
    t = np.arange(int(dur * SR)) / SR; f = f1 + (f0 - f1) * np.exp(-t * 18 / dur * 0.35)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 5.5 / dur); x[:48] *= np.linspace(0, 1, 48)
    return int(at * SR), x * 10 ** (g / 20)
def mix(layers):
    out = np.zeros(max(a + len(x) for a, x in layers))
    for a, x in layers: out[a:a + len(x)] += x
    return out
def room(x, wet=-16, size=0.5, lp=4500, seed=1):      # open-air tail
    n = int(size * SR); r = np.random.default_rng(seed); ir = r.normal(size=n) * np.exp(-np.arange(n) / n * 7)
    ir = filt(ir, 'low', lp); ir[:int(0.012 * SR)] = 0; ir /= np.sqrt((ir ** 2).sum())
    y = signal.fftconvolve(x, ir) * 10 ** (wet / 20); y[:len(x)] += x; return y

def ear(x):                                           # loudest 80 ms, weighted roughly like hearing (A curve)
    X = np.fft.rfft(x, len(x) + SR // 4); f = np.fft.rfftfreq(len(x) + SR // 4, 1 / SR) + 1e-6; f2 = f * f
    A = 12194 ** 2 * f2 ** 2 / ((f2 + 20.6 ** 2) * np.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2)) * 1.26
    y = np.fft.irfft(X * np.maximum(A, 0.03)); w = int(0.08 * SR)
    return snd.db(np.sqrt(np.convolve(y ** 2, np.ones(w) / w, 'same').max()))
def finish(x, loud):
    x = filt(x, 'high', 30); x = x / (np.abs(x).max() + 1e-9)
    for _ in range(4):                                # reach the loudness; soft clip what sticks out
        x = x * 10 ** ((loud - ear(x)) / 20); x = 0.95 * np.tanh(x / 0.95)
    x = snd.trim(x, -52, 0.001); n = min(len(x), int(0.02 * SR)); x[-n:] *= np.linspace(1, 0, n)
    return x.astype(np.float32)

W = ['snow_step_wet-0%d' % i for i in range(1, 10)]
H = ['hit%02d' % i for i in range(1, 38)]
G = 'Corsica_S-Walking_on_snow_covered_gravel_'
def recipes():
    R = {}
    def add(name, loud, variants, wet=None, size=0.5): R[name] = (loud, variants, wet, size)
    # snowballs
    add('throw', -25, [[L('swish-%d' % s, 0, r), L('sfx100v2_air_03', -13, 1.0 + k * 0.08, hp=900), L(W[4], -15, 1.3, lp=5000)] for k, (s, r) in enumerate([(9, .8), (1, .75), (4, .75), (7, .8)])])
    add('throwbig', -21, [[L('swish-%d' % s, 0, .5), L('sfx100v2_air_03', -9, .7, hp=500), L(W[6], -9, .9, lp=5000), T(160, 70, .16, -10)] for s in (3, 5, 8)])
    add('hit', -18, [[L(W[a], 0, r, lp=7500), L(H[b], -1, 1.15, lp=2600), L('sfx100v2_hit_02', -5, .9), T(210, 80, .11, -5)] for a, b, r in [(4, 9, 1.1), (6, 13, 1.1), (3, 14, 1.2), (4, 16, .92), (6, 10, .95)]])
    add('hitbig', -14, [[L(W[a], 0, .85, lp=6500), L('qubodupImpactMeat02', 0, r), L(H[b], 0, .9, lp=3000), T(170, 48, .26, 0), L('bfh1_falling_05', -14, 1, at=.05)] for a, b, r in [(6, 10, 1), (3, 15, 1.1), (4, 17, .9)]], -20)
    add('hitice', -15, [[L('bfh1_glass_breaking_0%d' % g, -5, .85), L('ice', -9, start=.12), L(H[10], 0, 1, lp=2500), T(190, 60, .18, -2)] for g in (1, 3)], -20)
    add('puff', -28, [[L(W[a], 0, r, lp=4500), L('sfx100v2_hit_02', -10, .8)] for a, r in [(4, .95), (6, 1.0), (3, 1.0), (4, 1.2)]])
    add('hurt', -15, [[L('qubodupImpactMeat02', 0, r), L(W[4], -4, 1), L(H[a], 0, 1, lp=1800), T(140, 45, .24, 2)] for a, r in [(9, 1), (14, 1.12), (13, .9)]])
    add('mark', -25, [[L('bfh1_hit_05', 0, r), L('sfx100v2_hit_02', -8, 1.6)] for r in (1, 1.08)])
    add('markbig', -21, [[L('bfh1_hit_05', 0, .8), L('hit_02', -3, 1), T(320, 140, .08, -3)]])
    add('pack', -30, [[L(W[a], 0, r, lp=5500, dur=.17)] for a, r in [(0, 1.25), (3, 1.25), (5, 1.2), (6, 1.15), (4, 1.0)]])
    add('packed', -24, [[L('sfx100v2_glass_01', -4, 1), L(W[6], 0, 1.3, lp=6000)]])
    add('step', -34, [[L(W[a], 0, r, lp=5000, dur=.24)] for a, r in [(4, .95), (6, .95), (3, 1.05), (0, 1.1), (5, 1.1), (1, 1.05)]])
    add('stepice', -36, [[L(G + 'and_ice_%02d' % a, 0, 1.1, dur=.2)] for a in (3, 7, 12)])
    # ice and cold
    add('freeze', -15, [[L('coldsnap', 0, .9), L('freeze', -4, 1.5, start=.35, dur=.9, rel=.4), L('bfh1_glass_breaking_04', -8, .7), T(300, 90, .3, -6)]], -16, .7)
    add('thaw', -18, [[L('bfh1_glass_breaking_0%d' % a, 0, .95), L('bfh1_glass_falling_02', -7, 1, at=.05), L(W[4], -4, 1)] for a in (2, 5)], -18)
    # the big snowball
    add('ball', -17, [[L('slam_0%d' % a, 0, .8, lp=2500), L(W[b], -4, .75, lp=4000), T(120, 45, .24, 1)] for a, b in [(4, 6), (6, 4), (1, 3)]], -20)
    add('bounce', -14, [[L('slam_02', 0, r), L(H[21], 0, .8, lp=1800), L('bfh1_falling_04', -11, .8, at=.04), T(90, 34, .42, 4)] for r in (.75, .65)], -16, .7)
    add('crush', -13, [[L('bfh1_rock_breaking_01', -5, .7, lp=5000), L('qubodupImpactStone', 0, .7), L('bfh1_falling_05', -5, .8), T(100, 32, .5, 4)]], -16, .7)
    add('rolled', -14, [[L('qubodupImpactMeat02', 0, .8), L('bfh1_falling_01', -2, .75, at=.06), L('spring_02', -8, .9, at=.12), T(110, 36, .45, 3)]], -18)
    add('popout', -18, [[L('plop_01', 0, .8), L(W[8], -4, 1), L('spring_07', -8, 1.3, at=.03)]])
    # big abilities
    add('slam', -11, [[L('Chunky_Explosion', 0, 1.5, start=.12, dur=1.1, rel=.7), L('slam_02', 0, .6), L('bfh1_rock_breaking_01', -8, .6), L('bfh1_falling_04', -7, .7, at=.08), T(95, 28, .7, 5)]], -14, .9)
    add('boom', -13, [[L('bang_0%d' % a, 0, .8, lp=4500), L('bfh1_falling_0%d' % b, -6, .85, at=.05), L(W[8], -3, .7), T(120, 34, .5, 3)] for a, b in [(1, 5), (9, 4)]], -15, .8)
    add('land', -17, [[L('slam_04', 0, .9, lp=3000), L(W[7], -2, .9), T(130, 45, .25, 1)]])
    add('boulder', -16, [[L('bfh1_rock_falling_03', -4, .5, lp=2500), L('Earth_Element_Magic_Spell_3', -3, 1.6, start=.25, dur=.8, rel=.4), L(W[8], -4, .6), T(80, 36, .5, 1)]], -18)
    add('icicle', -18, [[L('spell_02', 0, 1), L('swish-10', 0, .5), L('sfx100v2_glass_06', -7, 1.1)]], -18)
    add('icethrow', -18, [[L('ice', -2, 1.1, start=.1), L('swish-3', 0, .5), L('sfx100v2_air_03', -8, .8)]], -18)
    add('hook', -18, [[L('chain_02', -3, 1), L('swish-8', 0, .45), L('sfx100v2_air_03', -9, .8)]])
    add('flurry', -18, [[x for k in range(5) for x in (L('swish-%d' % (9 + k % 3), -k * .6, .7 + .07 * k, at=.035 * k), L(W[4], -9, 1.3, at=.035 * k, lp=5000, dur=.1))] + [L('sfx100v2_air_03', -8, .7)]])
    add('spin', -20, [[x for k in range(4) for x in (L('swish-9', -2.5 * k, .62 + .05 * k, at=.09 * k),)] + [L('sfx100v2_air_03', -9, .8)]])
    add('skipper', -19, [[L('sfx100v2_glass_01', -8, .8), L('swish-9', 0, .7), L('sfx100v2_air_03', -6, 1.1)]])
    add('ricochet', -21, [[L('sfx100v2_glass_0%d' % g, 0, .8), L('hit_02', -3, 1.1)] for g in (1, 4)])
    add('whoosh', -18, [[L('sfx100v2_air_02', -5, 1.7, rel=.2), L('swish-%d' % s, 0, .32), L(W[8], -10, .8)] for s in (3, 7)])
    add('slide', -17, [[L('swish-3', 0, .35), L('sfx100v2_misc_03', -7, .9, lp=6000, rel=.3), L(W[8], -2, .7, at=.03), L('snow_step_dry-02', -4, 1)]])
    add('gale', -14, [[L('sfx100v2_air_01', -7, 1.6, rel=.6, dur=1.2, lp=7000), L('wind_woosh_loop', 0, 1.3, start=1.6, dur=1.3, att=.12, rel=.8), L('swish-3', 0, .25), T(110, 50, .4, -6)]], -16, .8)
    add('blink', -18, [[L('teleport', 0, 2, start=.3, rel=.3), L('coldsnap', -9, 1.4), L('sfx100v2_air_03', -8, 1)]], -14, .6)
    add('wall', -16, [[L('bfh1_rock_falling_01', -5, .7, lp=5000), L(W[7], 0, .75), L(W[8], -2, .65, at=.12), L('slam_06', -2, .8, at=.2), T(90, 42, .3, 0, at=.2)]], -18)
    add('build', -17, [[L('wooden_01', 0, 1), L('bfh1_wood_hit_03', 0, 1, at=.12), L('qubodupImpactWood', 0, 1.05, at=.24), L('metal_03', -12, 1, at=.26), L(W[6], -4, 1, at=.1)]])
    add('cannon', -20, [[L('cannon_0%d' % a, 0, 1.25, lp=5000), L(W[4], -8, 1.2), T(150, 55, .16, -1)] for a in (1, 4)])
    add('drift', -17, [[L(W[8], 0, .6), L('bfh1_falling_05', -4, .8), L('snow_step_dry-02', 0, .8), T(110, 45, .25, -2)]])
    add('smash', -14, [[L('bfh1_rock_breaking_03', -4, .75), L('bfh1_falling_04', -3, .9), L('slam_07', 0, .8), T(100, 38, .4, 1)]], -18)
    add('shield', -18, [[L('spring_05', -3, .85), L('bubble_01', -4, .8), L('magical_3', -6, 1.2, dur=.7, rel=.4)]], -16)
    add('reflect', -17, [[L('spring_07', 0, r), L('hit_03', -4, 1.1), L('sfx100v2_glass_01', -14, .7)] for r in (1.05, 1.2)])
    add('howl', -14, [[L('howl', 0, .84), L('howl', -5, 1.05, at=.16), L('howl', -9, .95, at=.3)]], -9, 1.2)
    add('bubble', -18, [[L('bubble_01', 0, 1), L('bubble_02', -3, 1.2, at=.1), L('Cure4', -9, 1.2)]], -16)
    add('pop', -18, [[L('pop', 0, .8), L('plop_01', -2, 1.1), L('splash_09', -6, 1.4)]])
    add('splash', -15, [[L('splash_%02d' % a, 0, .9), L('splash_10', -4, .7), T(170, 60, .2, -2)] for a in (13, 14, 2)], -20)
    add('sap', -17, [[L('slime_%02d' % a, 0, .8), L('slime_04', 0, .8), T(150, 60, .15, -4)] for a in (9, 10)])
    add('fire', -17, [[L('spell_fire_06', 0, .9), L('spell_fire_04', -5, 1, at=.1, rel=.5), L('bfh1_wood_breaking_03', -8, 1)]])
    add('dive', -18, [[L(W[7], 0, .8), L('swish-7', 0, .35), L('bfh1_falling_05', -7, 1, at=.06)]])
    # good things
    add('heal', -23, [[L('Cure%d' % c, 0, 1)] for c in (3, 1)], -16)
    add('jinglethrow', -19, [[L('jingle', 0, 1.1), L('swish-9', 0, .6), L('sfx100v2_air_03', -9, 1)]])
    add('jingle', -20, [[L('chimes', -5, 1), L('jingle', 0, 1)]], -12, .9)
    add('gift', -16, [[L('Cure6', 0, 1), L('item_gem_04', -7, 1), L('paper_01', -5, 1), L('jingle', -4, 1.25, at=.12)]], -14, .8)
    add('cocoa', -18, [[L('Cure8', 0, 1.1), L('splash_10', -4, 1.2), L('Cure2', -6, .9, at=.1)]], -16)
    # the match
    add('kill', -13, [[L('gong_01', -3, .8), L('bang_03', 0, .9), L('bfh1_glass_breaking_01', -9, .8), L('qubodupImpactMetal', -6, .8), T(110, 38, .5, 3)]], -14, .9)
    add('killfar', -20, [[L('bang_03', 0, 1), L(W[4], -5, .8), T(120, 50, .25, 0)]], -14, .7)
    add('death', -13, [[L('gong_02', 0, .6), L('hit35', 0, .7), L('bfh1_glass_breaking_04', -11, .55, at=.05), T(120, 28, .9, 3)]], -10, 1.3)
    add('respawn', -18, [[L('Cure7', 0, .9), L('teleport', -4, 1.6, start=.2, rel=.4)]], -14)
    add('horn', -12, [[L('theircoming3_0', 0, 1.7, dur=1.5, rel=.7), L('jingle', 0, 1), L('jingle', -2, 1.12, at=.3), L('chimes', -8, 1.1, at=.1)]], -12, 1.2)
    add('go', -12, [[L('theircoming3_0', 0, 2, dur=.9, rel=.4), L('jingle', 0, 1.1), L('bang_01', -3, .9), T(110, 45, .4, -1)]], -12, 1)
    add('tick', -20, [[L('sfx100v2_wood_hit_02', 0, .9), L('sfx100v2_hit_02', 0, .8), T(140, 70, .12, 0)]], -14)
    add('warn', -20, [[L('theircoming3_0', 0, 1.9, dur=.42, rel=.15), L('theircoming3_0', 0, 2.25, at=.24, dur=.6, rel=.3)]], -14, .8)
    cheer = lambda s, g=0: L('applause-clapping-church-crowd-immersive', g, 1, start=s, dur=3.6, att=.15, rel=2.2, hp=250)
    add('goal', -9, [[L('Chunky_Explosion', 0, 1.2, start=.1, dur=1.6, rel=1), L('victory_sting_0', 1, 1, dur=3.4, rel=1.2), cheer(14, -2), L('crowd_shouting_0', -3, 1.12, start=8, dur=3.4, att=.1, rel=2), L('fw_03', -8, 1, at=.5), L('fw_05', -8, .9, at=1.1), T(90, 28, .8, 3)]], -14, 1)
    add('goalbad', -12, [[L('Chunky_Explosion', 0, 1, start=.1, dur=1.6, rel=1), L('oooooooooo', 3, 1), L('gong_02', -2, .55), T(85, 27, .9, 3)]], -10, 1.3)
    add('cheer', -20, [[cheer(20), L('crowd_shouting_0', 0, 1.1, start=4, dur=3, att=.2, rel=1.8)]])
    # menus
    add('ui', -29, [[L('click_3', 0, 1.2)]]); add('hover', -38, [[L('menu_change', 0, .8)]])
    add('pick', -20, [[L('sfx100v2_hit_01', 0, 1), L('sfx100v2_glass_05', -8, .9), L('swish-9', -2, .7)]], -14)
    add('ready', -27, [[L('Ding', -4, .5), L('sfx100v2_glass_01', -6, .75)]])
    return R

def loop_roll(seconds=3.0):                           # the ball grinding through snow; wraps around seamlessly
    n = int(seconds * SR); out = np.zeros(n); r = np.random.default_rng(5)
    for k in range(64):
        x = L(G + '%02d' % (1 + k % 18) if k % 3 else W[k % 9], r.uniform(-9, 0), r.uniform(.45, .7), lp=2200, att=.05, rel=.12)[1]
        i = (int(k / 64 * n + r.uniform(0, .04) * SR) + np.arange(len(x))) % n; np.add.at(out, i, x)
    w = np.tile(r.normal(size=n), 3); w = filt(w, 'low', 95, 3)[n:2 * n]; out += w / np.abs(w).max() * 1.6
    out = np.tile(out, 3); out = filt(out, 'high', 35)[n:2 * n]
    return (out * 10 ** ((-20 - ear(out)) / 20)).clip(-.95, .95).astype(np.float32)

def encode(path, x, kbps):
    x = np.atleast_2d(x).astype(np.float32); path.parent.mkdir(parents=True, exist_ok=True)
    with av.open(str(path), 'w') as c:
        st = c.add_stream('libmp3lame', rate=SR); st.layout = 'stereo' if len(x) == 2 else 'mono'; st.bit_rate = kbps * 1000; st.format = 'fltp'
        N = 1152
        for i in range(0, x.shape[1], N):
            f = av.AudioFrame.from_ndarray(np.ascontiguousarray(x[:, i:i + N]), format='fltp', layout=st.layout.name); f.sample_rate = SR; f.pts = i
            c.mux(st.encode(f))
        c.mux(st.encode(None))

def sfx():
    R = recipes(); jobs = [(k, v) for k in R for v in range(len(R[k][1]))]; done = {}
    for name, v in jobs:
        loud, variants, wet, size = R[name]; x = mix(variants[v])
        done.setdefault(name, []).append(finish(room(x, wet, size) if wet is not None else x, loud))
    # a click at 0.1 s lets the game measure the decoder's delay
    parts = [np.zeros(int(.1 * SR)), np.array([.9, -.9, .9, -.9]), np.zeros(int(.2 * SR))]; pos = sum(map(len, parts)); table = {}
    for name, xs in done.items():
        for x in xs:
            table.setdefault(name, []).append([round(pos / SR, 5), round(len(x) / SR, 4)])
            pad = np.zeros(int(.04 * SR)); parts += [x, pad]; pos += len(x) + len(pad)
    roll = loop_roll(); pre = int(.1 * SR); parts += [roll[-pre:], roll, roll[:pre], np.zeros(pre)]
    table['roll'] = [[round((pos + pre) / SR, 5), len(roll) / SR]]
    x = np.concatenate(parts); encode(OUT / 'sfx.mp3', x, 112)
    (OUT / 'sfx.json').write_text(json.dumps({'click': .1, 'sounds': table}, separators=(',', ':')))
    for k, xs in done.items(): print('%-12s x%d  %s s  ear %s  peak %s' % (k, len(xs), '/'.join('%.2f' % (len(a) / SR) for a in xs), '/'.join('%.0f' % ear(a) for a in xs), '/'.join('%.1f' % snd.db(np.abs(a).max()) for a in xs)))
    print('sfx: %d sounds, %.1f s' % (len(jobs), len(x) / SR))

# name: (file, loops, target rms, tail to cut)
MUSIC = {
    'menu': ('christmass', True), 'battle1': ('Christmas_synths', True), 'battle2': ('snow_fest_0', True),
    'finale': ('super_santa_claus_bpm170_0', True), 'win': ('JingleBells_0', False), 'lose': ('happy_akward_trumpet_loop', False),
}
def track(name):
    f, loops = MUSIC[name]; x = snd.load(index()[f])
    if name in ('win', 'lose'): x = snd.trim(x, -40)[:, :int((30 if name == 'win' else 32) * SR)]; k = int(3 * SR); x[:, -k:] *= np.linspace(1, 0, k) ** 1.5
    if name in ('menu', 'battle2'): x = snd.trim(x, -40)
    e = signal.sosfilt(signal.butter(2, 150, 'high', fs=SR, output='sos'), x); x = x * 10 ** ((-19 - snd.db(np.sqrt((e ** 2).mean()))) / 20)
    x = .92 * np.tanh(x / .92); n = x.shape[1]; info = {'len': n / SR}
    if loops: p = int(.2 * SR); x = np.concatenate([x[:, -p:], x, x[:, :p]], 1); info['loop'] = .2   # room for the decoder's delay
    encode(OUT / (name + '.mp3'), x, 112); return name, info
def ambience():
    x = snd.load(index()['crowd_shouting_0']); w = snd.load(index()['wind1'])[:, :x.shape[1]]
    x = signal.sosfilt(signal.butter(2, [200, 1500], 'band', fs=SR, output='sos'), x); x = x / np.sqrt((x ** 2).mean()) * .022; w = w / np.sqrt((w ** 2).mean()) * .011
    y = x + w; k = int(2 * SR); t = np.linspace(0, np.pi / 2, k); y[:, :k] = y[:, :k] * np.sin(t) + y[:, -k:] * np.cos(t); y = y[:, :-k]; p = int(.2 * SR)
    encode(OUT / 'ambience.mp3', np.concatenate([y[:, -p:], y, y[:, :p]], 1), 64); return 'ambience', {'len': y.shape[1] / SR, 'loop': .2}

if __name__ == '__main__':
    what = sys.argv[1:] or ['sfx', 'music']; OUT.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(6) as ex:
        js = []
        if 'sfx' in what: js.append(ex.submit(sfx))
        if 'music' in what: ms = [ex.submit(track, n) for n in MUSIC] + [ex.submit(ambience)]
        for j in js: j.result()
        if 'music' in what:
            t = dict(m.result() for m in ms); (OUT / 'music.json').write_text(json.dumps(t)); print(t)
    for p in sorted(OUT.iterdir()): print('%8.0f KB %s' % (p.stat().st_size / 1024, p.name))
