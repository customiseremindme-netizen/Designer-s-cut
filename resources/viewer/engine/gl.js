/**
 * WebGL2 renderer for turning sheets.
 *
 * Only pages in motion are drawn here. Pages at rest are ordinary DOM images, so
 * text stays as crisp as the browser can make it and links keep working. At z = 0
 * the camera maps one unit to one CSS pixel, so a sheet that is about to land
 * lines up exactly with the DOM page that replaces it.
 */
import { NX, NY, AO_W, buildSheet, sheetIndices, skyVisibility } from './geometry.js';
import { GUTTER } from './gutter.js';

const MAX_SHEETS = 8;

const VERT = `#version 300 es
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_nrm;
layout(location=2) in vec2 a_uv;
uniform vec2 u_view, u_center;
uniform float u_dist, u_dir;
out vec3 v_nrm; out vec2 v_uv; out float v_x;
void main(){
  float w = 1.0 - a_pos.z / u_dist;
  vec2 c = u_center / u_view * 2.0 - 1.0;
  vec2 p = vec2(a_pos.x * u_dir, a_pos.y) / u_view * 2.0;
  gl_Position = vec4(c.x * w + p.x, -(c.y * w + p.y), -a_pos.z / u_dist * w, w);
  v_nrm = a_nrm;                 // book space, so right-to-left books are lit the same way
  v_uv = a_uv; v_x = a_pos.x;
}`;

const FRAG = `#version 300 es
precision highp float;
in vec3 v_nrm; in vec2 v_uv; in float v_x;
uniform sampler2D u_front, u_back, u_ao;
uniform float u_dir, u_width, u_relief, u_gloss, u_shade, u_ghost, u_radius, u_alpha;
uniform vec2 u_size;
uniform vec2 u_aoRow;            // rows of the sheet above the front / back face, -1 for none
uniform vec3 u_paper;
uniform int u_mode;              // 0 both faces, 1 front only, 2 back only, 3 edge
uniform float u_gx[${GUTTER.length}], u_ga[${GUTTER.length}];
out vec4 o;
const vec3 L = vec3(-0.3578, -0.4066, 0.8406);
const vec3 H = vec3(-0.1865, -0.2119, 0.9593);
float noise(){ return fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5; }
float gutter(float s){
  float a = 0.0;
  for (int i = 1; i < ${GUTTER.length}; i++) if (s >= u_gx[i-1] && s < u_gx[i]) a = mix(u_ga[i-1], u_ga[i], (s - u_gx[i-1]) / (u_gx[i] - u_gx[i-1]));
  return a * u_shade;
}
float sky(float row){
  if (row < 0.0) return 1.0;
  float x = (v_x / (u_width * 1.04)) * 0.5 + 0.5;
  return texture(u_ao, vec2(x, (row * 2.0 + 0.5 + v_uv.y) / ${(MAX_SHEETS * 2).toFixed(1)})).r;
}
void main(){
  if (u_mode == 3) {
    vec3 n = normalize(v_nrm);
    float l = 0.62 + 0.38 * max(dot(n, L), 0.0);
    o = vec4(u_paper * l, 1.0) * u_alpha; return;
  }
  if (u_radius > 0.0) {          // rounded outer corners
    vec2 q = vec2(v_uv.x * u_size.x, abs(v_uv.y - 0.5) * u_size.y) - (vec2(u_size.x, u_size.y * 0.5) - u_radius);
    if (q.x > 0.0 && q.y > 0.0 && length(q) > u_radius) discard;
  }
  bool front = u_mode == 1 ? true : u_mode == 2 ? false : (gl_FrontFacing == (u_dir > 0.0));
  vec3 n = normalize(v_nrm) * (front ? 1.0 : -1.0);
  float s = v_uv.x;
  float uf = u_dir > 0.0 ? s : 1.0 - s;
  vec3 c;
  if (front) c = texture(u_front, vec2(uf, v_uv.y)).rgb;
  else if (u_ghost > 0.0) c = mix(u_paper, texture(u_front, vec2(uf, v_uv.y)).rgb, u_ghost);
  else c = texture(u_back, vec2(1.0 - uf, v_uv.y)).rgb;
  float g = gutter(s);
  c = g >= 0.0 ? c * (1.0 - g) : mix(c, vec3(1.0), -g);
  float lam = max(dot(n, L), 0.0) / L.z;
  c *= min(mix(1.0, lam, u_relief), 1.05);
  c *= mix(1.0, sky(front ? u_aoRow.x : u_aoRow.y), 0.72);
  float sp = pow(max(dot(n, H), 0.0), 34.0) - pow(H.z, 34.0);
  c += max(sp, 0.0) * u_gloss;
  c += noise() / 200.0;
  o = vec4(clamp(c, 0.0, 1.0), 1.0) * u_alpha;
}`;

