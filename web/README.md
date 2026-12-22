# Таракан на мяче — 3D-версия (WebGL)

Игра собирается в один файл `dist/index.html` (модели, шрифт и код внутри, интернет не нужен).

```
npm ci
node build.mjs          # -> dist/index.html, открыть в браузере
```

Управление: левая половина экрана — вести таракана; правая — тап (прыжок), свайп вниз (ползком).
На компьютере: ←/→ или A/D, пробел, ↓, P — пауза.

## Что где
- `models/*.py` — лепка моделей кодом: SDF → сетка → GLB со скелетом. `roach_mesh.py` — форма и кости,
  `roach_anim.py` — 15 анимаций (IK/FK), `props_build.py` — препятствия.
  Пересборка: `pip install numpy scipy scikit-image fast-simplification && python3 models/build.py`
- `assets/*.glb` — готовые модели (открываются в Blender, Godot, Unity).
- `src/ball.js` — ворс мяча: слои-оболочки, волоски запекаются на GPU при запуске.
- `src/gfx.js` — небо, объёмные лучи (рейтмарч с тенями мяча и таракана), bloom, тонмаппинг.
- `src/roach.js`, `src/roach_mat.js` — мимика, взгляд, усы, материалы.
- `src/main.js` — правила игры, камера, управление, автоподбор качества (`TIERS`).
- `tools/shot.mjs` — кадры любого состояния игры, `tools/touch.mjs` — проверка касаний (нужен Playwright).
- `android/` — оболочка для APK, собирается в GitHub Actions (`web.yml`).
