# Четверо в тумане

Прототип: четверо друзей ищут друг друга ночью в лесу, в густом тумане. Картинка сделана как запись с нагрудной камеры. Пока это небольшой участок без игровых правил: можно ходить, светить фонарём и смотреть, как рядом ищут трое друзей.

## Запуск

Сборки нет, нужен любой статический сервер:

```
cd public && python3 -m http.server 8000
```

Затем откройте `http://localhost:8000`. Нужен браузер с WebGL2.

| | Компьютер | Телефон |
|---|---|---|
| Идти | WASD, Shift — бегом | левый палец |
| Смотреть | мышь | правый палец |
| Фонарь | F | кнопка справа внизу |

Качество, густота тумана, шум камеры, угол объектива и звук меняются в настройках. Если кадров мало, игра сама снижает разрешение, а потом и качество.

## Что где лежит

- `public/js/world.js` — рельеф, расстановка деревьев и предметов, столкновения. Участок 64×64 м замкнут сам на себя, поэтому края не видно.
- `public/js/people.js` — походка, руки с фонарём, поведение друзей.
- `public/js/shaders.js` — материалы, свет, туман, камера, сжатие видео.
- `public/js/renderer.js` — порядок проходов и уровни качества (`QUALITY`).
- `public/js/main.js` — персонажи, управление, настройки.
- `public/js/audio.js` — звук, целиком синтезированный.

Как строится кадр: тени от четырёх фонарей → геометрия → свет → объёмный туман с тенями → сглаживание по времени → экспозиция → объектив и шум матрицы → сжатие.

## Ассеты

Модели и текстуры собираются в Blender (модуль `bpy`) и Python:

```
python tools/make_leaves.py  build
python tools/make_litter.py  build soil.jpg build/litter.exr 2048
python tools/pack_litter.py  build/litter.exr build
python tools/make_forest.py  build bark_disp.jpg
python tools/make_people.py  path/to/ara3d-data/assets build
python tools/make_scans.py   path/to/polyhaven build public/assets
python tools/pack_textures.py build downloads public/assets
```

Фотосканы (пень, стволы, ветки, кора, камни, папоротник, земля) взяты с Poly Haven: для `make_scans.py` нужна папка, где каждый ассет лежит отдельно в glTF 1k, а `forest_leaves_02` — картинками 2k.

Геометрию кладёт на место `python tools/pack_geometry.py build public/assets`.

Проверка картинки без видеокарты: `node tools/shot.mjs out.png '{"w":960,"h":540,"q":"mid","frames":4}'`. Ролик: `node tools/film.mjs out_dir '{"w":1280,"h":720,"q":"mid"}'`. Для обоих нужен Playwright с Chromium.

Чужие материалы и лицензии перечислены в `public/CREDITS.txt`.
