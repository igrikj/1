extends Node3D
## Таракан на мяче — основная логика (этап 1, бесконечный режим).
##
## Геометрия: мяч радиуса R в начале координат вращается вокруг оси X.
## Любая точка поверхности задаётся углами (th, phi):
##   th  — угол вдоль вращения (0 = под тараканом, «вперёд» = -dir),
##   phi — боковой угол (0 = верх полосы, ±BAND = край, дальше — падение).
## Таракан всегда стоит на th = 0, а препятствия «едут» к нему вместе с мячом.

const Roach := preload("res://scripts/roach.gd")
const Props := preload("res://scripts/props.gd")
const Air := preload("res://scripts/air.gd")
const Hud := preload("res://scripts/hud.gd")
const BALL_SHADER := preload("res://shaders/tennis_ball.gdshader")

const R := 3.0
const BAND := 0.78            # край полосы (рад) — дальше таракан падает
const WARN := 0.5             # с этого угла начинается красная подсветка
const SPAWN_TH := 2.6         # где появляются препятствия (под мячом спереди)
const DESPAWN_TH := 0.6
const OMEGA_START := 1.1      # рад/с
const OMEGA_MAX := 2.4
const OMEGA_ACC := 0.012      # прирост за секунду
const GRAVITY := 16.0
const JUMP_V := 6.0
const CROUCH_TIME := 0.65
const ROACH_HALF_W := 0.065   # полуширина таракана (рад)
const ROACH_HALF_D := 0.08    # полудлина таракана (рад)
const ROACH_TALL := 1.45
const ROACH_LOW := 0.75
const PROP_SCALE := 2.2       # масштаб моделей препятствий
const SAVE_PATH := "user://save.cfg"

enum State { MENU, PLAY, DYING, OVER }
enum Kind { ROCK, SEAM, BUG, FLY, GUM, WATER, CRUMB }

const KIND_NAMES := {
	Kind.ROCK: "в песчинку",
	Kind.SEAM: "в шов мяча",
	Kind.BUG: "в божью коровку",
	Kind.FLY: "в муху",
}


class Obstacle:
	var kind: int
	var th: float
	var phi: float
	var half_w: float
	var half_d: float
	var bottom: float
	var top: float
	var extra: float = 0.0     # собственная скорость навстречу (рад/с)
	var used: bool = false
	var node: Node3D


var state: int = State.MENU
var dir := 1.0
var omega := 0.5
var spin := 0.0
var phi := 0.0
var phi_vel := 0.0
var h := 0.0
var vy := 0.0
var crouch_t := 0.0
var sticky_t := 0.0
var slippery_t := 0.0
var play_time := 0.0
var distance := 0.0
var crumbs_run := 0
var best := 0
var crumbs_total := 0
var next_spawn := 0.0
var spawn_pause := 0.0
var next_hit := 30.0
var wind := 0.0
var wind_target := 0.0
var wind_t := 4.0
var shake := 0.0
var cam_yaw := 0.0
var roach_yaw := 0.0
var roach_roll := 0.0
var roach_tumble := 0.0
var roach_th := 0.0
var dying_t := 0.0
var fall_v := 0.0
var fall_sign := 1.0
var death_text := ""
var hint_stage := 0
var fly_hint_done := false
var god_mode := false

var obstacles: Array[Obstacle] = []
var rng := RandomNumberGenerator.new()

var ball: MeshInstance3D
var roach: Roach
var cam_pivot: Node3D
var cam: Camera3D
var cam_base_pos := Vector3.ZERO
var air: Air
var hud: Hud

var steer_index := -1
var right_index := -1
var right_start := Vector2.ZERO
var right_swiped := false

# --- автотест (CI): godot -- --autotest --shots=/path ---
var autotest := false
var shots_dir := ""
var auto_t := 0.0
var auto_shots := {1.5: "01_menu", 4.0: "02_play", 6.15: "03_jump", 9.0: "04_play", 12.4: "05_racket", 16.0: "06_after_flip"}
var auto_restarts := 0
var auto_hits := 0
var auto_rackets := 0
var auto_falls := 0
var auto_over_t := -1.0


