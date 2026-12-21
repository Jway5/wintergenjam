# Table of measurements for a folder of sounds:  python scan.py <folder> [name filter]
import sys, pathlib, re
from concurrent.futures import ProcessPoolExecutor
sys.path.insert(0, str(pathlib.Path(__file__).parent))
import snd
def one(p):
    try: return p, snd.measure(snd.load(p, True))
    except Exception as e: return p, str(e)
if __name__ == '__main__':
    root = pathlib.Path(sys.argv[1]); pat = re.compile(sys.argv[2] if len(sys.argv) > 2 else '.', re.I)
    fs = sorted(p for p in root.rglob('*') if p.suffix.lower() in ('.wav', '.ogg', '.mp3', '.flac') and not p.name.startswith('._') and pat.search(p.relative_to(root).as_posix()))
    print('%-44s %5s %5s %5s %5s %4s %6s %3s %3s %3s %5s %5s' % ('file', 'dur', 'body', 'peak', 'rms', 'att', 'cent', 'lo', 'mid', 'hi', 'flat', 'f0'))
    with ProcessPoolExecutor(8) as ex:
        for p, m in ex.map(one, fs, chunksize=4):
            n = p.relative_to(root).as_posix(); n = n.split('/')[0][:12] + '/' + p.name[-31:]
            print('%-44s' % n, m if isinstance(m, str) else '%5.2f %5.2f %5.0f %5.0f %4.0f %6.0f %3.0f %3.0f %3.0f %5.3f %5.0f' % (m['dur'], m['body'], m['peak'], m['rms'], m['attack'], m['cent'], m['low'] * 100, m['mid'] * 100, m['high'] * 100, m['flat'], m['f0']))
