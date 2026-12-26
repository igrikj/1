"""models.bin / people.bin -> base64 text: page hosts serve plain text to every visitor, binary files only to some."""
import sys, base64, shutil
B, OUT = sys.argv[1:3]
for n in ('models', 'people'):
    open(f'{OUT}/{n}.txt', 'w').write(base64.b64encode(open(f'{B}/{n}.bin', 'rb').read()).decode()); shutil.copy(f'{B}/{n}.json', f'{OUT}/{n}.json')