func _ready() -> void:
	rng.randomize()
	_parse_args()
	_load_save()
	_build_world()
	hud = Hud.new()
	add_child(hud)
	hud.restart_pressed.connect(_on_restart)
	hud.show_menu(best, crumbs_total)
	if autotest:
		god_mode = true
		print("AUTOTEST: start")


# ======================================================================
# Мир
# ======================================================================

func _build_world() -> void:
	var env := WorldEnvironment.new()
	var e := Environment.new()
	var sky := Sky.new()
	var sm := ProceduralSkyMaterial.new()
	sm.sky_top_color = Color(0.70, 0.84, 0.97)
	sm.sky_horizon_color = Color(0.86, 0.93, 1.0)
	sm.ground_horizon_color = Color(0.86, 0.93, 1.0)
	sm.ground_bottom_color = Color(0.76, 0.87, 0.98)
	sm.sun_angle_max = 0.0
	sky.sky_material = sm
	e.background_mode = Environment.BG_SKY
	e.sky = sky
	e.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	e.ambient_light_energy = 0.75
	e.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	env.environment = e
	add_child(env)


	ball = MeshInstance3D.new()
	var sphere := SphereMesh.new()
	sphere.radius = R
	sphere.height = R * 2.0
	sphere.radial_segments = 72
	sphere.rings = 36
	ball.mesh = sphere
	var mat := ShaderMaterial.new()
	mat.shader = BALL_SHADER
	ball.material_override = mat
	add_child(ball)

	cam_pivot = Node3D.new()
	add_child(cam_pivot)
	# Свет и камера крутятся вместе: после удара ракеткой камера облетает мяч.
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-38, 155, 0)
	sun.light_energy = 1.0
	sun.shadow_enabled = true
	cam_pivot.add_child(sun)
	cam = Camera3D.new()
	cam.keep_aspect = Camera3D.KEEP_WIDTH
	cam.fov = 50.0
	cam_pivot.add_child(cam)
	# Вид спереди и чуть сверху: таракан бежит на камеру,
	# препятствия поднимаются к нему по передней стороне мяча.
	cam.look_at_from_position(Vector3(0, 2.6, -7.2), Vector3(0, 0.9, 0), Vector3.UP)
	cam_base_pos = cam.position
	cam.current = true

	air = Air.new()
	air.radius = R
	cam_pivot.add_child(air)

	roach = Roach.new()
	add_child(roach)


# ======================================================================
# Геометрия поверхности
# ======================================================================

func surface_basis(th: float, ph: float) -> Basis:
	var rot := Basis(Vector3.RIGHT, th)
	var n := rot * Vector3(sin(ph), cos(ph), 0.0)
	var lat := rot * Vector3(cos(ph), -sin(ph), 0.0)
	return Basis(lat, n, lat.cross(n))


func surface_point(th: float, ph: float, height: float) -> Vector3:
	return Basis(Vector3.RIGHT, th) * (Vector3(sin(ph), cos(ph), 0.0) * (R + height))


# ======================================================================
# Игровой цикл
# ======================================================================

func _process(delta: float) -> void:
	match state:
		State.MENU:
			_idle_update(delta, 0.45)
		State.PLAY:
			_play_update(delta)
		State.DYING:
			_dying_update(delta)
		State.OVER:
			_idle_update(delta, 0.35)
	_update_visuals(delta)
	if autotest:
		_autotest_update(delta)


func _idle_update(delta: float, target_omega: float) -> void:
	omega = move_toward(omega, target_omega, delta)
	var dth := omega * delta * dir
	spin += dth
	_update_obstacles(dth, delta, false)


func start_game() -> void:
	_clear_obstacles()
	state = State.PLAY
	dir = 1.0
	omega = OMEGA_START
	phi = 0.0
	phi_vel = 0.0
	h = 0.0
	vy = 0.0
	crouch_t = 0.0
	sticky_t = 0.0
	slippery_t = 0.0
	play_time = 0.0
	distance = 0.0
	crumbs_run = 0
	next_spawn = 0.4
	spawn_pause = 1.2
	next_hit = rng.randf_range(24.0, 34.0)
	if autotest:
		next_hit = 10.0
	wind = 0.0
	wind_target = 0.0
	wind_t = 6.0
	roach_th = 0.0
	roach_roll = 0.0
	roach_tumble = 0.0
	roach.visible = true
	hint_stage = 0
	hud.show_play()
	hud.update_play(0, best, 0)


