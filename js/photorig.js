// Real face renderer: takes a photo of a baby, finds 478 face landmarks (MediaPipe),
// builds a mesh over the face and deforms it every frame with the virtual muscles
// (muscles.js) — so a real photo smiles, frowns, blinks, looks at you and talks.

const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
// Baby's right eye is on the image's left.
const EYE = {
  R: { contour: [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7], upper: [246, 161, 160, 159, 158, 157, 173], lower: [7, 163, 144, 145, 153, 154, 155], outer: 33, inner: 133, lowerMid: 145 },
  L: { contour: [263, 466, 388, 387, 386, 385, 384, 398, 362, 382, 381, 380, 374, 373, 390, 249], upper: [466, 388, 387, 386, 385, 384, 398], lower: [249, 390, 373, 374, 380, 381, 382], outer: 263, inner: 362, lowerMid: 374 },
};
const BROW = {
  R: { inner: [55, 65, 107, 66], outer: [46, 53, 70, 63], mid: [52, 105] },
  L: { inner: [285, 295, 336, 296], outer: [276, 283, 300, 293], mid: [282, 334] },
};
const LIP_IN_UP = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308];
const LIP_IN_LO = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308];
const LIP_OUT_UP = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291];
const LIP_OUT_LO = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291];
const CORNER = { R: 61, L: 291 };
const CHEEKBONE = { R: 116, L: 345 };
const CHEEK = { R: 205, L: 425 };
const CHIN = 152;

const VS = `attribute vec2 a_pos; attribute vec2 a_uv; uniform vec3 u_view; varying vec2 v_uv;
void main(){ vec2 p=(a_pos-u_view.xy)/u_view.z; gl_Position=vec4(p.x*2.0-1.0,1.0-p.y*2.0,0.0,1.0); v_uv=a_uv; }`;
const FS = `precision mediump float; varying vec2 v_uv; uniform sampler2D u_tex; uniform float u_mode; uniform vec4 u_color;
void main(){ if(u_mode>0.5){ gl_FragColor=u_color; } else { gl_FragColor=texture2D(u_tex,v_uv); } }`;

function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const gauss = (d, s) => Math.exp(-(d * d) / (2 * s * s));

