// Playback of every measured bubble trajectory from the March 2026 Winterthur campaign.
// Data: assets/data/lpt-tracks.bin, built from the processed tracks by tools/build_lpt_tracks.py
// (all tracks, each decimated to ~40 Hz, positions in metres, colour = measured speed |v|).
// The recordings are overlaid on one clock, each starting at its own first frame, and play with
// fading tails; one recording can be picked instead, and the speed changed (1x = real time).
// The setup model (or the turbine alone) is rendered by <model-viewer> underneath, and the tracks are
// drawn on a transparent canvas on top, projected with model-viewer's own camera (as in the APS 2026
// project page). model-viewer owns the camera: drag, pinch and wheel, plus the +, - and Reset buttons.
// Animates only while on screen; prefers-reduced-motion holds a still frame until Play is pressed.
(() => {
  const fig = document.getElementById("lpt-tracks");
  if (!fig) return;
  const canvas = fig.querySelector("canvas");
  const btn = fig.querySelector(".lpt-play");
  const runSel = fig.querySelector(".lpt-run");
  const speedBtns = [...fig.querySelectorAll(".lpt-speed button")];
  const src = fig.dataset.src;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // the setup model (or turbine only) is rendered by <model-viewer> underneath; tracks are projected with
  // its live camera. Model (glTF, y up) = Rz(180) of the track frame about the tower base:
  // X = -(x - base_x), Y = z - base_z, Z = y - base_y
  const mv = fig.querySelector("#lpt-results-model");
  const toggle = fig.querySelector(".lpt-setup-toggle");
  const START = { orbit: "-54.5deg 64deg 70m", target: "-1m 10.5m 2m" };

  const C = { grid: "rgba(236,235,229,.09)", text: "#a9aeaa", dim: "rgba(236,235,229,.38)",
    ink: "#ecebe5", brass: "#c9a86b", turbine: "rgba(236,235,229,.55)", ground: "rgba(236,235,229,.05)",
  };
  // turbine in the camera-plane frame of the tracks [m] (4d-ptv settings.json "turbine" block):
  // tower base at ground level, hub 18 m above it, 0.98 m overhang, rotor faces -x, R = 6.4 m
  const TOWER = [-7.069, -4.5159, -1.62], HUB_H = 18, OVERHANG = 0.98, R_ROT = 6.4;
  const FONT = '600 11px Inter, system-ui, sans-serif';
  const TAIL = 0.45;                 // s of history drawn behind each bubble
  const NA = 5, ALPHA = [0.95, 0.62, 0.4, 0.24, 0.11];
  const NC = 12, V0 = 2, V1 = 8;      // speed colour bins, m/s
  // speed colours as in the APS 2026 talk (presenter_speed: teal = slow -> yellow -> red = fast, 2-8 m/s)
  const STOPS = ["#3b9ab2", "#55a5ac", "#70b1a5", "#8dbd9e", "#b3c67b", "#e6cb31", "#eeb12a", "#f09125", "#f16b19", "#f1440d", "#f21c00"]
    .map(h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16)));
  const ramp = f => {
    const s = Math.min(Math.max(f, 0), 1) * (STOPS.length - 1), i = Math.min(Math.floor(s), STOPS.length - 2), u = s - i;
    return STOPS[i].map((c, k) => Math.round(c + (STOPS[i + 1][k] - c) * u));
  };
  const BIN_RGB = Array.from({ length: NC }, (_, b) => ramp((b + 0.5) / NC));
  const binOf = v => { const b = Math.floor((v - V0) / (V1 - V0) * NC); return b < 0 ? 0 : b >= NC ? NC - 1 : b; };

  // ---------- canvas ----------
  const ctx = canvas.getContext("2d");
  let W = 0, H = 0;
  const fit = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    requestDraw();
  };
  const label = (s, x, y, color = C.text, align = "left") => {
    ctx.font = FONT; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = "alphabetic";
    if ("letterSpacing" in ctx) ctx.letterSpacing = "1.3px";
    ctx.fillText(s.toUpperCase(), x, y);
  };

  // ---------- data ----------
  let D = null;   // parsed data
  async function load() {
    const res = await fetch(src);
    if (!res.ok) throw new Error(res.status);
    // content-length is only a progress estimate: servers like GitHub Pages gzip the file,
    // so it reports the compressed size while the stream delivers the larger decoded bytes
    const total = +res.headers.get("content-length") || 0;
    let buf;
    if (res.body && total) {
      const reader = res.body.getReader(), chunks = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value); got += value.length;
        progress = Math.min(0.99, got / total); requestDraw();
      }
      const out = new Uint8Array(got);
      let off = 0;
      for (const c of chunks) { out.set(c, off); off += c.length; }
      buf = out.buffer;
    } else buf = await res.arrayBuffer();
    parse(buf);
  }
  function parse(buf) {
    const hl = new DataView(buf).getUint32(0, true);
    const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
    let o = 4 + hl;
    const N = h.tracks, P = h.points;
    const tab = new Uint16Array(buf, o, 2 * N); o += 4 * N;
    const q = new Int16Array(buf, o, 3 * P); o += 6 * P;
    const sp = new Uint8Array(buf, o, P);
    const pos = new Float32Array(3 * P), spd = new Float32Array(P);
    for (let i = 0; i < 3 * P; i++) pos[i] = q[i] * h.q;     // metres, relative to h.origin
    for (let i = 0; i < P; i++) spd[i] = sp[i] * h.speed_q;
    const t0 = new Float32Array(N), t1 = new Float32Array(N), dt = new Float32Array(N), off = new Int32Array(N), n = new Int32Array(N);
    let i = 0, p = 0, dur = 0;
    for (const r of h.runs) {
      dur = Math.max(dur, r.duration);
      r.first = i; r.last = i + r.tracks;
      for (let k = 0; k < r.tracks; k++, i++) {
        t0[i] = tab[2 * i] / r.fps; n[i] = tab[2 * i + 1]; dt[i] = r.dt; off[i] = p;
        t1[i] = t0[i] + (n[i] - 1) * r.dt; p += n[i];
      }
    }
    const lo = h.box[0].map((v, k) => v - h.origin[k]), hi = h.box[1].map((v, k) => v - h.origin[k]);
    const rel = (v, k) => v - h.origin[k];
    const base = TOWER.map(rel), hub = [base[0] - OVERHANG, base[1], base[2] + HUB_H];
    D = { h, N, P, pos, spd, t0, t1, dt, off, n, loop: dur + TAIL, lo, hi,
      ctr: lo.map((v, k) => (v + hi[k]) / 2), runs: h.runs.length, base, hub };
    if (runSel) {
      h.runs.forEach((r, k) => runSel.add(new Option(
        `Recording ${r.dataset} · ${Math.round(r.fps)} Hz · ${r.duration.toFixed(1)} s · ${r.tracks.toLocaleString("en")} tracks`, k)));
      runSel.disabled = false;
    }
  }

  // ---------- camera ----------
  let cam = null;
  // camera = model-viewer's own three.js camera: clip = P * V * T * model (T = model-viewer's target offset)
  const M = new Float64Array(16);
  function mvScene() {
    const sym = Object.getOwnPropertySymbols(mv).find(x => x.description === "scene");
    return sym ? mv[sym] : null;
  }
  function mul4(a, b, o) {          // column-major 4x4: o = a * b
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[4 * c + r] = a[r] * b[4 * c] + a[4 + r] * b[4 * c + 1] + a[8 + r] * b[4 * c + 2] + a[12 + r] * b[4 * c + 3];
    }
    return o;
  }
  function setCam() {
    const sc = mvScene();
    if (!sc || !sc.camera) { cam = null; return; }
    // the glTF scene root under model-viewer's Target node: model-viewer re-centres each model on its
    // bounding box (x/z), so use the root's own world matrix (differs between setup and turbine-only)
    const root = sc.target.children.find(o => o.isObject3D && o.children.length) || sc.target;
    const c = sc.camera; c.updateMatrixWorld(); root.updateMatrixWorld();
    const tmp = new Float64Array(16);
    mul4(c.matrixWorldInverse.elements, root.matrixWorld.elements, tmp);
    mul4(c.projectionMatrix.elements, tmp, M);
    cam = { ok: true };
  }
  // project a track point (metres, relative to the data origin) into out[0..1]; false if behind the camera.
  // model (glTF, y up) = Rz(180) of the track frame about the tower base: X = -(x-bx), Y = z-bz, Z = y-by
  const out = [0, 0];
  function proj(x, y, z) {
    const X = -(x - D.base[0]), Y = z - D.base[2], Z = y - D.base[1];
    const w = M[3] * X + M[7] * Y + M[11] * Z + M[15];
    if (w < 0.5) return false;
    out[0] = ((M[0] * X + M[4] * Y + M[8] * Z + M[12]) / w + 1) * 0.5 * W;
    out[1] = (1 - (M[1] * X + M[5] * Y + M[9] * Z + M[13]) / w) * 0.5 * H;
    return true;
  }

  function drawLegend() {
    const x = 14, y = H - 18, w = Math.min(120, W * 0.28);
    for (let b = 0; b < NC; b++) {
      const [r, g, bl] = BIN_RGB[b]; ctx.fillStyle = `rgb(${r},${g},${bl})`;
      ctx.fillRect(x + b * w / NC, y, w / NC + 0.5, 4);
    }
    label("Speed |v|", x, y - 8, C.text);
    label(`${V0}`, x, y + 17, C.dim);
    label(`${V1} m/s`, x + w, y + 17, C.dim, "right");
  }

  // ---------- frame ----------
  const paths = Array.from({ length: NC * NA }, () => null);
  const heads = Array.from({ length: NC }, () => null);
  function drawTracks(t) {
    const { pos, spd, t0, t1, dt, off, n } = D;
    const run = sel >= 0 ? D.h.runs[sel] : null, i0 = run ? run.first : 0, i1 = run ? run.last : D.N;
    for (let i = 0; i < paths.length; i++) paths[i] = new Path2D();
    for (let i = 0; i < NC; i++) heads[i] = new Path2D();
    let active = 0;
    for (let i = i0; i < i1; i++) {
      if (t0[i] > t || t1[i] < t - TAIL) continue;
      const ta = Math.max(t0[i], t - TAIL), tb = Math.min(t, t1[i]);
      const ja = Math.floor((ta - t0[i]) / dt[i]), jb = Math.min(Math.ceil((tb - t0[i]) / dt[i]), n[i] - 1);
      if (t <= t1[i]) active++;
      const o = off[i];
      let px = 0, py = 0, have = false, tp = t0[i] + ja * dt[i];
      for (let j = ja; j <= jb; j++) {
        const p = 3 * (o + j);
        let x = pos[p], y = pos[p + 1], z = pos[p + 2], tj = t0[i] + j * dt[i];
        // clip the first/last sample to the tail window by linear interpolation between samples
        if (j === ja && tj < ta && j < jb) {
          const u = (ta - tj) / dt[i]; x += (pos[p + 3] - x) * u; y += (pos[p + 4] - y) * u; z += (pos[p + 5] - z) * u; tj = ta;
        } else if (j === jb && tj > tb && j > ja) {
          const u = (tj - tb) / dt[i]; x += (pos[p - 3] - x) * u; y += (pos[p - 2] - y) * u; z += (pos[p - 1] - z) * u; tj = tb;
        }
        if (!proj(x, y, z)) { have = false; continue; }
        const sx = out[0], sy = out[1];
        if (have) {
          const c = binOf(spd[o + j - 1]);
          let a = Math.floor((t - 0.5 * (tp + tj)) / TAIL * NA); if (a < 0) a = 0; else if (a >= NA) a = NA - 1;
          const path = paths[c * NA + a]; path.moveTo(px, py); path.lineTo(sx, sy);
        }
        px = sx; py = sy; tp = tj; have = true;
      }
      if (have && (t <= t1[i] || n[i] === 1)) heads[binOf(spd[o + jb])].rect(px - 1.1, py - 1.1, 2.2, 2.2);
    }
    ctx.lineCap = "round";
    ctx.lineWidth = 1.15;
    for (let c = 0; c < NC; c++) {
      const [r, g, b] = BIN_RGB[c];
      for (let a = 0; a < NA; a++) {
        ctx.strokeStyle = `rgba(${r},${g},${b},${ALPHA[a]})`;
        ctx.stroke(paths[c * NA + a]);
      }
      ctx.fillStyle = `rgb(${Math.min(r + 20, 255)},${Math.min(g + 20, 255)},${Math.min(b + 20, 255)})`; ctx.fill(heads[c]);
    }
    return active;
  }

  // start 1 s in so tails exist; with reduced motion, hold a still frame until Play is pressed
  let progress = 0, failed = false, playing = !reduce, simT = reduce ? 6 : 1, sel = -1, speed = 1;
  const loopLen = () => sel >= 0 ? D.h.runs[sel].duration + TAIL : D.loop;
  function draw() {
    ctx.clearRect(0, 0, W, H);
    if (!D) {
      label(failed ? "Could not load the trajectories" : `Loading measured trajectories${progress ? ` · ${Math.round(progress * 100)}%` : ""}`,
        W / 2, H / 2, C.text, "center");
      return;
    }
    if (!mvReady) return;
    setCam();
    if (!cam) return;
    const L = loopLen(), t = simT % L, run = sel >= 0 ? D.h.runs[sel] : null;
    const active = drawTracks(t);
    label(run ? `Measured · Recording ${run.dataset}` : `Measured · ${D.runs} recordings overlaid`, 14, 24, C.ink);
    label(`${active.toLocaleString("en")} of ${(run ? run.tracks : D.N).toLocaleString("en")} tracks in view`, 14, 41, C.dim);
    label(`t = ${Math.min(t, L - TAIL).toFixed(1)} s`, W - 14, 24, C.brass, "right");
    label(!playing ? "Paused" : speed === 1 ? "Real time" : `${speed}× real time`, W - 14, 41, C.dim, "right");
    drawLegend();
  }
  let queued = false;
  function requestDraw() { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; if (!running) draw(); }); } }

  // ---------- loop: only while visible and playing ----------
  let visible = false, running = false, last = 0;
  function tick(now) {
    if (!(visible && playing && D)) { running = false; return; }
    const d = (now - last) / 1000; last = now;
    const step = Math.min(Math.max(d, 0), 0.1);
    simT = Math.max(0, simT + step * speed);
    draw();
    requestAnimationFrame(tick);
  }
  function kick() {
    if (running || !(visible && playing && D)) return;
    running = true; last = performance.now(); requestAnimationFrame(tick);
  }
  function setPlaying(p) {
    playing = p;
    btn.textContent = p ? "Pause" : "Play";
    btn.setAttribute("aria-pressed", String(!p));
    btn.setAttribute("aria-label", p ? "Pause trajectory playback" : "Play trajectory playback");
    p ? kick() : requestDraw();
  }
  btn.addEventListener("click", () => setPlaying(!playing));
  // speed and recording controls
  speedBtns.forEach(b => b.addEventListener("click", () => {
    speed = +b.dataset.speed;
    speedBtns.forEach(o => o.setAttribute("aria-pressed", String(o === b)));
    requestDraw();
  }));
  if (runSel) runSel.addEventListener("change", () => {
    sel = +runSel.value;
    simT = Math.min(1, loopLen() / 4);     // restart near the beginning, with tails already showing
    requestDraw(); kick();
  });
  setPlaying(playing);

  // ---------- move around: model-viewer owns the camera (drag / pinch / wheel); +, -, Reset buttons ----------
  let mvReady = false;
  const redraw = () => { if (!running) requestDraw(); };
  mv.addEventListener("camera-change", redraw);
  mv.addEventListener("load", () => { mvReady = true; if (!reduce) mv.play(); redraw(); });
  function resetView() {
    mv.cameraOrbit = START.orbit; mv.cameraTarget = START.target; mv.fieldOfView = "30deg";
    redraw();
  }
  fig.querySelectorAll(".lpt-nav button").forEach(b => b.addEventListener("click", () => {
    const z = b.dataset.zoom;
    if (z === "reset") return resetView();
    const o = mv.getCameraOrbit();
    mv.cameraOrbit = `${o.theta}rad ${o.phi}rad ${o.radius * (z === "in" ? 1 / 1.3 : 1.3)}m`;
  }));
  // setup on/off: swap between the full setup model and the turbine-only model (rotor spins in both)
  let showSetup = true;
  function setModel() {
    mv.src = showSetup ? fig.dataset.setup : fig.dataset.turbineModel;
  }
  if (toggle) toggle.addEventListener("click", () => {
    showSetup = !showSetup;
    toggle.setAttribute("aria-pressed", String(!showSetup));
    toggle.textContent = showSetup ? "Tracks + turbine only" : "Show the setup";
    setModel();
  });

  new ResizeObserver(fit).observe(canvas);
  let started = false;
  new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting && !started) {
      started = true;
      load().then(() => { requestDraw(); kick(); }).catch(() => { failed = true; requestDraw(); });
      setModel();
    }
  }), { rootMargin: "600px 0px" }).observe(canvas);
  new IntersectionObserver(es => es.forEach(e => { visible = e.isIntersecting; visible ? kick() : 0; })).observe(canvas);
})();
  