func _play_update(delta: float) -> void:
	play_time += delta
	var diff := clampf(play_time / 100.0, 0.0, 1.0)
	omega = minf(OMEGA_START + play_time * OMEGA_ACC, OMEGA_MAX)
	var dth := omega * delta * dir
	spin += dth
	distance += omega * delta * R

	# --- клавиатура (для отладки на ПК) ---
	var kb := 0.0
	if Input.is_key_pressed(KEY_LEFT) or Input.is_key_pressed(KEY_A):
		kb -= 1.0
	if Input.is_key_pressed(KEY_RIGHT) or Input.is_key_pressed(KEY_D):
		kb += 1.0
	if kb != 0.0:
		_steer_angle(kb * 1.5 * delta)

	# --- силы, сносящие таракана: склон мяча, покачивание, ветер ---
	_update_wind(delta, diff)
	var slope := (0.30 + 0.30 * diff) * sin(phi) / sin(BAND)
	var wobble := (0.05 * sin(play_time * 1.7) + 0.035 * sin(play_time * 3.3 + 1.0)) * (1.0 + diff)
	var drift := slope + wobble + wind
	if slippery_t > 0.0:
		drift *= 1.8
		drift += 0.12 * sin(play_time * 9.0)
	if h > 0.0:
		drift *= 0.5   # в прыжке сносит меньше
	if autotest:
		_autopilot(delta)
	phi += drift * delta

	sticky_t = maxf(0.0, sticky_t - delta)
	slippery_t = maxf(0.0, slippery_t - delta)
	crouch_t = maxf(0.0, crouch_t - delta)

	# --- прыжок ---
	if h > 0.0 or vy > 0.0:
		vy -= GRAVITY * delta
		h += vy * delta
		if h <= 0.0:
			h = 0.0
			vy = 0.0

	# --- край мяча ---
	if absf(phi) > BAND:
		_start_fall()
		return

	# --- удар ракеткой: мяч меняет направление вращения ---
	next_hit -= delta
	if next_hit <= 0.0:
		_racket_hit()

	# --- появление препятствий ---
	spawn_pause -= delta
	next_spawn -= absf(dth)
	if next_spawn <= 0.0 and spawn_pause <= 0.0:
		_spawn_pattern(diff)
		next_spawn = rng.randf_range(0.5, 0.85) * lerpf(1.0, 0.7, diff)

	_update_obstacles(dth, delta, true)
	_update_hints()
	hud.update_play(int(distance), maxi(best, int(distance)), crumbs_run)


func _update_wind(delta: float, diff: float) -> void:
	wind_t -= delta
	if wind_t <= 0.0:
		if wind_target == 0.0 and play_time > 6.0:
			var sgn := -1.0 if rng.randf() < 0.5 else 1.0
			wind_target = sgn * rng.randf_range(0.16, 0.28) * (1.0 + diff * 0.7)
			wind_t = rng.randf_range(1.5, 2.6)
		else:
			wind_target = 0.0
			wind_t = rng.randf_range(3.0, 6.0)
	wind = move_toward(wind, wind_target, delta * 0.5)


func _update_hints() -> void:
	if hint_stage == 0:
		hud.show_hint("Левый палец: веди таракана влево-вправо", 3.0)
		hint_stage = 1
	elif hint_stage == 1 and play_time > 4.0:
		hud.show_hint("Тап справа: прыжок", 2.5)
		hint_stage = 2
	elif hint_stage == 2 and play_time > 8.0:
		hud.show_hint("Не подходи к краю: мяч круглый!", 2.5)
		hint_stage = 3


# ======================================================================
# Препятствия
# ======================================================================

