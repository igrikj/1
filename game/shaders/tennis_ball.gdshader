shader_type spatial;
render_mode diffuse_lambert, specular_disabled;

// Ворсистый теннисный мяч с белым швом. Всё процедурно, без текстур.
uniform vec3 felt_color : source_color = vec3(0.84, 0.96, 0.24);
uniform vec3 felt_dark : source_color = vec3(0.60, 0.76, 0.12);
uniform vec3 seam_color : source_color = vec3(0.98, 0.98, 0.93);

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

void fragment() {
	vec3 n = normalize(local_pos);
	float lon = atan(n.z, n.x);
	float lat = asin(clamp(n.y, -1.0, 1.0));
	// Классическая «восьмёрка» шва теннисного мяча.
	float curve = 0.62 * sin(2.0 * lon);
	float dist = abs(lat - curve);
	float seam = 1.0 - smoothstep(0.03, 0.045, dist);
	float fuzz = vnoise(n * 45.0) * 0.55 + vnoise(n * 130.0) * 0.45;
	vec3 felt = mix(felt_dark, felt_color, fuzz);
	// Лёгкая тень рядом со швом — объём.
	felt *= mix(0.82, 1.0, smoothstep(0.045, 0.09, dist));
	ALBEDO = mix(felt, seam_color, seam);
	ROUGHNESS = 1.0;
}
