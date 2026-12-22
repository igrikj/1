import sys, time
from concurrent.futures import ProcessPoolExecutor
from glb import GLB
import roach_mesh as R


def job(a):
    return getattr(R, a[0])(*a[1:])


def build(path, with_anim=True):
    jobs = [('head',), ('torso',)] + [(f, s) for f in ('arm', 'leg', 'brow', 'antenna') for s in 'LR'] + [('lid', s, u) for s in 'LR' for u in (True, False)]
    extra = [('wing', 'L'), ('wing', 'R'), ('hindwing', 'L'), ('hindwing', 'R'), ('eyeball', 'L'), ('eyeball', 'R'), ('mouth',)]
    with ProcessPoolExecutor(4) as ex:
        r = list(ex.map(job, jobs + extra))
    skin = R.join(r[:len(jobs)])
    w = r[len(jobs):]
    g = GLB()
    skinid, idx = g.skeleton(R.BONES)
    parts = [('skin', [skin], None), ('wings', [R.join(w[0:2])], None), ('membrane', [R.join(w[2:4])], None),
             ('eyes', [R.join(w[4:6])], None), ('mouth', [w[6][0]], R.MOUTHS[1:]), ('lips', [w[6][1]], R.MOUTHS[1:])]
    for name, ms, morphs in parts:
        mat = g.material(name, roughnessFactor=0.5)
        prims = [g.prim(m, mat) for m in ms]
        g.node(root=True, name='roach_' + name, mesh=g.mesh(name, prims, morphs), skin=skinid)
        print(f'{name:9s} верш. {sum(len(m["v"]) for m in ms):6d}  треуг. {sum(len(m["t"]) for m in ms):6d}')
    if with_anim:
        import roach_anim
        roach_anim.add(g, idx)
    g.save(path)
    print(path, len(g.bin) // 1024, 'КБ')


if __name__ == '__main__':
    t = time.time()
    build(sys.argv[1], '--no-anim' not in sys.argv)
    print(f'{time.time()-t:.1f} c')