func _spawn_pattern(diff: float) -> void:
	var th := -dir * SPAWN_TH
	var ph := rng.randf_range(-BAND * 0.85, BAND * 0.85)
	var r := rng.randf()
	if r < 0.26:
		_spawn(Kind.ROCK, th, ph)
	elif r < 0.46:
		_spawn(Kind.SEAM, th, ph)
	elif r < 0.58 and play_time > 8.0:
		_spawn(Kind.BUG, th, ph)
	elif r < 0.70 and play_time > 14.0:
		_spawn(Kind.FLY, th, ph)
	elif r < 0.80:
		_spawn(Kind.GUM, th, ph)
	elif r < 0.88:
		_spawn(Kind.WATER, th, ph)
	else:
		_spawn_crumb_line(th, ph)
		return

	if rng.randf() < 0.4:
		var other := clampf(-ph + rng.randf_range(-0.2, 0.2), -BAND * 0.85, BAND * 0.85)
		_spawn_crumb_line(th - dir * 0.05, other)
	if diff > 0.3 and rng.randf() < diff * 0.6:
		var ph2 := clampf(ph + (0.45 if ph < 0.0 else -0.45), -BAND * 0.85, BAND * 0.85)
		_spawn(Kind.ROCK, th - dir * 0.15, ph2)


func _spawn_crumb_line(th: float, ph: float) -> void:
	for i in 5:
		_spawn(Kind.CRUMB, th - dir * 0.09 * float(i), ph)


func _spawn(kind: int, th: float, ph: float) -> void:
	var o := Obstacle.new()
	o.kind = kind
	o.th = th
	o.phi = ph
	o.bottom = 0.0
	match kind:
		Kind.ROCK:
			o.node = Props.make_rock()
			o.half_w = 0.045
			o.half_d = 0.04
			o.top = 0.2
		Kind.SEAM:
			var w := rng.randf_range(0.9, 1.6)
			o.node = Props.make_seam(w / PROP_SCALE, R / PROP_SCALE)
			o.half_w = w * 0.5 / R / PROP_SCALE
			o.half_d = 0.02
			o.top = 0.14
		Kind.BUG:
			o.node = Props.make_bug()
			o.half_w = 0.045
			o.half_d = 0.045
			o.top = 0.17
			o.extra = 0.35
		Kind.FLY:
			o.node = Props.make_fly()
			o.half_w = 0.035
			o.half_d = 0.03
			o.bottom = 0.4
			o.top = 0.56
		Kind.GUM:
			o.node = Props.make_gum()
			o.half_w = 0.055
			o.half_d = 0.05
		Kind.WATER:
			o.node = Props.make_water()
			o.half_w = 0.06
			o.half_d = 0.06
		Kind.CRUMB:
			o.node = Props.make_crumb()
			o.half_w = 0.05
			o.half_d = 0.035
	# модели препятствий крупнее, под размер таракана
	o.half_w *= PROP_SCALE
	o.half_d *= PROP_SCALE
	o.bottom *= PROP_SCALE
	o.top *= PROP_SCALE
	o.extra *= 1.5
	var holder := Node3D.new()
	o.node.scale = Vector3.ONE * PROP_SCALE
	holder.add_child(o.node)
	o.node = holder
	add_child(o.node)
	_place_obstacle(o)
	obstacles.append(o)
	if kind == Kind.FLY and not fly_hint_done and state == State.PLAY:
		fly_hint_done = true
		hud.show_hint("Муха! Свайп вниз справа: пригнуться", 3.0)


func _place_obstacle(o: Obstacle) -> void:
	var b := surface_basis(o.th, o.phi)
	if dir < 0.0:
		b = b * Basis(Vector3.UP, PI)
	o.node.transform = Transform3D(b, surface_point(o.th, o.phi, 0.0))


func _update_obstacles(dth: float, delta: float, check: bool) -> void:
	var keep: Array[Obstacle] = []
	var now := Time.get_ticks_msec() * 0.001
	for o in obstacles:
		o.th += dth + o.extra * dir * delta
		_place_obstacle(o)
		_animate_obstacle(o, now)
		if check and not o.used:
			_check_collision(o)
			if state != State.PLAY:
				check = false
		if o.th * dir > DESPAWN_TH or (o.used and o.kind == Kind.CRUMB):
			o.node.queue_free()
		else:
			keep.append(o)
	obstacles = keep


