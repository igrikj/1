shader_type spatial;
render_mode diffuse_lambert, specular_disabled;

// Ворсистый теннисный мяч с белым швом. Всё процедурно, без текстур.
uniform vec3 felt_color : source_color = vec3(0.72, 0.93, 0.18);
uniform vec3 felt_dark : source_color = vec3(0.42, 0.70, 0.10);
uniform vec3 seam_color : source_color = vec3(0.97, 0.97, 0.94);
// Размытие от вращения (рад): мяч вращается вокруг оси X.
uniform float blur = 0.05;

varying vec3 local_pos;

void vertex() {
	local_pos = VERTEX;
}

float hash3(vec3 p) {
	p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.23));
	p *= 17.0;
	return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float vnoise(vec3 x) {
	vec3 i = floor(x);
	vec3 f = fract(x);
	f = f * f * (3.0 - 2.0 * f);
	float a = mix(hash3(i + vec3(0.0, 0.0, 0.0)), hash3(i + vec3(1.0, 0.0, 0.0)), f.x);
	float b = mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x);
	float c = mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x);
	float d = mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x);
	return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
}

vec3 rot_x(vec3 p, float a) {
	float c = cos(a);
	float s = sin(a);
	return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c);
}

float seam_at(vec3 n) {
	float lon = atan(n.z, n.x);
	float lat = asin(clamp(n.y, -1.0, 1.0));
	// Классическая «восьмёрка» шва теннисного мяча.
	float dist = abs(lat - 0.62 * sin(2.0 * lon));
	return 1.0 - smoothstep(0.035, 0.055, dist);
}

void fragment() {
	vec3 n = normalize(local_pos);
	// Смазываем шов и ворс вдоль направления вращения.
	float seam = 0.0;
	float fuzz = 0.0;
	for (int i = 0; i < 6; i++) {
		float o = (float(i) / 5.0 - 0.5) * 2.0 * blur;
		vec3 m = rot_x(n, o);
		seam += seam_at(m);
		fuzz += vnoise(m * 45.0) * 0.55 + vnoise(m * 130.0) * 0.45;
	}
	seam /= 6.0;
	fuzz /= 6.0;
	vec3 felt = mix(felt_dark, felt_color, smoothstep(0.25, 0.75, fuzz));
	ALBEDO = mix(felt, seam_color, seam);
	ROUGHNESS = 1.0;
	// Мягкий светлый ободок — ворсистый край, как на арте.
	float rim = 1.0 - clamp(dot(NORMAL, VIEW), 0.0, 1.0);
	EMISSION = vec3(0.55, 0.75, 0.25) * pow(rim, 3.0) * 0.35;
}