export class PhotoRig {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{tessellation: number[][]}} opts tessellation = triangles [a,b,c] of the face mesh
   */
  constructor(canvas, { tessellation, zoom = 2.3 }) {
    this.canvas = canvas;
    this.tess = tessellation;
    this.zoom = zoom;
    this.mirrors = [];
    const gl = canvas.getContext('webgl', { premultipliedAlpha: false, antialias: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL not available');
    this.gl = gl;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
    gl.useProgram(pr);
    this.pr = pr;
    this.loc = { pos: gl.getAttribLocation(pr, 'a_pos'), uv: gl.getAttribLocation(pr, 'a_uv'), view: gl.getUniformLocation(pr, 'u_view'), mode: gl.getUniformLocation(pr, 'u_mode'), color: gl.getUniformLocation(pr, 'u_color'), tex: gl.getUniformLocation(pr, 'u_tex') };
    this.buf = { pos: gl.createBuffer(), uv: gl.createBuffer(), idx: gl.createBuffer(), bgPos: gl.createBuffer(), bgUv: gl.createBuffer(), fan: gl.createBuffer(), fanUv: gl.createBuffer() };
  }

  addMirror(c) { this.mirrors.push(c); }

  /** Load a photo plus its landmarks (normalized [x,y] list of 478). */
  load(img, landmarks) {
    const gl = this.gl;
    const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
    this.W = W; this.H = H;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    const P = landmarks.map(([x, y]) => [x * W, y * H]);
    const nFace = P.length;
    const ctr = FACE_OVAL.reduce((a, i) => [a[0] + P[i][0] / FACE_OVAL.length, a[1] + P[i][1] / FACE_OVAL.length], [0, 0]);
    // Fixed outer ring so the deforming face blends seamlessly into the still photo.
    const ring = FACE_OVAL.map(i => [Math.max(0, Math.min(W, ctr[0] + (P[i][0] - ctr[0]) * 1.3)), Math.max(0, Math.min(H, ctr[1] + (P[i][1] - ctr[1]) * 1.3))]);
    const ringStart = nFace;
    const rest = [...P, ...ring];
    this.N = rest.length;
    this.rest = rest;
    this.ringStart = ringStart;

    const eyeC = k => EYE[k].contour.reduce((a, i) => [a[0] + P[i][0] / 16, a[1] + P[i][1] / 16], [0, 0]);
    const cR = eyeC('R'), cL = eyeC('L');
    const D = Math.hypot(cL[0] - cR[0], cL[1] - cR[1]); // interocular distance = face scale
    this.D = D;
    // Iris centres: the 478-point model has 468 and 473; pick by proximity.
    let irisR = 468, irisL = 473;
    if (nFace >= 478 && Math.hypot(P[468][0] - cL[0], P[468][1] - cL[1]) < Math.hypot(P[468][0] - cR[0], P[468][1] - cR[1])) { irisR = 473; irisL = 468; }
    if (nFace < 478) { irisR = null; irisL = null; }
    this.iris = { R: irisR, L: irisL };
    this.irisRing = { R: irisR != null ? [irisR + 1, irisR + 2, irisR + 3, irisR + 4] : [], L: irisL != null ? [irisL + 1, irisL + 2, irisL + 3, irisL + 4] : [] };

    // ---- Triangles: face mesh, minus eye interiors (replaced by an iris fan) and the mouth gap.
    const eyePoly = { R: EYE.R.contour.map(i => P[i]), L: EYE.L.contour.map(i => P[i]) };
    const mouthTest = this.jawTestPose(P, D);
    const mouthPoly = [...LIP_IN_UP, ...LIP_IN_LO.slice(1, -1).reverse()].map(i => mouthTest[i]);
    const lipSet = new Set([...LIP_IN_UP, ...LIP_IN_LO]);
    const tris = [];
    for (const [a, b, c] of this.tess) {
      if (a >= nFace || b >= nFace || c >= nFace) continue;
      const cx = (P[a][0] + P[b][0] + P[c][0]) / 3, cy = (P[a][1] + P[b][1] + P[c][1]) / 3;
      if (inPoly(cx, cy, eyePoly.R) || inPoly(cx, cy, eyePoly.L)) continue;
      if (lipSet.has(a) && lipSet.has(b) && lipSet.has(c)) continue;
      const tx = (mouthTest[a][0] + mouthTest[b][0] + mouthTest[c][0]) / 3, ty = (mouthTest[a][1] + mouthTest[b][1] + mouthTest[c][1]) / 3;
      if (inPoly(tx, ty, mouthPoly)) continue;
      tris.push(a, b, c);
    }
    for (const k of ['R', 'L']) {
      const ct = this.iris[k];
      if (ct == null) continue;
      const cont = EYE[k].contour;
      for (let i = 0; i < cont.length; i++) tris.push(ct, cont[i], cont[(i + 1) % cont.length]);
    }
    for (let i = 0; i < FACE_OVAL.length; i++) {
      const j = (i + 1) % FACE_OVAL.length;
      tris.push(FACE_OVAL[i], FACE_OVAL[j], ringStart + j, FACE_OVAL[i], ringStart + j, ringStart + i);
    }
    this.nIdx = tris.length;

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buf.idx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(tris), gl.STATIC_DRAW);
    const uv = new Float32Array(this.N * 2);
    rest.forEach(([x, y], i) => { uv[i * 2] = x / W; uv[i * 2 + 1] = y / H; });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf.uv); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf.bgPos); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, W, 0, 0, H, W, H]), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf.bgUv); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    this.pos = new Float32Array(this.N * 2);

    this.buildFields(P, D);
    // Framing: centre on the face, show head and shoulders.
    const faceH = Math.hypot(P[10][0] - P[CHIN][0], P[10][1] - P[CHIN][1]);
    const side = Math.min(W, H, faceH * this.zoom);
    this.view = [Math.max(0, Math.min(W - side, ctr[0] - side / 2)), Math.max(0, Math.min(H - side, ctr[1] - side * 0.47)), side];
    this.ready = true;
  }

  jawTestPose(P, D) {
    const out = P.map(p => p.slice());
    for (const i of LIP_IN_LO.slice(1, -1)) out[i][1] += 0.3 * D;
    for (const i of LIP_IN_UP.slice(1, -1)) out[i][1] -= 0.02 * D;
    return out;
  }

  /** Precompute each muscle's displacement field (per-vertex vectors at full contraction). */
  buildFields(P, D) {
    const N = this.N, nFace = this.ringStart;
    const F = {};
    const field = fn => { const a = new Float32Array(N * 2); for (let v = 0; v < nFace; v++) { const r = fn(P[v], v); if (r) { a[v * 2] = r[0]; a[v * 2 + 1] = r[1]; } } return a; };
    const unit = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; };
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const mid = ids => ids.reduce((a, i) => [a[0] + P[i][0] / ids.length, a[1] + P[i][1] / ids.length], [0, 0]);
    const mouthC = mid([13, 14]);
    const mouthW = dist(P[61], P[291]);
    const xMid = (P[10][0] + P[CHIN][0]) / 2;

    for (const k of ['R', 'L']) {
      const side = k === 'R' ? -1 : 1; // image x direction away from midline
      const corner = P[CORNER[k]];
      // Smile: pull mouth corner up toward the cheekbone; cheek rises (Duchenne).
      const dirZ = unit(corner, P[CHEEKBONE[k]]);
      F['zygomatic' + k] = field(p => { const w = gauss(dist(p, corner), 0.32 * D); const wc = gauss(dist(p, P[CHEEK[k]]), 0.35 * D); return [dirZ[0] * w * 0.17 * D, dirZ[1] * w * 0.17 * D - wc * 0.06 * D]; });
      F['depressor' + k] = field(p => { const w = gauss(dist(p, corner), 0.28 * D) * (p[1] > corner[1] - 0.1 * D ? 1 : 0.4); return [side * 0.25 * w * 0.12 * D, w * 0.13 * D]; });
      const bi = mid(BROW[k].inner), bo = mid(BROW[k].outer);
      F['frontalisIn' + k] = field(p => { const w = gauss(dist(p, bi), 0.3 * D) * (p[1] < bi[1] + 0.15 * D ? 1 : 0.25); return [0, -w * 0.13 * D]; });
      F['frontalisOut' + k] = field(p => { const w = gauss(dist(p, bo), 0.34 * D) * (p[1] < bo[1] + 0.15 * D ? 1 : 0.25); return [0, -w * 0.11 * D]; });
      F['corrugator' + k] = field(p => { const w = gauss(dist(p, bi), 0.26 * D) * (p[1] < bi[1] + 0.18 * D ? 1 : 0.2); return [-side * w * 0.07 * D, w * 0.07 * D]; });
      const lm = P[EYE[k].lowerMid];
      F['oculi' + k] = field(p => { const w = gauss(dist(p, lm), 0.22 * D) * (p[1] >= lm[1] - 0.02 * D ? 1 : 0); const wc = gauss(dist(p, P[CHEEK[k]]), 0.4 * D); return [0, -w * 0.05 * D - wc * 0.04 * D]; });
    }
    const upperLidAll = [...EYE.R.upper, ...EYE.L.upper];
    const eyeTop = k => Math.min(...EYE[k].upper.map(i => P[i][1]));
    F.levatorLid = field((p, v) => {
      for (const k of ['R', 'L']) {
        const xs = EYE[k].contour.map(i => P[i][0]);
        if (p[0] < Math.min(...xs) - 0.05 * D || p[0] > Math.max(...xs) + 0.05 * D) continue;
        if (upperLidAll.includes(v)) return [0, -0.05 * D];
        const above = eyeTop(k) - p[1];
        if (above > 0 && above < 0.4 * D) return [0, -0.05 * D * (1 - above / (0.4 * D))];
      }
      return null;
    });
    const upLip = P[0];
    F.levatorLabii = field(p => { const w = gauss(dist(p, upLip), 0.3 * D) * (p[1] < mouthC[1] + 0.02 * D ? 1 : 0.1); const wn = gauss(dist(p, P[98]), 0.15 * D) + gauss(dist(p, P[327]), 0.15 * D); return [0, -(w * 0.05 + wn * 0.025) * D]; });
    F.orbOris = field(p => { const w = gauss(dist(p, mouthC), 0.42 * D); return [(mouthC[0] - p[0]) * 0.3 * w, (mouthC[1] - p[1]) * 0.12 * w]; });
    F.mentalis = field(p => { const w = gauss(dist(p, P[17]), 0.25 * D) * (p[1] > mouthC[1] ? 1 : 0); return [0, -w * 0.06 * D]; });
    const chinY = P[CHIN][1];
    const loIn = new Set(LIP_IN_LO.slice(1, -1)), loOut = new Set(LIP_OUT_LO.slice(1, -1)), upIn = new Set(LIP_IN_UP.slice(1, -1));
    F.jaw = field((p, v) => {
      if (loIn.has(v)) return [0, 0.3 * D];
      if (loOut.has(v)) return [0, 0.27 * D];
      if (upIn.has(v)) return [0, -0.02 * D];
      if (v === 61 || v === 291) return [0, 0.08 * D];
      const yRel = (p[1] - mouthC[1]) / (chinY - mouthC[1]);
      if (yRel <= 0) return null;
      const gx = gauss(p[0] - xMid, 0.75 * D);
      return [0, Math.min(1, 0.55 + 0.45 * Math.min(1, yRel)) * gx * 0.25 * D];
    });
    this.F = F;

    // Eyelid geometry for blinking.
    this.eyes = {};
    for (const k of ['R', 'L']) {
      const e = EYE[k];
      const xs = e.contour.map(i => P[i][0]);
      const x0 = Math.min(...xs) - 0.04 * D, x1 = Math.max(...xs) + 0.04 * D;
      const top = eyeTop(k);
      const inside = [e.outer, e.inner].includes(0) ? [] : [];
      const ids = [...e.upper, ...(this.iris[k] != null ? [this.iris[k], ...this.irisRing[k]] : [])];
      const skin = [];
      for (let v = 0; v < nFace; v++) {
        if (ids.includes(v) || e.lower.includes(v) || v === e.outer || v === e.inner) continue;
        const p = P[v];
        if (p[0] < x0 || p[0] > x1) continue;
        const above = top - p[1];
        if (above > -0.02 * D && above < 0.5 * D) skin.push([v, Math.pow(1 - Math.max(0, above) / (0.5 * D), 1.6)]);
      }
      this.eyes[k] = { ids, skin, lower: [e.outer, ...e.lower, e.inner], upper: [e.outer, ...e.upper, e.inner], width: dist(P[e.outer], P[e.inner]) };
      void inside;
    }
    this.mouthW = mouthW;
  }

  /** Deform and draw one frame. act = muscle activations, gaze {x,y}, head {tilt,turn,nod}. */
  render(act, gaze = { x: 0, y: 0 }, head = { tilt: 0, turn: 0, nod: 0 }, t = 0) {
    if (!this.ready) return;
    const gl = this.gl, N = this.N, pos = this.pos, rest = this.rest;
    for (let v = 0; v < N; v++) { pos[v * 2] = rest[v][0]; pos[v * 2 + 1] = rest[v][1]; }
    for (const [m, f] of Object.entries(this.F)) {
      const a = act[m] || 0;
      if (a < 0.002) continue;
      for (let i = 0; i < N * 2; i++) pos[i] += f[i] * a;
    }
    // Gaze: move the iris within the eye.
    for (const k of ['R', 'L']) {
      const c = this.iris[k];
      if (c == null) continue;
      const w = this.eyes[k].width;
      const dx = gaze.x * 0.2 * w, dy = gaze.y * 0.12 * w;
      for (const v of [c, ...this.irisRing[k]]) { pos[v * 2] += dx; pos[v * 2 + 1] += dy; }
    }
    // Eyelids: squash the eye toward the lower lid; the lid skin above follows.
    for (const k of ['R', 'L']) {
      const c = Math.min(1, (act['lid' + k] || 0));
      if (c < 0.01) continue;
      const e = this.eyes[k];
      const lowAt = this.polyAt(e.lower), upAt = this.polyAt(e.upper);
      for (const [v, w] of e.skin) { const x = pos[v * 2]; pos[v * 2 + 1] += c * Math.max(0, lowAt(x) - upAt(x)) * w * 0.92; }
      for (const v of e.ids) { const x = pos[v * 2], ly = lowAt(x); pos[v * 2 + 1] = ly + (pos[v * 2 + 1] - ly) * (1 - c * 0.98); }
    }

    // Canvas size.
    const cv = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1);
    const box = cv.parentElement || cv;
    // When the big face is hidden (another tab), keep rendering at the last size so mirrors still work.
    const size = box.clientWidth ? Math.max(1, Math.round(Math.min(box.clientWidth, box.clientHeight || box.clientWidth) * dpr)) : (cv.width > 1 ? cv.width : 256);
    if (cv.width !== size || cv.height !== size) { cv.width = size; cv.height = size; }
    gl.viewport(0, 0, size, size);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const [vx, vy, vs] = this.view;
    const breathe = 1 + Math.sin(t * 1.7) * 0.004;
    const s2 = vs / breathe;
    gl.uniform3f(this.loc.view, vx + (vs - s2) / 2, vy + (vs - s2) * 0.3, s2);
    gl.uniform1i(this.loc.tex, 0);

    const attrib = (buf, loc) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0); };
    // 1) the still photo
    gl.uniform1f(this.loc.mode, 0);
    attrib(this.buf.bgPos, this.loc.pos); attrib(this.buf.bgUv, this.loc.uv);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // 2) inside of the mouth (visible only when the lips part)
    const jaw = act.jaw || 0;
    if (jaw > 0.02) {
      const contour = [...LIP_IN_UP, ...LIP_IN_LO.slice(1, -1).reverse()];
      const pts = contour.map(i => [pos[i * 2], pos[i * 2 + 1]]);
      const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
      this.drawFan([cx, cy], pts, [0.2, 0.05, 0.07, 1]);
      const lo = [pos[14 * 2], pos[14 * 2 + 1]], up = [pos[13 * 2], pos[13 * 2 + 1]];
      const open = Math.max(0, lo[1] - up[1]);
      const tc = [lo[0], lo[1] - open * 0.12], ell = [];
      for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI * 2; ell.push([tc[0] + Math.cos(a) * this.mouthW * 0.28, tc[1] + Math.sin(a) * open * 0.32]); }
      this.drawFan(tc, ell, [0.78, 0.4, 0.43, 1]);
    }
    // 3) the deforming face
    gl.uniform1f(this.loc.mode, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf.pos); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(this.loc.pos); gl.vertexAttribPointer(this.loc.pos, 2, gl.FLOAT, false, 0, 0);
    attrib(this.buf.uv, this.loc.uv);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buf.idx);
    gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_SHORT, 0);

    cv.style.transform = `rotate(${head.tilt.toFixed(2)}deg) translate(${(head.turn * 0.4).toFixed(2)}%, ${(head.nod * 0.3).toFixed(2)}%)`;
    for (const m of this.mirrors) {
      const mb = m.parentElement || m;
      const ms = Math.max(1, Math.round(Math.min(mb.clientWidth, mb.clientHeight || mb.clientWidth) * dpr));
      if (m.width !== ms) { m.width = ms; m.height = ms; }
      const ctx = m.getContext('2d');
      ctx.clearRect(0, 0, ms, ms);
      ctx.save(); ctx.translate(ms / 2, ms / 2); ctx.rotate(head.tilt * Math.PI / 180); ctx.drawImage(cv, -ms / 2, -ms / 2, ms, ms); ctx.restore();
    }
  }

  drawFan(center, pts, color) {
    const gl = this.gl;
    const arr = new Float32Array((pts.length + 2) * 2);
    arr[0] = center[0]; arr[1] = center[1];
    pts.forEach((p, i) => { arr[(i + 1) * 2] = p[0]; arr[(i + 1) * 2 + 1] = p[1]; });
    arr[(pts.length + 1) * 2] = pts[0][0]; arr[(pts.length + 1) * 2 + 1] = pts[0][1];
    gl.uniform1f(this.loc.mode, 1); gl.uniform4fv(this.loc.color, color);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf.fan); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(this.loc.pos); gl.vertexAttribPointer(this.loc.pos, 2, gl.FLOAT, false, 0, 0);
    gl.disableVertexAttribArray(this.loc.uv); gl.vertexAttrib2f(this.loc.uv, 0, 0);
    gl.drawArrays(gl.TRIANGLE_FAN, 0, pts.length + 2);
  }

  /** Piecewise-linear y(x) along an ordered lid polyline (deformed positions). */
  polyAt(ids) {
    const pts = ids.map(i => [this.pos[i * 2], this.pos[i * 2 + 1]]).sort((a, b) => a[0] - b[0]);
    return x => {
      if (x <= pts[0][0]) return pts[0][1];
      for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const f = (x - pts[i - 1][0]) / ((pts[i][0] - pts[i - 1][0]) || 1); return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f; }
      return pts[pts.length - 1][1];
    };
  }
}
