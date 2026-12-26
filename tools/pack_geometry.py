"""models + scans, people -> json and base64 text: page hosts serve plain text to every visitor, binary files only to some."""
import sys, base64, json
B, OUT = sys.argv[1:3]
def load(n): return open(f'{B}/{n}.bin', 'rb').read(), json.load(open(f'{B}/{n}.json'))
def save(n, blob, meta): open(f'{OUT}/{n}.txt', 'w').write(base64.b64encode(blob).decode()); json.dump(meta, open(f'{OUT}/{n}.json', 'w'))
blob, meta = load('models'); blob += b'\0' * (-len(blob) % 4); b2, m2 = load('scans')
for parts in m2.values():
    for p in parts.values():
        for k in ('p', 'nr', 'uv', 'c', 'i'): p[k] += len(blob)
save('models', blob + b2, meta | m2); save('people', *load('people'))
