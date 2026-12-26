// Thin WebGL2 helpers: programs with automatic uniform setters, render targets, packed-mesh loading.
export function createGL(canvas) {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  if (!gl) throw new Error('Нужен браузер с WebGL 2');
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float'))
    throw new Error('Видеокарта не умеет рисовать в HDR-буфер');
  gl.getExtension('OES_texture_float_linear');
  return gl;
}
export function program(gl, vs, fs, defs = '') {
  const head =
    '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;precision highp sampler3D;precision highp sampler2DArrayShadow;\n' +
    defs +
    '\n';
  const p = gl.createProgram();
  const sh = [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ].map(([t, s]) => {
    const o = gl.createShader(t);
    gl.shaderSource(o, head + s);
    gl.compileShader(o);
    gl.attachShader(p, o);
    return o;
  });
  ['aP', 'aN', 'aU', 'aC', 'aI0', 'aI1', 'aB', 'aW'].forEach((n, i) => gl.bindAttribLocation(p, i, n));
  gl.linkProgram(p);
  p.sh = sh;
  p.src = [vs, fs].map((s) => head + s);
  p.ready = false;
  p.finish = () => {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = sh
        .map((s, i) => {
          const l = gl.getShaderInfoLog(s);
          return l
            ? l +
                '\n' +
                p.src[i]
                  .split('\n')
                  .map((x, k) => k + 1 + ' ' + x)
                  .filter((_, k) => (l.match(/0:(\d+)/g) || []).some((m) => Math.abs(+m.slice(2) - 1 - k) < 2))
                  .join('\n')
            : '';
        })
        .join('\n');
      throw new Error('Shader: ' + log + gl.getProgramInfoLog(p));
    }
    p.u = {};
    let unit = 0;
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    gl.useProgram(p);
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveUniform(p, i),
        l = gl.getUniformLocation(p, a.name),
        k = a.name.replace('[0]', '');
      const T = {
        [gl.FLOAT]: (v) => (v.length === undefined ? gl.uniform1f(l, v) : gl.uniform1fv(l, v)),
        [gl.FLOAT_VEC2]: (v) => gl.uniform2fv(l, v),
        [gl.FLOAT_VEC3]: (v) => gl.uniform3fv(l, v),
        [gl.FLOAT_VEC4]: (v) => gl.uniform4fv(l, v),
        [gl.FLOAT_MAT4]: (v) => gl.uniformMatrix4fv(l, false, v),
        [gl.INT]: (v) => gl.uniform1i(l, v),
      };
      if (T[a.type]) p.u[k] = T[a.type];
      else {
        const un = unit++,
          tg = a.type === gl.SAMPLER_3D ? gl.TEXTURE_3D : a.type === gl.SAMPLER_2D_ARRAY_SHADOW ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
        gl.uniform1i(l, un);
        p.u[k] = (t) => {
          gl.activeTexture(gl.TEXTURE0 + un);
          gl.bindTexture(tg, t);
        };
      }
    }
    p.ready = true;
  };
  p.set = (o) => {
    for (const k in o) {
      const f = p.u[k];
      if (f && o[k] !== undefined) f(o[k]);
    }
    return p;
  };
  p.use = (o) => {
    if (!p.ready) p.finish();
    gl.useProgram(p);
    return o ? p.set(o) : p;
  };
  return p;
}
export const F = {
  // internal, format, type
  rgba8: ['RGBA8', 'RGBA', 'UNSIGNED_BYTE'],
  rgba16f: ['RGBA16F', 'RGBA', 'HALF_FLOAT'],
  r11: ['R11F_G11F_B10F', 'RGB', 'HALF_FLOAT'],
  d24: ['DEPTH_COMPONENT24', 'DEPTH_COMPONENT', 'UNSIGNED_INT'],
};
export function tex(gl, w, h, fmt, filter = 'NEAREST', data = null, wrap = 'CLAMP_TO_EDGE', mips = false) {
  const t = gl.createTexture(),
    f = F[fmt];
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl[f[0]], w, h, 0, gl[f[1]], gl[f[2]], data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl[filter]);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl[filter]);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl[wrap]);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl[wrap]);
  if (mips) gl.generateMipmap(gl.TEXTURE_2D);
  return t;
}
export function target(gl, w, h, colors, filter = 'LINEAR', depth = null) {
  w = Math.max(1, w | 0);
  h = Math.max(1, h | 0);
  const fb = gl.createFramebuffer(),
    t = colors.map((c) => tex(gl, w, h, c, filter));
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  t.forEach((x, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, x, 0));
  if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  gl.drawBuffers(t.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  const s = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (s !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Framebuffer ' + colors + ' ' + s);
  return {
    fb,
    t,
    w,
    h,
    tx: t[0],
    bind() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.viewport(0, 0, w, h);
      return this;
    },
    free() {
      t.forEach((x) => gl.deleteTexture(x));
      gl.deleteFramebuffer(fb);
    },
  };
}
const buf = (gl, tg, d, u) => {
  const b = gl.createBuffer();
  gl.bindBuffer(tg, b);
  gl.bufferData(tg, d, u || gl.STATIC_DRAW);
  return b;
};
export function packedMesh(gl, bin, m, instBuf) {
  // one entry of models.json / people.json
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const A = gl.ARRAY_BUFFER,
    n = m.n,
    v = (loc, off, bytes, size, type, nrm, stride = 0) => {
      buf(gl, A, new Uint8Array(bin, off, bytes));
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, type, nrm, stride, 0);
    };
  v(0, m.p, n * 8, 3, gl.UNSIGNED_SHORT, true, 8);
  v(1, m.nr, n * 4, 3, gl.BYTE, true, 4);
  v(2, m.uv, n * 4, 2, gl.SHORT, true);
  v(3, m.c, n * 4, 4, gl.UNSIGNED_BYTE, true);
  if (m.b !== undefined) {
    v(6, m.b, n * 4, 4, gl.UNSIGNED_BYTE, false);
    v(7, m.w, n * 4, 4, gl.UNSIGNED_BYTE, true);
  }
  if (instBuf) {
    gl.bindBuffer(A, instBuf);
    for (const [l, o] of [
      [4, 0],
      [5, 16],
    ]) {
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, o);
      gl.vertexAttribDivisor(l, 1);
    }
  }
  const sz = m.i32 ? 4 : 2,
    T = m.i32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    all = m.t1 ? new Uint8Array(m.t * 6 + m.t1 * 6) : new Uint8Array(bin, m.i, m.t * 3 * sz);
  if (m.t1) {
    all.set(new Uint8Array(bin, m.i, m.t * 6));
    all.set(new Uint8Array(bin, m.i1, m.t1 * 6), m.t * 6);
  }
  buf(gl, gl.ELEMENT_ARRAY_BUFFER, all);
  gl.bindVertexArray(null);
  const ext = m.hi.map((h, i) => h - m.lo[i]);
  return { vao, T, n: m.t * 3, n1: m.t1 ? m.t1 * 3 : 0, off1: m.t * 6, lo: m.lo, ext, um: m.um, mat: m.mat, tris: m.t };
}
export function gridMesh(gl, P, I) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  buf(gl, gl.ARRAY_BUFFER, P);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  buf(gl, gl.ELEMENT_ARRAY_BUFFER, I);
  gl.bindVertexArray(null);
  return { vao, n: I.length, T: I instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
}
// cap: phones get textures halved on the GPU (a canvas resize would premultiply and spoil data kept in alpha)
export async function loadTexture(gl, url, onBytes, cap = 4096) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  const b = await r.blob();
  onBytes(b.size);
  const im = await createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  let t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im);
  for (let w = im.width, h = im.height; w > cap; w >>= 1, h >>= 1) {
    const half = gl.createTexture(),
      fb = [gl.createFramebuffer(), gl.createFramebuffer()];
    gl.bindTexture(gl.TEXTURE_2D, half);
    gl.texStorage2D(gl.TEXTURE_2D, 1 + Math.floor(Math.log2(w >> 1)), gl.RGBA8, w >> 1, h >> 1);
    [gl.READ_FRAMEBUFFER, gl.DRAW_FRAMEBUFFER].forEach((k, i) => {
      gl.bindFramebuffer(k, fb[i]);
      gl.framebufferTexture2D(k, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, i ? half : t, 0);
    });
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w >> 1, h >> 1, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    fb.forEach((b) => gl.deleteFramebuffer(b));
    gl.deleteTexture(t);
    t = half;
  }
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.REPEAT);
  const a = gl.getExtension('EXT_texture_filter_anisotropic');
  if (a) gl.texParameterf(gl.TEXTURE_2D, a.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  im.close();
  return t;
}