const SHADOW_VERT = `#version 300 es
layout(location=0) in vec2 a_q;
uniform vec4 u_rect; uniform vec2 u_view, u_center; uniform float u_dir;
out vec2 v_p;
void main(){
  v_p = mix(u_rect.xy, u_rect.zw, a_q);
  vec2 s = (u_center + vec2(v_p.x * u_dir, v_p.y)) / u_view * 2.0 - 1.0;
  gl_Position = vec4(s.x, -s.y, 0.0, 1.0);
}`;

const SHADOW_FRAG = `#version 300 es
precision highp float;
in vec2 v_p;
uniform sampler2D u_ao; uniform float u_row, u_width, u_half, u_strength, u_soft;
uniform vec4 u_page;             // page box; outside it (on the table) the shadow falls off softly
out vec4 o;
void main(){
  float x = (v_p.x / (u_width * 1.04)) * 0.5 + 0.5;
  float v = clamp(v_p.y / (2.0 * u_half) + 0.5, 0.0, 1.0);
  float vis = texture(u_ao, vec2(x, (u_row * 2.0 + 0.5 + v) / ${(MAX_SHEETS * 2).toFixed(1)})).r;
  float a = (1.0 - vis) * u_strength;
  if (u_soft > 0.0) {
    vec2 d = max(u_page.xy - v_p, v_p - u_page.zw);
    // Close to the fold the page touches the table, so its shadow ends with the page. Further out it spreads.
    float sy = mix(1.5, u_soft, smoothstep(0.0, u_soft * 1.6, abs(v_p.x)));
    a *= (1.0 - smoothstep(-u_soft, u_soft, d.x)) * (1.0 - smoothstep(-sy, sy, d.y));
  }
  a += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0 * step(0.004, a);
  o = vec4(0.0, 0.0, 0.0, clamp(a, 0.0, 1.0));
}`;

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

export class SheetRenderer {
  static supported() {
    if (SheetRenderer._ok !== undefined) return SheetRenderer._ok;
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      SheetRenderer._ok = !!gl;
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch { SheetRenderer._ok = false; }
    return SheetRenderer._ok;
  }

