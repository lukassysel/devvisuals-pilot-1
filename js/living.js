// "Living renders": a still visualisation + a depth map (Depth Anything V2, computed offline)
// rendered as a 2.5D scene. The camera drifts, follows the pointer and can dolly forward,
// near objects move more than far ones. On top: drifting depth-aware mist, a radial
// "flight" blur used for camera moves, and a barrel lens for the panorama viewer.
// project() maps image points to the screen with the same maths, so hotspots and SVG
// overlays stay glued to the picture.

const VERT = `#version 300 es
in vec2 p; out vec2 vUv;
void main(){ vUv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D tColor, tDepth;
uniform vec2 uCover, uOff, uCenter;
uniform float uZoom, uFocus, uDolly, uVignette, uTime, uFade, uBlur, uFog, uCurve, uGrade;
uniform vec3 uFogCol;
float depthAt(vec2 uv){ return texture(tDepth, clamp(uv, .001, .999)).r; }
vec2 mapUV(vec2 s, float d){
  float z = uZoom * (1. + (uZoom - 1.) * uDolly * (d - uFocus));
  return uCenter + (s - uCenter) / z + uOff * (d - uFocus);
}
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p *= 2.03; a *= .5; } return s; }
void main(){
  vec2 q = vUv - .5;
  // barrel lens: the panorama viewer bends straight lines like a wide lens
  q *= 1. - uCurve * (.55 * q.x * q.x + .9 * q.y * q.y);
  vec2 s = q * uCover + .5;
  vec2 uv = mapUV(s, .5);
  for (int i = 0; i < 4; i++) uv = mapUV(s, depthAt(uv));
  vec3 c;
  if (uBlur > .002) {
    // radial zoom blur toward the flight target
    vec2 dir = (uv - uCenter);
    c = vec3(0.);
    for (int i = 0; i < 12; i++) { float k = float(i) / 11.; c += texture(tColor, clamp(uv - dir * uBlur * .09 * k, .001, .999)).rgb; }
    c /= 12.;
  } else c = texture(tColor, clamp(uv, .001, .999)).rgb;
  float d = depthAt(uv);
  if (uFog > .001) {
    // two layers of drifting mist; near things (the house) come out of it first
    vec2 fp = uv * vec2(2.6, 1.7) + vec2(uTime * .022, -uTime * .005);
    float n = fbm(fp + fbm(fp * .6 + uTime * .012) * 1.3);
    float n2 = fbm(uv * vec2(7., 4.) + vec2(-uTime * .04, uTime * .01));
    float far = 1. - smoothstep(.2, .9, d);
    float dens = uFog * (.25 + .75 * far);
    float f = smoothstep(.05, .95, dens * 1.5 * (.25 + n * 1.1 + n2 * .35) - (1. - uFog) * .25);
    c = mix(c, uFogCol * (.85 + n * .3), clamp(f, 0., .96));
  }
  // cinematic grade: lifted blacks, slight teal shadows, warm highlights
  float l = dot(c, vec3(.299, .587, .114));
  c = mix(c, c * vec3(.94, 1., 1.05) + vec3(.0, .006, .012), uGrade * (1. - l));
  c = mix(c, c * vec3(1.05, 1., .94), uGrade * l * .7);
  float v = smoothstep(.95, .25, length((vUv - .5) * vec2(1.1, 1.25)));
  c *= mix(1., v, uVignette);
  float g = fract(sin(dot(vUv * (uTime + 1.), vec2(12.9898, 78.233))) * 43758.5453);
  c += (g - .5) * .02;
  o = vec4(c * uFade, 1.);
}`;

