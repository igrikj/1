extends Node3D
## Синие потоки воздуха: дуги, обтекающие мяч снизу вверх по бокам.
## Узел живёт в системе камеры (камера смотрит вдоль +Z), плоскость дуг — XY.

class Streak:
	var node: MeshInstance3D
	var mat: StandardMaterial3D
	var angle: float       # где сейчас дуга (0 = низ мяча, PI = верх)
	var speed: float
	var side: float        # -1 / +1 — сторона экрана
	var life: float

var radius := 3.0
var speed_mult := 1.0      # общая скорость полёта
var wind_screen := 0.0     # -1..1: ветер влево/вправо на экране

var _streaks: Array[Streak] = []
var _meshes: Array[ArrayMesh] = []
var _rng := RandomNumberGenerator.new()


func _ready() -> void:
	_rng.randomize()
	for k in 4:
		_meshes.append(_arc_mesh(radius + 0.2 + 0.35 * float(k), 0.7 + 0.25 * float(k), 0.07 - 0.01 * float(k)))
	for i in 18:
		var s := Streak.new()
		s.node = MeshInstance3D.new()
		s.mat = StandardMaterial3D.new()
		s.mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		s.mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		s.mat.vertex_color_use_as_albedo = true
		s.mat.cull_mode = BaseMaterial3D.CULL_DISABLED
		s.node.material_override = s.mat
		s.node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(s.node)
		_respawn(s, true)
		_streaks.append(s)


## Дуга-лента радиуса r длиной span (рад): хвост прозрачный и тонкий, голова яркая.
func _arc_mesh(r: float, span: float, width: float) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var n := 24
	for i in n:
		var t0 := float(i) / float(n)
		var t1 := float(i + 1) / float(n)
		var quad := []
		for t in [t0, t1]:
			var a: float = t * span
			var w: float = width * sin(t * PI * 0.85 + 0.15)
			var dir := Vector3(sin(a), -cos(a), 0.0)
			quad.append([dir * (r - w), dir * (r + w), t])
		var c0 := Color(0.25, 0.62, 1.0, pow(t0, 1.5))
		var c1 := Color(0.25, 0.62, 1.0, pow(t1, 1.5))
		st.set_color(c0); st.add_vertex(quad[0][0])
		st.set_color(c0); st.add_vertex(quad[0][1])
		st.set_color(c1); st.add_vertex(quad[1][1])
		st.set_color(c0); st.add_vertex(quad[0][0])
		st.set_color(c1); st.add_vertex(quad[1][1])
		st.set_color(c1); st.add_vertex(quad[1][0])
	return st.commit()


func _respawn(s: Streak, anywhere: bool) -> void:
	s.node.mesh = _meshes[_rng.randi() % _meshes.size()]
	s.side = -1.0 if _rng.randf() < 0.5 else 1.0
	s.angle = _rng.randf_range(-0.6, 2.4) if anywhere else _rng.randf_range(-1.0, -0.4)
	s.speed = _rng.randf_range(0.8, 1.3)
	s.life = 0.0
	s.node.position = Vector3(0, 0, _rng.randf_range(-1.4, 0.6))


func _process(delta: float) -> void:
	for s in _streaks:
		# ветер: на его стороне потоки быстрее и ярче
		var gust := 1.0 + maxf(0.0, wind_screen * s.side) * 1.2
		s.angle += delta * (1.6 + 2.2 * speed_mult) * s.speed * gust
		s.life += delta
		if s.angle > 2.9:
			_respawn(s, false)
		# камера смотрит вдоль +Z, поэтому экранное «право» = -X
		s.node.rotation = Vector3(0, 0, s.angle * -s.side)
		s.node.scale = Vector3(-s.side, 1, 1)
		var fade := clampf(s.life * 3.0, 0.0, 1.0) * clampf((2.9 - s.angle) * 2.0, 0.0, 1.0)
		s.mat.albedo_color = Color(1, 1, 1, fade * (0.85 if gust > 1.0 else 0.7))
