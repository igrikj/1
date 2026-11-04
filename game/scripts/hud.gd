extends CanvasLayer
## Интерфейс: счёт, подсказки, меню, экран проигрыша, предупреждение о крае.

signal restart_pressed

var _root: Control
var _dist: Label
var _best: Label
var _crumbs: Label
var _title: Label
var _subtitle: Label
var _hint: Label
var _bam: Label
var _wind: Label
var _over_box: Control
var _over_title: Label
var _over_info: Label
var _edge_l: TextureRect
var _edge_r: TextureRect
var _flash: ColorRect
var _hint_tween: Tween
var _bam_tween: Tween


func _ready() -> void:
	_root = Control.new()
	_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_root)
	_root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	_edge_l = _make_edge(false)
	_edge_r = _make_edge(true)

	_dist = _label(72)
	_place_top(_dist, 40, 130)
	_best = _label(30, Color(1, 0.95, 0.7))
	_place_top(_best, 125, 165)
	_crumbs = _label(32, Color(1.0, 0.85, 0.5))
	_crumbs.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_place_top(_crumbs, 40, 90)
	_crumbs.offset_right = -30

	_wind = _label(34, Color(0.75, 0.9, 1.0))
	_place_top(_wind, 175, 220)

	_title = _label(92, Color(1.0, 0.85, 0.25))
	_title.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_title.offset_top = 640
	_title.offset_bottom = -300
	_title.text = "ТАРАКАН\nНА МЯЧЕ"
	_subtitle = _label(36)
	_subtitle.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_subtitle.offset_top = 960
	_subtitle.offset_bottom = -40

	_hint = _label(40)
	_hint.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_hint.offset_top = 900
	_hint.offset_bottom = -60
	_hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART

	_bam = _label(120, Color(1.0, 0.95, 0.3))
	_bam.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_bam.offset_bottom = -500
	_bam.text = "БАМ!"
	_bam.modulate.a = 0.0

	_build_over()

	_flash = ColorRect.new()
	_flash.color = Color(1, 1, 1, 0)
	_flash.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_flash)
	_flash.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)


func _label(size: int, color := Color.WHITE) -> Label:
	var l := Label.new()
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	l.add_theme_color_override("font_outline_color", Color(0.08, 0.08, 0.15))
	l.add_theme_constant_override("outline_size", maxi(6, size / 5))
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(l)
	return l


func _place_top(c: Control, top: float, bottom: float) -> void:
	c.set_anchors_and_offsets_preset(Control.PRESET_TOP_WIDE)
	c.offset_top = top
	c.offset_bottom = bottom


func _make_edge(right: bool) -> TextureRect:
	var g := Gradient.new()
	g.set_color(0, Color(1.0, 0.1, 0.05, 0.85))
	g.set_color(1, Color(1.0, 0.1, 0.05, 0.0))
	var tex := GradientTexture2D.new()
	tex.gradient = g
	tex.width = 64
	tex.height = 4
	tex.fill_from = Vector2(1, 0) if right else Vector2(0, 0)
	tex.fill_to = Vector2(0, 0) if right else Vector2(1, 0)
	var r := TextureRect.new()
	r.texture = tex
	r.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	r.stretch_mode = TextureRect.STRETCH_SCALE
	r.mouse_filter = Control.MOUSE_FILTER_IGNORE
	r.modulate.a = 0.0
	_root.add_child(r)
	r.set_anchors_and_offsets_preset(Control.PRESET_RIGHT_WIDE if right else Control.PRESET_LEFT_WIDE)
	if right:
		r.offset_left = -170
	else:
		r.offset_right = 170
	return r


func _build_over() -> void:
	_over_box = Control.new()
	_over_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_over_box)
	_over_box.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	var shade := ColorRect.new()
	shade.color = Color(0.05, 0.05, 0.12, 0.55)
	shade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_over_box.add_child(shade)
	shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	var box := VBoxContainer.new()
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_theme_constant_override("separation", 30)
	box.alignment = BoxContainer.ALIGNMENT_CENTER
	_over_box.add_child(box)
	box.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	box.offset_left = 40
	box.offset_right = -40

	_over_title = _label(64, Color(1.0, 0.6, 0.3))
	_over_title.reparent(box)
	_over_title.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_over_info = _label(40)
	_over_info.reparent(box)

	var btn := Button.new()
	btn.text = "ЕЩЁ РАЗ"
	btn.add_theme_font_size_override("font_size", 52)
	btn.custom_minimum_size = Vector2(380, 120)
	btn.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	btn.pressed.connect(func() -> void: restart_pressed.emit())
	box.add_child(btn)
	_over_box.visible = false


# ---------- публичные методы ----------

func show_menu(best: int, crumbs: int) -> void:
	_title.visible = true
	_subtitle.visible = true
	_subtitle.text = "Коснись экрана, чтобы начать\n\nРекорд: %d м    Крошки: %d" % [best, crumbs]
	_dist.visible = false
	_best.visible = false
	_crumbs.visible = false
	_wind.visible = false
	_over_box.visible = false
	set_edge(0.0, 0.0)


func show_play() -> void:
	_title.visible = false
	_subtitle.visible = false
	_over_box.visible = false
	_dist.visible = true
	_best.visible = true
	_crumbs.visible = true
	_wind.visible = true


func update_play(dist: int, best: int, crumbs: int) -> void:
	_dist.text = "%d м" % dist
	_best.text = "рекорд %d м" % best
	_crumbs.text = "крошки %d" % crumbs


func show_over(reason: String, dist: int, best: int, record: bool, crumbs: int) -> void:
	_over_title.text = reason
	var t := "Пробежал: %d м\n" % dist
	t += "НОВЫЙ РЕКОРД!\n" if record else "Рекорд: %d м\n" % best
	t += "Крошек собрано: %d" % crumbs
	_over_info.text = t
	_over_box.visible = true
	_wind.visible = false
	set_edge(0.0, 0.0)


## side: -1 левый край экрана, +1 правый; amount 0..1
func set_edge(side: float, amount: float) -> void:
	_edge_l.modulate.a = amount if side < 0.0 else 0.0
	_edge_r.modulate.a = amount if side > 0.0 else 0.0


## screen_dir: куда дует на экране (-1 влево, +1 вправо), strength 0..1
func set_wind(screen_dir: float, strength: float) -> void:
	if strength < 0.15:
		_wind.text = ""
		return
	_wind.text = "ВЕТЕР >>>" if screen_dir > 0.0 else "<<< ВЕТЕР"
	_wind.modulate.a = clampf(strength, 0.0, 1.0)


func show_hint(text: String, time := 2.8) -> void:
	if _hint_tween:
		_hint_tween.kill()
	_hint.text = text
	_hint.modulate.a = 1.0
	_hint_tween = create_tween()
	_hint_tween.tween_interval(time)
	_hint_tween.tween_property(_hint, "modulate:a", 0.0, 0.5)


func flash() -> void:
	_flash.color.a = 0.85
	create_tween().tween_property(_flash, "color:a", 0.0, 0.45)


func bam() -> void:
	if _bam_tween:
		_bam_tween.kill()
	_bam.modulate.a = 1.0
	_bam.scale = Vector2(1.6, 1.6)
	_bam.pivot_offset = _bam.size * 0.5
	_bam_tween = create_tween()
	_bam_tween.tween_property(_bam, "scale", Vector2.ONE, 0.25).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	_bam_tween.tween_interval(0.6)
	_bam_tween.tween_property(_bam, "modulate:a", 0.0, 0.4)
