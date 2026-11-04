extends Node3D
## Синие потоки воздуха вокруг мяча. Узел живёт в системе камеры,
## поэтому потоки всегда текут «сверху вниз» по экрану.

class Streak:
	var node: MeshInstance3D
	var pos: Vector3
	var speed: float
	var length: float
	var over: bool

var radius := 3.0
var speed_mult := 1.0   # общая скорость полёта
var wind := 0.0         # боковой ветер в локальных единицах/с

var _streaks: Array[Streak] = []
var _rng := RandomNumberGenerator.new()


func _ready() -> void:
	_rng.randomize()
	var mesh := BoxMesh.new()
	mesh.size = Vector3(0.035, 0.035, 1.0)
	var side_mat := _make_mat(Color(0.25, 0.6, 1.0, 0.75))
	var over_mat := _make_mat(Color(0.35, 0.7, 1.0, 0.35))
	for i in 44:
		var s := Streak.new()
		s.over = i < 12
		s.node = MeshInstance3D.new()
		s.node.mesh = mesh
		s.node.material_override = over_mat if s.over else side_mat
		s.node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(s.node)
		_respawn(s, true)
		_streaks.append(s)


func _make_mat(c: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.albedo_color = c
	return m


func _respawn(s: Streak, anywhere: bool) -> void:
	var z := _rng.randf_range(-14.0, 6.0) if anywhere else _rng.randf_range(-16.0, -12.0)
	if s.over:
		s.pos = Vector3(_rng.randf_range(-3.5, 3.5), _rng.randf_range(radius + 0.8, radius + 3.0), z)
	else:
		var side := -1.0 if _rng.randf() < 0.5 else 1.0
		s.pos = Vector3(side * _rng.randf_range(radius + 0.15, radius + 1.8), _rng.randf_range(-1.0, radius + 0.5), z)
	s.speed = _rng.randf_range(0.8, 1.3)
	s.length = _rng.randf_range(0.8, 2.6)


func _process(delta: float) -> void:
	for s in _streaks:
		var lateral := wind * (2.0 if s.over else 0.7)
		var v := Vector3(lateral, 0.0, 14.0 * speed_mult * s.speed)
		s.pos += v * delta
		if s.pos.z > 8.0 or absf(s.pos.x) > 10.0:
			_respawn(s, false)
		s.node.transform = Transform3D(Basis.looking_at(v.normalized(), Vector3.UP), s.pos)
		s.node.scale = Vector3(1.0, 1.0, s.length * (0.6 + 0.4 * speed_mult))