func _animate_obstacle(o: Obstacle, now: float) -> void:
	var m := o.node.get_child(0)
	match o.kind:
		Kind.FLY:
			var body := m.get_node("Body") as Node3D
			body.position.y = 0.48 + sin(now * 6.0 + o.phi * 10.0) * 0.025
			(body.get_node("WingL") as Node3D).rotation.z = sin(now * 60.0) * 0.6
			(body.get_node("WingR") as Node3D).rotation.z = -sin(now * 60.0) * 0.6
		Kind.BUG:
			var b := m.get_node("Body") as Node3D
			b.position.y = absf(sin(now * 18.0)) * 0.02
		Kind.CRUMB:
			var c := m.get_node("Body") as Node3D
			c.rotation.y = now * 3.0 + o.th * 5.0


func _check_collision(o: Obstacle) -> void:
	if absf(o.th - roach_th) > o.half_d + ROACH_HALF_D:
		return
	if absf(o.phi - phi) > o.half_w + ROACH_HALF_W:
		return
	match o.kind:
		Kind.CRUMB:
			if h < 1.0:
				o.used = true
				crumbs_run += 1
		Kind.GUM:
			if h <= 0.01:
				o.used = true
				sticky_t = 1.4
				hud.show_hint("Жвачка! Липко...", 1.2)
		Kind.WATER:
			if h <= 0.01:
				o.used = true
				slippery_t = 2.0
				hud.show_hint("Капля! Скользко!", 1.2)
		_:
			var tall := ROACH_LOW if crouch_t > 0.0 else ROACH_TALL
			if h + tall > o.bottom + 0.02 and h < o.top - 0.02:
				o.used = true
				if god_mode:
					auto_hits += 1
					print("AUTOTEST: would hit kind=%d t=%.1f" % [o.kind, play_time])
				else:
					_start_hit(o.kind)


func _clear_obstacles() -> void:
	for o in obstacles:
		o.node.queue_free()
	obstacles.clear()


# ======================================================================
# События
# ======================================================================

func _racket_hit() -> void:
	dir = -dir
	_clear_obstacles()
	spawn_pause = 1.6
	next_spawn = 0.3
	shake = 0.35
	hud.flash()
	hud.bam()
	next_hit = rng.randf_range(24.0, 36.0)
	play_time += 4.0   # после удара мяч разгоняется
	if autotest:
		auto_rackets += 1
		print("AUTOTEST: racket hit, dir=%d" % int(dir))


func _start_fall() -> void:
	state = State.DYING
	dying_t = 0.0
	fall_v = 0.6
	fall_sign = signf(phi)
	death_text = "Таракан упал с мяча!"
	if autotest:
		auto_falls += 1
		print("AUTOTEST: fall at t=%.1f" % play_time)


func _start_hit(kind: int) -> void:
	state = State.DYING
	dying_t = 0.0
	vy = 6.0
	death_text = "Бам! Врезался %s" % KIND_NAMES.get(kind, "")
	shake = 0.25


func _dying_update(delta: float) -> void:
	dying_t += delta
	omega = move_toward(omega, 0.5, delta)
	var dth := omega * delta * dir
	spin += dth
	_update_obstacles(dth, delta, false)
	if death_text.begins_with("Таракан упал"):
		fall_v += 4.0 * delta
		phi += fall_sign * fall_v * delta
		roach_roll = -fall_sign * minf(dying_t * 2.5, 2.0) * dir
		if absf(phi) > 1.9:
			roach.visible = false
	else:
		roach_th += dth
		vy -= GRAVITY * delta
		h = maxf(0.0, h + vy * delta)
		roach_tumble += delta * 12.0
	if dying_t > 1.3:
		_game_over()


func _game_over() -> void:
	state = State.OVER
	var d := int(distance)
	var record := d > best
	if record:
		best = d
	crumbs_total += crumbs_run
	_save()
	hud.show_over(death_text, d, best, record, crumbs_run)
	if autotest:
		print("AUTOTEST: game over '%s' dist=%d" % [death_text, d])


func _on_restart() -> void:
	if state == State.OVER:
		start_game()


# ======================================================================
# Визуал
# ======================================================================

