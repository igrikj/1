# Таракан на мяче (Godot 4.3)

Прототип мобильной игры. Описание механики — в `docs/design.md`.

## Как скачать APK
1. На GitHub откройте вкладку **Actions** → последний запуск **Roach Ball build**.
2. Внизу в разделе **Artifacts** скачайте `roach-ball-android-debug`.
3. Распакуйте zip и установите `roach-ball-debug.apk` на телефон
   (разрешите установку из неизвестных источников).

## Как открыть проект на ПК
1. Скачайте Godot 4.3 (стандартная версия): https://godotengine.org/download/archive/4.3-stable/
2. Import → выберите `game/project.godot` → Run (F5).

## Структура
- `scripts/main.gd` — игровой цикл, физика баланса, препятствия, управление, автотест.
- `scripts/roach.gd` — модель и анимация таракана.
- `scripts/props.gd` — модели препятствий.
- `scripts/air.gd` — потоки воздуха.
- `scripts/hud.gd` — интерфейс.
- `shaders/tennis_ball.gdshader` — процедурный теннисный мяч.

Вся графика пока временная, собрана из примитивов.
