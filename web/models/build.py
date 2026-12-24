"""Пересобрать все модели: python3 models/build.py"""
import os, subprocess, sys
d = os.path.dirname(os.path.abspath(__file__))
for s, o in (('roach_build.py', 'roach.glb'), ('props_build.py', 'props.glb'), ('worlds_build.py', 'worlds.glb'), ('tv_build.py', 'tv.glb')):
    subprocess.check_call([sys.executable, os.path.join(d, s), os.path.join(d, '..', 'assets', o)])
subprocess.check_call([sys.executable, os.path.join(d, 'dog_build.py')])                  # пишет assets/dog.glb сама