func _update_visuals(delta: float) -> void:
	ball.basis = Basis(Vector3.RIGHT, spin)

	var target_yaw := 0.0 if dir > 0.0 else PI
	cam_yaw = lerp_angle(cam_yaw, target_yaw, 1.0 - exp(-4.0 * delta))
	cam_pivot.rotation.y = cam_yaw

	shake = maxf(0.0, shake - delta)
	var s := shake * shake * 2.0
	cam.position = cam_base_pos + Vector3(rng.randf_range(-s, s), rng.randf_range(-s, s), 0.0)

	# Таракан
	var face := 0.0 if dir > 0.0 else PI
	roach_yaw = lerp_angle(roach_yaw, face, 1.0 - exp(-8.0 * delta))
	if state == State.PLAY:
		var new_vel := phi_vel
		roach_roll = lerpf(roach_roll, clampf(new_vel * 0.12 * dir, -0.3, 0.3), 1.0 - exp(-10.0 * delta))
		phi_vel = lerpf(phi_vel, 0.0, 1.0 - exp(-8.0 * delta))
	elif state != State.DYING:
		roach_roll = lerpf(roach_roll, 0.0, 1.0 - exp(-6.0 * delta))
	var b := surface_basis(roach_th, phi) * Basis(Vector3.UP, roach_yaw) * Basis(Vector3.BACK, roach_roll) * Basis(Vector3.RIGHT, roach_tumble)
	roach.transform = Transform3D(b, surface_point(roach_th, phi, h))
	roach.run_speed = omega
	roach.crouching = crouch_t > 0.0 or sticky_t > 0.0
	roach.airborne = h > 0.0 or state == State.DYING
	var edge := clampf((absf(phi) - WARN) / (BAND - WARN), 0.0, 1.0) if state == State.PLAY else 0.0
	roach.panic = edge

	# Интерфейс: край и ветер
	if state == State.PLAY:
		hud.set_edge(_screen_side(phi), edge)
		hud.set_wind(_screen_side(wind), absf(wind) / 0.3)

	# Потоки воздуха и размытие мяча от скорости
	air.speed_mult = 0.4 + omega * 0.6
	air.wind_screen = _screen_side(wind) * clampf(absf(wind) / 0.3, 0.0, 1.0)
	(ball.material_override as ShaderMaterial).set_shader_parameter("blur", clampf(omega * 0.07, 0.0, 0.2))


## Камера смотрит на мяч спереди, поэтому «право на экране» = -X мира (при dir = 1).
func _screen_side(world_value: float) -> float:
	return -signf(world_value) * dir


# ======================================================================
# Управление
# ======================================================================

func _steer_angle(a: float) -> void:
	if state != State.PLAY:
		return
	var k := 0.4 if sticky_t > 0.0 else 1.0
	phi -= a * dir * k
	phi_vel -= a * dir * k * 30.0


func do_jump() -> void:
	if state != State.PLAY or h > 0.0:
		return
	vy = JUMP_V * (0.6 if sticky_t > 0.0 else 1.0)
	h = 0.001
	crouch_t = 0.0


func do_crouch() -> void:
	if state != State.PLAY:
		return
	if h > 0.0:
		vy = minf(vy, -9.0)
	crouch_t = CROUCH_TIME


func _input(event: InputEvent) -> void:
	var vw := get_viewport().get_visible_rect().size.x
	if event is InputEventScreenTouch:
		var t := event as InputEventScreenTouch
		if t.pressed:
			if state == State.MENU:
				start_game()
				return
			if state != State.PLAY:
				return
			if t.position.x < vw * 0.5:
				steer_index = t.index
			else:
				right_index = t.index
				right_start = t.position
				right_swiped = false
		else:
			if t.index == steer_index:
				steer_index = -1
			if t.index == right_index:
				if not right_swiped:
					do_jump()
				right_index = -1
	elif event is InputEventScreenDrag:
		var d := event as InputEventScreenDrag
		if d.index == steer_index:
			# полполосы экрана = вся ширина полосы на мяче
			_steer_angle(d.relative.x * (2.0 * BAND) / (vw * 0.5))
		elif d.index == right_index and not right_swiped:
			var dy := d.position.y - right_start.y
			if dy > 45.0:
				right_swiped = true
				do_crouch()
			elif dy < -45.0:
				right_swiped = true
				do_jump()
	elif event is InputEventKey:
		var k := event as InputEventKey
		if not k.pressed or k.echo:
			return
		match k.keycode:
			KEY_SPACE, KEY_UP, KEY_W:
				if state == State.PLAY:
					do_jump()
				elif state == State.MENU or state == State.OVER:
					start_game()
			KEY_DOWN, KEY_S:
				do_crouch()


