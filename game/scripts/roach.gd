extends Node3D
## Мультяшный таракан-бегун: бежит на двух ногах, большая голова,
## огромные глаза, хмурые брови, азартная улыбка, длинные усы.
## Смотрит вдоль -Z, «верх» — +Y, ноги стоят на y = 0. Рост ≈ 1.7.

var run_speed := 1.0        # влияет на частоту шагов
var crouching := false
var airborne := false
var panic := 0.0            # 0..1, дрожь у края мяча

var _t := 0.0
var _crouch_k := 0.0
var _rig: Node3D            # всё тело, приседает целиком
var _torso: Node3D
var _head: Node3D
var _thighs: Array[Node3D] = []
var _shins: Array[Node3D] = []
var _uppers: Array[Node3D] = []
var _fores: Array[Node3D] = []
var _antennae: Array[Node3D] = []
var _antennae_tips: Array[Node3D] = []
var _wings: Array[Node3D] = []

const ORANGE := Color(0.98, 0.58, 0.16)
const ORANGE_LIGHT := Color(1.0, 0.72, 0.32)
const ORANGE_DARK := Color(0.85, 0.42, 0.10)
const BROWN := Color(0.45, 0.20, 0.07)
const WING := Color(0.72, 0.30, 0.12)


func _ready() -> void:
	_build()


func _mat(c: Color, rough := 0.5) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = rough
	m.rim_enabled = true
	m.rim = 0.25
	m.rim_tint = 0.6
	return m