  constructor(canvas, { maxTextures = 10 } = {}) {
    this.canvas = canvas;
    this.maxTextures = maxTextures;
    this.textures = new Map();
    this.lost = false;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.textures.clear(); });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.init(); });
    this.init();
  }

  init() {
    const gl = this.gl = this.canvas.getContext('webgl2', {
      alpha: true, antialias: true, depth: true, premultipliedAlpha: true, powerPreference: 'high-performance'
    });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.sheet = program(gl, VERT, FRAG);
    this.shadow = program(gl, SHADOW_VERT, SHADOW_FRAG);
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');

    const cols = (NX + 1) * (NY + 1);
    this.verts = new Float32Array(cols * 8);
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.verts.byteLength, gl.DYNAMIC_DRAW);
    this.attribs(gl);
    const idx = sheetIndices();
    this.count = idx.length;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);

    // three edge quads for boards
    this.edgeVerts = new Float32Array(18 * 8);
    this.edgeVao = gl.createVertexArray();
    gl.bindVertexArray(this.edgeVao);
    this.edgeVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.edgeVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.edgeVerts.byteLength, gl.DYNAMIC_DRAW);
    this.attribs(gl);

    this.quad = gl.createVertexArray();
    gl.bindVertexArray(this.quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.aoData = new Uint8Array(AO_W * MAX_SHEETS * 2).fill(255);
    this.ao = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.ao);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, AO_W, MAX_SHEETS * 2, 0, gl.RED, gl.UNSIGNED_BYTE, this.aoData);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);

    this.blank = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.blank);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    this.profiles = Array.from({ length: MAX_SHEETS }, () => [new Float32Array((NX + 1) * 2), new Float32Array((NX + 1) * 2)]);
    gl.clearColor(0, 0, 0, 0);
  }

  attribs(gl) {
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
  }

  resize(w, h, dpr) {
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    this.vw = w; this.vh = h; this.dpr = dpr;
  }

  has(key) { return this.textures.has(key); }

  /** Upload an ImageBitmap, image or canvas under a key. */
  upload(key, source) {
    if (this.lost) return;
    const gl = this.gl;
    const old = this.textures.get(key);
    const tex = old?.tex || gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    this.textures.delete(key);
    this.textures.set(key, { tex });
    while (this.textures.size > this.maxTextures) {
      const [k, v] = this.textures.entries().next().value;
      gl.deleteTexture(v.tex); this.textures.delete(k);
    }
  }

  touch(key) {
    const t = this.textures.get(key);
    if (t) { this.textures.delete(key); this.textures.set(key, t); }
  }

  forget() {
    for (const { tex } of this.textures.values()) this.gl.deleteTexture(tex);
    this.textures.clear();
  }

  clear() { if (!this.lost) this.gl.clear(this.gl.COLOR_BUFFER_BIT | this.gl.DEPTH_BUFFER_BIT); }

  /**
   * frame: { cx, cy, dir, sheets:[{t,corner,stock,w,h,inset,front,back,ghost,order}], pageW, pageH,
   *          under:{left:bool,right:bool}, relief, gloss, shade, paper, shadow }
   * sheets are ordered from the one lying lowest on the left to the lowest on the right.
   */
  draw(f) {
    if (this.lost) return;
    const gl = this.gl;
    const n = Math.min(f.sheets.length, MAX_SHEETS);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!n) return;
    const dist = Math.max(f.pageW * 2, f.pageH) * 2.8;

    const built = [];
    for (let i = 0; i < n; i++) {
      const s = f.sheets[i];
      const v = built[i] = { verts: s._v || (s._v = new Float32Array(this.verts.length)) };
      // Sheets nearer the reader sit slightly higher so stacked ones never fight for depth.
      const lift = 0.35 + 0.6 * (s.t * i + (1 - s.t) * (n - 1 - i));
      buildSheet(v.verts, this.profiles[i], { w: s.w, h: s.h, inset: s.inset, t: s.t, corner: s.corner, stock: s.stock, lift: s.stock.thickness ? 0 : lift });
      skyVisibility(this.aoData, i * 2 * AO_W, this.profiles[i][0], f.pageW);
      skyVisibility(this.aoData, (i * 2 + 1) * AO_W, this.profiles[i][1], f.pageW);
    }
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.ao);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, AO_W, n * 2, gl.RED, gl.UNSIGNED_BYTE, this.aoData);

    // --- soft shadow on the pages (or table) below
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    let q = this.shadow;
    gl.useProgram(q.p);
    gl.uniform2f(q.u.u_view, this.vw, this.vh);
    gl.uniform2f(q.u.u_center, f.cx, f.cy);
    gl.uniform1f(q.u.u_dir, f.dir);
    gl.uniform1f(q.u.u_width, f.pageW);
    gl.uniform1f(q.u.u_half, f.pageH / 2);
    gl.uniform1i(q.u.u_ao, 2);
    gl.bindVertexArray(this.quad);
    const half = f.pageH / 2;
    const cast = (side, row, onPage) => {
      const gap = f.gap || 0;    // the open binding of a notebook
      const x0 = side < 0 ? -f.pageW : gap, x1 = side < 0 ? -gap : f.pageW;
      const m = onPage ? 0 : Math.min(70, f.pageW * 0.14);
      gl.uniform4f(q.u.u_page, x0 + (side < 0 ? 0 : -m * 4), -half, x1 + (side < 0 ? m * 4 : 0), half);
      gl.uniform4f(q.u.u_rect, x0 - (side < 0 ? m : 0), -half - m, x1 + (side < 0 ? 0 : m), half + m);
      gl.uniform1f(q.u.u_row, row);
      gl.uniform1f(q.u.u_soft, onPage ? 0 : m);
      gl.uniform1f(q.u.u_strength, f.shadow * (onPage ? 1 : 0.62));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    if (f.under.left !== null) cast(-1, 0, f.under.left);
    if (f.under.right !== null) cast(1, n - 1, f.under.right);

    // --- sheets
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    q = this.sheet;
    gl.useProgram(q.p);
    gl.uniform2f(q.u.u_view, this.vw, this.vh);
    gl.uniform2f(q.u.u_center, f.cx, f.cy);
    gl.uniform1f(q.u.u_dist, dist);
    gl.uniform1f(q.u.u_dir, f.dir);
    gl.uniform1f(q.u.u_width, f.pageW);
    gl.uniform3fv(q.u.u_paper, f.paper);
    gl.uniform1fv(q.u.u_gx, GUTTER.map((g) => g[0]));
    gl.uniform1fv(q.u.u_ga, GUTTER.map((g) => g[1]));
    gl.uniform1i(q.u.u_front, 0); gl.uniform1i(q.u.u_back, 1); gl.uniform1i(q.u.u_ao, 2);

    for (let i = 0; i < n; i++) {
      const s = f.sheets[i];
      this.bind(0, s.front); this.bind(1, s.back);
      const alpha = s.alpha ?? 1;
      if (alpha < 1) gl.enable(gl.BLEND); else gl.disable(gl.BLEND);
      gl.uniform1f(q.u.u_alpha, alpha);
      gl.uniform1f(q.u.u_ghost, s.ghost || 0);
      gl.uniform1f(q.u.u_gloss, s.stock.thickness ? f.gloss * 0.5 : f.gloss);
      gl.uniform1f(q.u.u_shade, s.stock.thickness ? f.shade * 0.35 : f.shade);
      gl.uniform1f(q.u.u_relief, s.stock.thickness ? f.relief * 0.62 : f.relief);
      gl.uniform2f(q.u.u_size, s.w, s.h);
      gl.uniform1f(q.u.u_radius, f.radius || 0);
      gl.uniform2f(q.u.u_aoRow, i > 0 ? i - 1 : -1, i < n - 1 ? i + 1 : -1);
      if (s.stock.thickness) this.drawBoard(q, built[i].verts, s);
      else {
        gl.uniform1i(q.u.u_mode, 0);
        this.push(built[i].verts);
        gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
      }
    }
    gl.bindVertexArray(null);
  }

  push(verts) {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts);
  }

  /** A rigid board: front face, back face and three visible edges. */
  drawBoard(q, base, s) {
    const gl = this.gl;
    const T = s.stock.thickness * s.w;
    const tmp = this.verts;
    for (const [mode, k] of [[1, 0.5], [2, -0.5]]) {
      tmp.set(base);
      for (let i = 0; i < tmp.length; i += 8) {
        tmp[i] += tmp[i + 3] * T * k; tmp[i + 1] += tmp[i + 4] * T * k; tmp[i + 2] += tmp[i + 5] * T * k - T / 2;
      }
      // Skip the face that points away from the reader.
      const facing = base[5] >= 0;
      if ((mode === 1) !== facing && Math.abs(base[5]) > 0.02) continue;
      gl.uniform1i(q.u.u_mode, mode);
      this.push(tmp);
      gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    }
    const c = NX + 1, at = (i, j) => { const o = (j * c + i) * 8; return [base[o], base[o + 1], base[o + 2], base[o + 3], base[o + 4], base[o + 5]]; };
    const e = this.edgeVerts; let o = 0;
    const strip = (a, b, n) => {
      const P = (p, k) => [p[0] + p[3] * T * k, p[1] + p[4] * T * k, p[2] + p[5] * T * k - T / 2];
      const A = P(a, 0.5), B = P(b, 0.5), C = P(a, -0.5), D = P(b, -0.5);
      for (const v of [A, C, B, B, C, D]) { e.set([v[0], v[1], v[2], n[0], n[1], n[2], 0, 0], o); o += 8; }
    };
    const phi = Math.PI * s.t;
    strip(at(NX, 0), at(NX, NY), [Math.cos(phi), 0, Math.sin(phi)]);
    strip(at(0, 0), at(NX, 0), [0, -1, 0]);
    strip(at(0, NY), at(NX, NY), [0, 1, 0]);
    gl.uniform1i(q.u.u_mode, 3);
    gl.bindVertexArray(this.edgeVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.edgeVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, e);
    gl.drawArrays(gl.TRIANGLES, 0, 18);
  }

  bind(unit, key) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    const t = key != null && this.textures.get(key);
    gl.bindTexture(gl.TEXTURE_2D, t ? t.tex : this.blank);
  }

  destroy() {
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    this.textures.clear();
  }
}