# ======================================================================
# Сохранение
# ======================================================================

func _load_save() -> void:
	var cfg := ConfigFile.new()
	if cfg.load(SAVE_PATH) == OK:
		best = int(cfg.get_value("stats", "best", 0))
		crumbs_total = int(cfg.get_value("stats", "crumbs", 0))


func _save() -> void:
	if autotest:
		return
	var cfg := ConfigFile.new()
	cfg.set_value("stats", "best", best)
	cfg.set_value("stats", "crumbs", crumbs_total)
	cfg.save(SAVE_PATH)


# ======================================================================
# Автотест для CI: сам играет, делает скриншоты, проверяет все состояния
# ======================================================================

func _parse_args() -> void:
	for a in OS.get_cmdline_user_args():
		if a == "--autotest":
			autotest = true
		elif a.begins_with("--shots="):
			shots_dir = a.substr(8)


func _autopilot(delta: float) -> void:
	# держимся у центра полосы, обходим и перепрыгиваем препятствия
	var target := 0.0
	for o in obstacles:
		var ahead := -(o.th - roach_th) * dir
		if ahead < -0.05 or ahead > 0.7:
			continue
		if o.kind == Kind.CRUMB:
			continue
		if absf(o.phi - phi) < o.half_w + ROACH_HALF_W + 0.06:
			if o.kind == Kind.FLY:
				if ahead < 0.25 + omega * 0.05:
					do_crouch()
			elif o.kind == Kind.GUM or o.kind == Kind.WATER:
				target = o.phi + (0.25 if phi > o.phi else -0.25)
			elif ahead < 0.17 + omega * 0.1:
				do_jump()
	if auto_t > 21.0 and auto_restarts == 0:
		target = BAND * 2.0   # специально уходим за край — проверяем падение
	var err := target - phi
	phi += clampf(err * 3.0, -1.2, 1.2) * delta


func _autotest_update(delta: float) -> void:
	auto_t += delta
	for k in auto_shots.keys():
		var when: float = k
		if auto_t >= when and auto_t - delta < when:
			_shot(auto_shots[k])
	if state == State.MENU and auto_t > 2.0:
		start_game()
	if state == State.PLAY and auto_t > 6.0 and auto_t - delta <= 6.0:
		do_jump()
	if state == State.PLAY and auto_t > 7.5 and auto_t - delta <= 7.5:
		do_crouch()
	if state == State.OVER:
		if auto_over_t < 0.0:
			auto_over_t = auto_t
		if auto_t - auto_over_t > 1.0:
			_shot("06_game_over_%d" % auto_restarts)
			auto_restarts += 1
			auto_over_t = -1.0
			_on_restart()
	if auto_t > 32.0:
		var ok := auto_restarts >= 1 and auto_rackets >= 1 and auto_falls >= 1
		print("AUTOTEST: summary restarts=%d rackets=%d falls=%d would_hit=%d dist=%d" % [auto_restarts, auto_rackets, auto_falls, auto_hits, int(distance)])
		if ok:
			print("AUTOTEST PASSED")
			get_tree().quit(0)
		else:
			print("AUTOTEST FAILED")
			get_tree().quit(1)
		autotest = false


func _shot(shot_name: String) -> void:
	if shots_dir == "":
		return
	var tex := get_viewport().get_texture()
	if tex == null:
		return
	var img := tex.get_image()
	if img == null or img.is_empty():
		print("AUTOTEST: no image for ", shot_name)
		return
	var path := shots_dir.path_join(shot_name + ".png")
	img.save_png(path)
	print("AUTOTEST: shot ", path)