const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = () => rej(new Error('Nelze načíst ' + src)); i.src = src; });
const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = t => t * t * (3 - 2 * t);
export const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export class LivingImage {
  constructor(canvas, opt) {
    this.canvas = canvas;
    this.o = Object.assign({ strength: 0.022, focus: 0.45, dolly: 0.6, drift: 1, vignette: 0.35, interactive: true, fogColor: [0.62, 0.66, 0.72], grade: 0.6 }, opt);
    this.mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    this.zoom = this.o.zoom ?? 1; this.center = this.o.center ? [...this.o.center] : [0.5, 0.5];
    this.fade = 1; this.blur = 0; this.fog = this.o.fog ?? 0; this.curve = this.o.curve ?? 0;
    this.listeners = new Set();
    this.running = false;
    this.t0 = performance.now();
  }

  async load(src, depth) {
    const [img, dimg] = await Promise.all([loadImg(src), loadImg(depth)]);
    this.iw = img.naturalWidth; this.ih = img.naturalHeight;
    // CPU copy of the depth map for projecting overlay points
    const dc = document.createElement('canvas'); dc.width = 256; dc.height = Math.round(256 * dimg.naturalHeight / dimg.naturalWidth);
    const dx = dc.getContext('2d', { willReadFrequently: true }); dx.drawImage(dimg, 0, 0, dc.width, dc.height);
    this.dd = { w: dc.width, h: dc.height, a: dx.getImageData(0, 0, dc.width, dc.height).data };

    const gl = this.gl || (this.gl = this.canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false }));
    if (!gl) throw new Error('WebGL2 není k dispozici');
    if (!this.prog) {
      const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p);
      this.prog = p; gl.useProgram(p);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(p, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      this.u = {};
      for (const n of ['tColor', 'tDepth', 'uCover', 'uOff', 'uCenter', 'uZoom', 'uFocus', 'uDolly', 'uVignette', 'uTime', 'uFade', 'uBlur', 'uFog', 'uFogCol', 'uCurve', 'uGrade']) this.u[n] = gl.getUniformLocation(p, n);
      this.texC = gl.createTexture(); this.texD = gl.createTexture();
    }
    const up = (tex, im, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    up(this.texC, img, 0); up(this.texD, dimg, 1);
    gl.uniform1i(this.u.tColor, 0); gl.uniform1i(this.u.tDepth, 1);
    this.ready = true;
    if (!this.bound) this.bind();
    this.resize();
    return this;
  }

  bind() {
    this.bound = true;
    new ResizeObserver(() => this.resize()).observe(this.canvas);
    if (this.o.interactive) {
      const host = this.o.pointerTarget || this.canvas;
      host.addEventListener('pointermove', e => {
        const r = this.canvas.getBoundingClientRect();
        this.mouse.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
        this.mouse.ty = ((e.clientY - r.top) / r.height) * 2 - 1;
        this.lastMove = performance.now();
      });
      host.addEventListener('pointerleave', () => { this.mouse.tx = 0; this.mouse.ty = 0; });
    }
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio, 2);
    this.cw = r.width; this.ch = r.height;
    this.canvas.width = Math.max(1, Math.round(r.width * dpr)); this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    if (!this.iw) return;
    const ca = r.width / Math.max(r.height, 1), ia = this.iw / this.ih;
    this.cover = ca > ia ? [1, ia / ca] : [ca / ia, 1];
  }

  depthAt(u, v) {
    const { w, h, a } = this.dd;
    const x = Math.min(w - 1, Math.max(0, Math.round(u * (w - 1)))), y = Math.min(h - 1, Math.max(0, Math.round(v * (h - 1))));
    return a[(y * w + x) * 4] / 255;
  }
  offset() {
    // pointer moves the camera, the picture shifts the other way
    return [-this.mouse.x * this.o.strength, this.mouse.y * this.o.strength * 0.7];
  }

  /** range the zoom centre may take on one axis so the picture still covers the canvas */
  centerRange(axis = 0) {
    const z = this.zoom, cov = this.cover ? this.cover[axis] : 1, a = 1 - 1 / z;
    if (a < 1e-4) return [0.5, 0.5];
    const lo = -(0.5 - cov / 2) / (z * a), hi = (1 - (0.5 + cov / 2) / z) / a;
    return lo > hi ? [0.5, 0.5] : [lo, hi];
  }

  /** image point (0..1, top-left origin) -> CSS pixels in the canvas, or null if off screen */
  project(px, py) {
    if (!this.cover) return null;
    const d = this.depthAt(px, py);
    const [ox, oy] = this.offset();
    const v = 1 - py; // shader space has flipped y
    const z = this.zoom * (1 + (this.zoom - 1) * this.o.dolly * (d - this.o.focus));
    const c = [this.center[0], 1 - this.center[1]];
    const sx = c[0] + (px - ox * (d - this.o.focus) - c[0]) * z;
    const sy = c[1] + (v - oy * (d - this.o.focus) - c[1]) * z;
    const ux = (sx - 0.5) / this.cover[0] + 0.5, uy = (sy - 0.5) / this.cover[1] + 0.5;
    return { x: ux * this.cw, y: (1 - uy) * this.ch, visible: ux > -0.02 && ux < 1.02 && uy > -0.02 && uy < 1.02 };
  }

  /** animate zoom toward an image point; resolves when done */
  dolly(zoom, dur = 1000, center, ease = smooth) {
    const z0 = this.zoom, c0 = [...this.center], c1 = center || c0, t0 = performance.now();
    const id = this._dollyId = (this._dollyId || 0) + 1;
    return new Promise(res => {
      const step = () => {
        if (id !== this._dollyId) return res();
        const k = Math.min(1, (performance.now() - t0) / dur), e = ease(k);
        this.zoom = lerp(z0, zoom, e);
        this.center = [lerp(c0[0], c1[0], e), lerp(c0[1], c1[1], e)];
        k < 1 ? requestAnimationFrame(step) : res();
      };
      step();
    });
  }

  /** animate any numeric property (blur, fog, fade, curve) */
  tween(prop, to, dur = 800, ease = smooth) {
    const from = this[prop], t0 = performance.now();
    this._tw = this._tw || {};
    const id = this._tw[prop] = (this._tw[prop] || 0) + 1;
    return new Promise(res => {
      const step = () => {
        if (this._tw[prop] !== id) return res();
        const k = Math.min(1, (performance.now() - t0) / dur);
        this[prop] = lerp(from, to, ease(k));
        k < 1 ? requestAnimationFrame(step) : res();
      };
      step();
    });
  }

  onFrame(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  start() { if (this.running) return; this.running = true; const loop = () => { if (!this.running) return; this.frame(); requestAnimationFrame(loop); }; loop(); }
  stop() { this.running = false; }

  frame() {
    if (!this.ready) return;
    const t = (performance.now() - this.t0) / 1000;
    // idle drift so the picture is never frozen
    const idle = !this.lastMove || performance.now() - this.lastMove > 2500;
    const dx = idle ? Math.sin(t * 0.21) * 0.55 * this.o.drift : 0, dy = idle ? Math.sin(t * 0.13 + 1) * 0.35 * this.o.drift : 0;
    this.mouse.x = lerp(this.mouse.x, this.mouse.tx + dx, 0.045);
    this.mouse.y = lerp(this.mouse.y, this.mouse.ty + dy, 0.045);
    const gl = this.gl, u = this.u;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.uniform2f(u.uCover, ...this.cover);
    gl.uniform2f(u.uOff, ...this.offset());
    gl.uniform2f(u.uCenter, this.center[0], 1 - this.center[1]);
    gl.uniform1f(u.uZoom, this.zoom);
    gl.uniform1f(u.uFocus, this.o.focus);
    gl.uniform1f(u.uDolly, this.o.dolly);
    gl.uniform1f(u.uVignette, this.o.vignette);
    gl.uniform1f(u.uTime, t % 600);
    gl.uniform1f(u.uFade, this.fade);
    gl.uniform1f(u.uBlur, this.blur);
    gl.uniform1f(u.uFog, this.fog);
    gl.uniform3f(u.uFogCol, ...this.o.fogColor);
    gl.uniform1f(u.uCurve, this.curve);
    gl.uniform1f(u.uGrade, this.o.grade);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    for (const fn of this.listeners) fn(this);
  }
}

export const depthOf = name => `assets/depth/${name}.jpg`;
export const imgOf = name => `assets/img/${name}.jpg`;