func _sphere(parent: Node3D, r: float, m: Material, pos: Vector3, scl := Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var s := SphereMesh.new()
	s.radius = r
	s.height = r * 2.0
	s.radial_segments = 20
	s.rings = 10
	mi.mesh = s
	mi.material_override = m
	mi.position = pos
	mi.scale = scl
	parent.add_child(mi)
	return mi


## Палочка-сегмент: от точки поворота вниз (вдоль -Y) на length.
func _limb(parent: Node3D, pos: Vector3, length: float, radius: float, m: Material) -> Node3D:
	var piv := Node3D.new()
	piv.position = pos
	parent.add_child(piv)
	var mi := MeshInstance3D.new()
	var c := CapsuleMesh.new()
	c.radius = radius
	c.height = length + radius * 2.0
	c.radial_segments = 8
	c.rings = 2
	mi.mesh = c
	mi.material_override = m
	mi.position = Vector3(0, -length * 0.5, 0)
	piv.add_child(mi)
	return piv


func _build() -> void:
	var orange := _mat(ORANGE, 0.55)
	var light := _mat(ORANGE_LIGHT, 0.6)
	var dark := _mat(ORANGE_DARK, 0.55)
	var brown := _mat(BROWN, 0.6)
	var wing := _mat(WING, 0.3)
	var white := _mat(Color(1, 1, 0.97), 0.25)
	var iris := _mat(Color(0.55, 0.30, 0.10), 0.2)
	var black := _mat(Color(0.03, 0.02, 0.02), 0.1)
	var mouth := _mat(Color(0.35, 0.08, 0.05), 0.6)

	_rig = Node3D.new()
	add_child(_rig)

	# --- ноги (бедро + голень + ступня) ---
	for sx in [-1.0, 1.0]:
		var thigh := _limb(_rig, Vector3(sx * 0.13, 0.62, 0.05), 0.3, 0.04, orange)
		var shin := _limb(thigh, Vector3(0, -0.3, 0), 0.3, 0.035, orange)
		_sphere(shin, 0.05, orange, Vector3.ZERO)                     # колено
		_sphere(shin, 0.075, dark, Vector3(0, -0.31, -0.05), Vector3(0.8, 0.5, 1.5))  # ступня
		_thighs.append(thigh)
		_shins.append(shin)

	# --- туловище ---
	_torso = Node3D.new()
	_torso.position = Vector3(0, 0.62, 0.05)
	_rig.add_child(_torso)
	# брюшко из сегментов (полоски)
	var segs := [[0.0, 0.2, light], [0.13, 0.23, orange], [0.27, 0.23, light], [0.41, 0.21, orange]]
	for s in segs:
		_sphere(_torso, s[1], s[2], Vector3(0, s[0], 0.02 + s[0] * 0.1), Vector3(1.0, 0.75, 0.9))
	# грудь
	_sphere(_torso, 0.2, orange, Vector3(0, 0.55, 0.0), Vector3(1.05, 0.9, 0.95))
	# крылья на спине
	for sx in [-1.0, 1.0]:
		var wp := Node3D.new()
		wp.position = Vector3(sx * 0.1, 0.55, 0.15)
		wp.rotation = Vector3(0.25, sx * 0.35, sx * 0.25)
		_torso.add_child(wp)
		_sphere(wp, 0.3, wing, Vector3(0, -0.22, 0.03), Vector3(0.42, 1.0, 0.12))
		_wings.append(wp)

	# --- руки с кулачками ---
	for sx in [-1.0, 1.0]:
		var up := _limb(_torso, Vector3(sx * 0.2, 0.58, 0.0), 0.24, 0.033, orange)
		var fore := _limb(up, Vector3(0, -0.24, 0), 0.22, 0.03, orange)
		_sphere(fore, 0.04, orange, Vector3.ZERO)                     # локоть
		_sphere(fore, 0.065, dark, Vector3(0, -0.25, 0))              # кулачок
		_uppers.append(up)
		_fores.append(fore)

	# --- голова ---
	_head = Node3D.new()
	_head.position = Vector3(0, 0.88, -0.05)
	_torso.add_child(_head)
	_sphere(_head, 0.42, orange, Vector3.ZERO, Vector3(1.15, 0.8, 0.95))
	# пятнышки на макушке
	for p in [Vector3(0.05, 0.3, 0.05), Vector3(-0.12, 0.29, -0.02), Vector3(0.16, 0.27, 0.1), Vector3(-0.02, 0.27, -0.15)]:
		_sphere(_head, 0.06, dark, p, Vector3(1.2, 0.35, 1.0))

	# глаза
	for sx in [-1.0, 1.0]:
		var e := Node3D.new()
		e.position = Vector3(sx * 0.17, 0.04, -0.33)
		_head.add_child(e)
		_sphere(e, 0.14, white, Vector3.ZERO, Vector3(0.9, 1.1, 0.8))
		_sphere(e, 0.075, iris, Vector3(-sx * 0.012, -0.01, -0.095), Vector3(1, 1, 0.45))
		_sphere(e, 0.043, black, Vector3(-sx * 0.012, -0.01, -0.118), Vector3(1, 1, 0.4))
		_sphere(e, 0.018, white, Vector3(-sx * 0.012 + 0.02, 0.02, -0.13))
		# хмурая бровь: внутренний конец ниже
		var brow := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(0.2, 0.045, 0.05)
		brow.mesh = bm
		brow.material_override = brown
		brow.position = Vector3(sx * 0.17, 0.2, -0.38)
		brow.rotation = Vector3(0, 0, sx * 0.38)
		_head.add_child(brow)

	# азартная улыбка: тёмный рот и белые зубы
	_sphere(_head, 0.13, mouth, Vector3(0.03, -0.16, -0.31), Vector3(1.25, 0.5, 0.45))
	_sphere(_head, 0.12, white, Vector3(0.03, -0.155, -0.33), Vector3(1.2, 0.36, 0.42))
	var tooth_line := MeshInstance3D.new()
	var tl := BoxMesh.new()
	tl.size = Vector3(0.24, 0.006, 0.02)
	tooth_line.mesh = tl
	tooth_line.material_override = mouth
	tooth_line.position = Vector3(0.03, -0.155, -0.378)
	_head.add_child(tooth_line)

	# длинные усы, загнутые назад
	for sx in [-1.0, 1.0]:
		var a1 := _limb(_head, Vector3(sx * 0.1, 0.26, -0.18), 0.45, 0.014, dark)
		a1.rotation = Vector3(PI - 0.45, 0, sx * 0.3)
		var a2 := _limb(a1, Vector3(0, -0.45, 0), 0.55, 0.011, dark)
		a2.rotation = Vector3(-0.55, 0, 0)
		_antennae.append(a1)
		_antennae_tips.append(a2)


func _process(delta: float) -> void:
	_t += delta * (7.0 + run_speed * 4.0)
	_crouch_k = move_toward(_crouch_k, 1.0 if crouching else 0.0, delta * 10.0)

	var s := sin(_t)
	for i in 2:
		var ph := s if i == 0 else -s
		var thigh := _thighs[i]
		var shin := _shins[i]
		if airborne:
			thigh.rotation.x = -0.9 if i == 0 else -0.3
			shin.rotation.x = 1.4 if i == 0 else 0.8
		else:
			# бег: бедро вперёд-назад, колено сгибается на возврате
			var c := cos(_t) if i == 0 else -cos(_t)
			thigh.rotation.x = -ph * 0.75 - _crouch_k * 1.1
			shin.rotation.x = maxf(0.0, c) * 1.3 + 0.15 + _crouch_k * 1.9
		# руки работают в противофазе с ногами
		var up := _uppers[i]
		var fore := _fores[i]
		var side := -1.0 if i == 0 else 1.0
		if airborne:
			up.rotation = Vector3(-2.2, 0, side * 0.5)
			fore.rotation.x = -0.6
		else:
			up.rotation = Vector3(ph * 0.9, 0, side * 0.35)
			fore.rotation.x = -1.3 + ph * 0.3

	var bob := absf(cos(_t)) * 0.05 if not airborne else 0.0
	var shiver := sin(_t * 7.0) * 0.04 * panic
	_rig.position = Vector3(shiver, bob - _crouch_k * 0.2, 0)
	_torso.rotation = Vector3(-0.12 - _crouch_k * 0.5, sin(_t) * 0.08, panic * sin(_t * 3.0) * 0.12)
	_head.rotation = Vector3(0.12 + _crouch_k * 0.4, -sin(_t) * 0.06, 0)

	for i in _antennae.size():
		var a := _antennae[i]
		a.rotation.x = PI - 0.45 + sin(_t * 0.5 + float(i)) * 0.08 - run_speed * 0.05
		_antennae_tips[i].rotation.x = -0.55 + sin(_t * 0.5 + float(i) + 0.8) * 0.15 + panic * sin(_t * 4.0) * 0.3
	for i in _wings.size():
		_wings[i].rotation.y = (-0.35 if i == 0 else 0.35) + (sin(_t * 6.0) * 0.25 if airborne else 0.0)
