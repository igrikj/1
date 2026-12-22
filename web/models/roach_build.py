import sys, time
from concurrent.futures import ProcessPoolExecutor
from glb import GLB
import roach_mesh as R


def job(a):
    return getattr(R, a[0])(*a[1:])


def build(path, with_anim=True):
    skin = [('body',)] + [(f, s) for f in ('arm', 'leg', 'brow') for s in 'LR'] + [('lid', s, u) for s in 'LR' for u in (True, False)]
    shell = [('shell_part', p) for p in 'BLR'] + [('antenna', s) for s in 'LR']
    extra = [('hindwing', 'L'), ('hindwing', 'R'), ('eyeball', 'L'), ('eyeball', 'R'), ('sweat',), ('mouth',)]
    with ProcessPoolExecutor(4) as ex:
        r = list(ex.map(job, skin + shell + extra))
    a, b = len(skin), len(skin) + len(shell)
    w = r[b:]
    g = GLB()
    skinid, idx = g.skeleton(R.BONES)
    parts = [('skin', R.join(r[:a]), None), ('shell', R.join(r[a:b]), None), ('membrane', R.join(w[0:2]), None), ('eyes', R.join(w[2:4]), None),
             ('sweat', w[4], None), ('mouth', w[5][0], R.MOUTHS[1:]), ('lips', w[5][1], R.MOUTHS[1:])]
    for name, m, morphs in parts:
        g.node(root=True, name='roach_' + name, mesh=g.mesh(name, [g.prim(m, g.material(name, roughnessFactor=0.5))], morphs), skin=skinid)
        print(f'{name:9s} верш. {len(m["v"]):6d}  треуг. {len(m["t"]):6d}')
    if with_anim:
        import roach_anim
        roach_anim.add(g, idx)
    g.save(path)
    print(path, len(g.bin) // 1024, 'КБ')


if __name__ == '__main__':
    t = time.time()
    build(sys.argv[1], '--no-anim' not in sys.argv)
    print(f'{time.time()-t:.1f} c')
