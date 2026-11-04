extends RefCounted
## Фабрика моделей препятствий и бонусов (временная графика из примитивов).
## Каждая модель стоит в локальной системе поверхности мяча:
## X — вбок по мячу, Y — от центра мяча (нормаль), Z — к камере.


static func mat(c: Color, rough := 0.5, alpha := false) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = rough
	if alpha:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	return m


static func sphere(parent: Node3D, r: float, m: Material, pos: Vector3, scl := Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var s := SphereMesh.new()
	s.radius = r
	s.height = r * 2.0
	s.radial_segments = 14
	s.rings = 7
	mi.mesh = s
	mi.material_override = m
	mi.position = pos
	mi.scale = scl
	parent.add_child(mi)
	return mi


static func shadow(parent: Node3D, r: float) -> void:
	var m := mat(Color(0, 0, 0, 0.3), 1.0, true)
	sphere(parent, r, m, Vector3(0, 0.005, 0), Vector3(1, 0.05, 1))


## Песчинка / камешек — перепрыгнуть или оббежать.
static func make_rock() -> Node3D:
	var n := Node3D.new()
	var grey := mat(Color(0.62, 0.58, 0.52), 0.9)
	sphere(n, 0.12, grey, Vector3(0, 0.08, 0), Vector3(1.0, 0.85, 0.9))
	sphere(n, 0.06, mat(Color(0.5, 0.47, 0.42), 0.9), Vector3(0.09, 0.04, 0.05))
	return n


## Выпуклый участок шва мяча. Повторяет кривизну мяча радиуса radius.
static func make_seam(width: float, radius: float) -> Node3D:
	var n := Node3D.new()
	var white := mat(Color(0.97, 0.97, 0.92), 0.6)
	var segs := maxi(3, int(width / 0.2))
	var seg_len := width / float(segs)
	for i in segs:
		var x := -width * 0.5 + seg_len * (float(i) + 0.5)
		var a := x / radius
		var mi := MeshInstance3D.new()
		var b := BoxMesh.new()
		b.size = Vector3(seg_len * 1.05, 0.13, 0.11)
		mi.mesh = b
		mi.material_override = white
		mi.position = Vector3(radius * sin(a), radius * cos(a) - radius + 0.06, 0)
		mi.rotation = Vector3(0, 0, -a)
		n.add_child(mi)
	return n


## Божья коровка — бежит навстречу.
static func make_bug() -> Node3D:
	var n := Node3D.new()
	var body := Node3D.new()
	body.name = "Body"
	n.add_child(body)
	var red := mat(Color(0.9, 0.12, 0.1), 0.25)
	var black := mat(Color(0.05, 0.05, 0.05), 0.4)
	var white := mat(Color(1, 1, 1), 0.2)
	sphere(body, 0.13, red, Vector3(0, 0.06, 0), Vector3(1.0, 0.75, 1.1))
	sphere(body, 0.07, black, Vector3(0, 0.06, 0.12))
	for p in [Vector3(-0.06, 0.14, -0.03), Vector3(0.06, 0.14, -0.03), Vector3(0.0, 0.15, 0.03), Vector3(-0.08, 0.1, 0.06), Vector3(0.08, 0.1, 0.06)]:
		sphere(body, 0.025, black, p)
	for sx in [-1.0, 1.0]:
		sphere(body, 0.028, white, Vector3(sx * 0.035, 0.1, 0.17))
		sphere(body, 0.013, black, Vector3(sx * 0.035, 0.105, 0.195))
	return n


## Муха висит над мячом — под ней надо пригнуться.
static func make_fly() -> Node3D:
	var n := Node3D.new()
	shadow(n, 0.1)
	var body := Node3D.new()
	body.name = "Body"
	body.position = Vector3(0, 0.48, 0)
	n.add_child(body)
	var dark := mat(Color(0.12, 0.13, 0.16), 0.3)
	var eye := mat(Color(0.75, 0.08, 0.08), 0.15)
	var wing := mat(Color(0.85, 0.92, 1.0, 0.55), 0.1, true)
	sphere(body, 0.07, dark, Vector3.ZERO, Vector3(1.0, 0.8, 1.3))
	for sx in [-1.0, 1.0]:
		sphere(body, 0.035, eye, Vector3(sx * 0.04, 0.02, 0.08))
	for side in ["WingL", "WingR"]:
		var piv := Node3D.new()
		piv.name = side
		piv.position = Vector3(-0.03 if side == "WingL" else 0.03, 0.05, -0.01)
		body.add_child(piv)
		var sx := -1.0 if side == "WingL" else 1.0
		sphere(piv, 0.08, wing, Vector3(sx * 0.07, 0, -0.03), Vector3(1.0, 0.1, 0.55))
	return n


## Жвачка — прилипаешь, управление вязкое.
static func make_gum() -> Node3D:
	var n := Node3D.new()
	var pink := mat(Color(1.0, 0.45, 0.7), 0.35)
	sphere(n, 0.17, pink, Vector3(0, 0.0, 0), Vector3(1.0, 0.28, 0.9))
	sphere(n, 0.06, mat(Color(1.0, 0.65, 0.85, 0.8), 0.1, true), Vector3(0.05, 0.06, 0.02))
	return n


## Капля воды — скользко, сносит сильнее.
static func make_water() -> Node3D:
	var n := Node3D.new()
	var m := mat(Color(0.45, 0.75, 1.0, 0.6), 0.05, true)
	m.metallic_specular = 1.0
	sphere(n, 0.19, m, Vector3(0, 0.01, 0), Vector3(1.0, 0.3, 1.0))
	sphere(n, 0.03, mat(Color(1, 1, 1, 0.9), 0.0, true), Vector3(-0.05, 0.05, -0.04))
	return n


## Крошка — собираем.
static func make_crumb() -> Node3D:
	var n := Node3D.new()
	var body := Node3D.new()
	body.name = "Body"
	body.position = Vector3(0, 0.08, 0)
	n.add_child(body)
	var mi := MeshInstance3D.new()
	var b := BoxMesh.new()
	b.size = Vector3(0.08, 0.06, 0.07)
	mi.mesh = b
	mi.material_override = mat(Color(0.95, 0.78, 0.45), 0.8)
	mi.rotation = Vector3(0.3, 0.5, 0.2)
	body.add_child(mi)
	return n
