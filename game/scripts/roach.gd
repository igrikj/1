extends Node3D
## Милый мультяшный таракан, собранный из примитивов (временная графика).
## Смотрит вдоль -Z, «верх» — +Y. Длина тела ≈ 0.5 единицы.

var run_speed := 1.0        # 0..2, влияет на частоту шагов
var crouching := false
var airborne := false
var panic := 0.0            # 0..1, дрожь у края мяча

var _t := 0.0
var _body: Node3D
var _head: Node3D
var _legs: Array[Node3D] = []
var _leg_group: Array[int] = []
var _leg_splay: Array[float] = []
var _antennae: Array[Node3D] = []
var _crouch_k := 0.0


func _ready() -> void:
	_build()


func _mat(c: Color, rough := 0.55) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = rough
	return m


func _sphere(parent: Node3D, r: float, m: Material, pos: Vector3, scl := Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var s := SphereMesh.new()
	s.radius = r
	s.height = r * 2.0
	s.radial_segments = 16
	s.rings = 8
	mi.mesh = s
	mi.material_override = m
	mi.position = pos
	mi.scale = scl
	parent.add_child(mi)
	return mi


func _stick(parent: Node3D, length: float, radius: float, m: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var c := CylinderMesh.new()
	c.top_radius = radius
	c.bottom_radius = radius
	c.height = length
	c.radial_segments = 6
	c.rings = 1
	mi.mesh = c
	mi.material_override = m
	parent.add_child(mi)
	return mi


func _build() -> void:
	var shell := _mat(Color(0.55, 0.31, 0.15), 0.35)
	var wing := _mat(Color(0.68, 0.42, 0.20), 0.3)
	var dark := _mat(Color(0.30, 0.17, 0.08))
	var head_m := _mat(Color(0.47, 0.27, 0.13))
	var white := _mat(Color(1, 1, 1), 0.2)
	var black := _mat(Color(0.05, 0.05, 0.07), 0.1)
	var pink := _mat(Color(1.0, 0.55, 0.65))

	_body = Node3D.new()
	add_child(_body)

	# Тело и надкрылья
	_sphere(_body, 0.13, shell, Vector3(0, 0.11, 0.03), Vector3(1.0, 0.55, 1.45))
	_sphere(_body, 0.12, wing, Vector3(-0.052, 0.135, 0.06), Vector3(0.55, 0.42, 1.3))
	_sphere(_body, 0.12, wing, Vector3(0.052, 0.135, 0.06), Vector3(0.55, 0.42, 1.3))

	# Голова с большими глазами сверху — их видно даже со спины
	_head = Node3D.new()
	_head.position = Vector3(0, 0.12, -0.19)
	_body.add_child(_head)
	_sphere(_head, 0.085, head_m, Vector3.ZERO)
	for sx in [-1.0, 1.0]:
		_sphere(_head, 0.05, white, Vector3(sx * 0.042, 0.065, -0.02))
		_sphere(_head, 0.026, black, Vector3(sx * 0.044, 0.085, -0.05))
		_sphere(_head, 0.009, white, Vector3(sx * 0.036, 0.1, -0.06))
		_sphere(_head, 0.02, pink, Vector3(sx * 0.062, -0.01, -0.055), Vector3(1, 0.6, 1))

	# Усики
	for sx in [-1.0, 1.0]:
		var piv := Node3D.new()
		piv.position = Vector3(sx * 0.028, 0.06, -0.05)
		piv.rotation = Vector3(-0.9, 0, -sx * 0.45)
		_head.add_child(piv)
		var st := _stick(piv, 0.22, 0.007, dark)
		st.position = Vector3(0, 0.11, 0)
		_sphere(piv, 0.018, dark, Vector3(0, 0.22, 0))
		_antennae.append(piv)

	# Шесть лапок, походка «треножником»
	var zs := [-0.08, 0.03, 0.13]
	for side in [-1.0, 1.0]:
		for i in 3:
			var piv := Node3D.new()
			piv.position = Vector3(side * 0.08, 0.07, zs[i])
			var splay: float = side * 1.0
			piv.rotation = Vector3(0, 0, splay)
			_body.add_child(piv)
			var leg := _stick(piv, 0.15, 0.012, dark)
			leg.position = Vector3(0, -0.075, 0)
			_legs.append(piv)
			_leg_splay.append(splay)
			var grp := i % 2
			if side > 0.0:
				grp = 1 - grp
			_leg_group.append(grp)


func _process(delta: float) -> void:
	_t += delta * (8.0 + run_speed * 10.0)
	_crouch_k = move_toward(_crouch_k, 1.0 if crouching else 0.0, delta * 10.0)

	for i in _legs.size():
		var piv := _legs[i]
		var swing := 0.0
		var lift := 0.0
		if not airborne:
			var ph := _t + PI * float(_leg_group[i])
			swing = sin(ph) * 0.55
			lift = maxf(0.0, cos(ph)) * 0.35
		var splay := _leg_splay[i]
		var tuck := 0.5 if airborne else 0.0
		piv.rotation = Vector3(0, swing, splay + signf(splay) * (lift + tuck))

	var bob := absf(sin(_t)) * 0.012 if not airborne else 0.0
	var shiver := sin(_t * 3.7) * 0.03 * panic
	_body.position = Vector3(shiver, bob, 0)
	_body.scale = Vector3(1.0 + 0.15 * _crouch_k, 1.0 - 0.45 * _crouch_k, 1.0)

	for i in _antennae.size():
		var a := _antennae[i]
		var base := -0.9 - 0.5 * _crouch_k
		a.rotation.x = base + sin(_t * 0.35 + float(i) * 1.7) * 0.18 + panic * sin(_t * 2.0) * 0.3

	_head.rotation.y = sin(_t * 0.15) * 0.12
