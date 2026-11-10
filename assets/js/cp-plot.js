// Interactive C_P,max / optimal-pitch plot for projects/pressurized-tunnel.html.
// Data: assets/data/vdtt-cp.json (built by tools/build_vdtt_cp.py).
(() => {
  const fig = document.getElementById("cp-plot");
  if (!fig) return;
  const host = fig.querySelector(".cp-svg");
  const tip = fig.querySelector(".cp-tip");
  const legend = fig.querySelector(".cp-legend");
  const NS = "http://www.w3.org/2000/svg";
  const F = { ds: 0, gas: 1, p: 2, U: 3, tsr: 4, cp: 5, pitch: 6, reD: 7, reC: 8 };
  const state = { x: "reC", color: "tsr", show: { nov: true, fab: true, air: true } };
  let data = [], hover = null, pts = [];

  // Sequential brass ramp, interpolated in OKLab (dim = low, bright = high on the dark surface)
  const LO = "#8a7046", HI = "#f6e8c6";
  const toLin = c => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  const toSrgb = c => Math.round(255 * Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)));
  const lab = hex => {
    const [r, g, b] = [1, 3, 5].map(i => toLin(parseInt(hex.slice(i, i + 2), 16)));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const hex = ([L, A, B]) => {
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    return "rgb(" + [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(toSrgb).join(",") + ")";
  };
  const A = lab(LO), B = lab(HI);
  const ramp = t => hex(A.map((a, i) => a + (B[i] - a) * Math.min(1, Math.max(0, t))));

  const COLOR = {
    tsr: { label: "Tip-speed ratio", t: r => (r[F.tsr] - 3) / 7, ticks: [3, 5, 7, 9, 10], tt: v => (v - 3) / 7, fmt: v => v },
    p: { label: "Tunnel pressure (bar)", t: r => Math.log(r[F.p]) / Math.log(15), ticks: [1, 2.5, 4, 6, 10, 15], tt: v => Math.log(v) / Math.log(15), fmt: v => v },
  };
  const XAX = { reC: { i: F.reC, label: "Chord Reynolds number, Re_c" }, reD: { i: F.reD, label: "Rotor Reynolds number, Re_D" } };
  const PANELS = [
    { i: F.cp, label: "C_P,max", lo: 0, hi: 0.5, ticks: [0, 0.1, 0.2, 0.3, 0.4, 0.5], fmt: v => v.toFixed(1) },
    { i: F.pitch, label: "Optimal pitch (°)", lo: 14, hi: 34, ticks: [15, 20, 25, 30], fmt: v => v },
  ];

  const el = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); parent && parent.appendChild(n); return n; };
  const sub = s => s.replace(/_([A-Za-z,]+)/, (m, x) => `<tspan baseline-shift="sub" font-size="75%">${x}</tspan>`);
  const visible = r => (r[F.ds] === 0 ? state.show.nov : state.show.fab) && (r[F.gas] === 0 || state.show.air);
  const sci = v => { const e = Math.floor(Math.log10(v)); return (v / 10 ** e).toFixed(2) + " × 10" + String(e).split("").map(c => "⁰¹²³⁴⁵⁶⁷⁸⁹"[c] || "⁻").join(""); };

  function marker(r, x, y, parent, big) {
    const c = ramp(COLOR[state.color].t(r)), air = r[F.gas] === 1, s = big ? 1.6 : 1;
    const style = air ? { fill: "var(--paper)", stroke: c, "stroke-width": 2 } : { fill: c, stroke: "var(--paper)", "stroke-width": 1.5 };
    if (r[F.ds] === 0) el("rect", { x: x - 4.2 * s, y: y - 4.2 * s, width: 8.4 * s, height: 8.4 * s, transform: `rotate(45 ${x} ${y})`, ...style }, parent);
    else el("circle", { cx: x, cy: y, r: 4.6 * s, ...style }, parent);
  }

  function draw() {
    const W = host.clientWidth || 700, mob = W < 560;
    const m = { l: mob ? 46 : 62, r: 14, t: 10, b: 46 }, gap = mob ? 30 : 36;
    const ph = mob ? 190 : 240, H = m.t + 2 * ph + gap + m.b, pw = W - m.l - m.r;
    host.innerHTML = "";
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img", "aria-label": "Maximum power coefficient and optimal pitch angle against Reynolds number" }, host);
    const xi = XAX[state.x].i, vis = data.filter(visible);
    const xs = data.map(r => r[xi]);
    const lx0 = Math.floor(Math.log10(Math.min(...xs)) * 4) / 4, lx1 = Math.ceil(Math.log10(Math.max(...xs)) * 4) / 4;
    const X = v => m.l + (Math.log10(v) - lx0) / (lx1 - lx0) * pw;
    pts = [];
    PANELS.forEach((P, k) => {
      const top = m.t + k * (ph + gap), Y = v => top + ph - (v - P.lo) / (P.hi - P.lo) * ph;
      const g = el("g", {}, svg);
      P.ticks.forEach(v => {
        el("line", { x1: m.l, x2: m.l + pw, y1: Y(v), y2: Y(v), stroke: "var(--rule)" }, g);
        const t = el("text", { x: m.l - 8, y: Y(v) + 4, "text-anchor": "end", class: "cp-tick" }, g); t.textContent = P.fmt(v);
      });
      for (let e = Math.ceil(lx0); e <= Math.floor(lx1); e++) {
        for (let d = 1; d < 10; d++) {
          const v = d * 10 ** e; if (Math.log10(v) < lx0 || Math.log10(v) > lx1) continue;
          el("line", { x1: X(v), x2: X(v), y1: top, y2: top + ph, stroke: "var(--rule)", "stroke-opacity": d === 1 ? 1 : 0.35 }, g);
          if (k === 1 && (d === 1 || (!mob && (d === 2 || d === 5)))) {
            const t = el("text", { x: X(v), y: top + ph + 18, "text-anchor": "middle", class: "cp-tick" }, g);
            t.innerHTML = d === 1 ? `10<tspan baseline-shift="super" font-size="75%">${e}</tspan>` : String(d);
          }
        }
      }
      const yl = el("text", { x: 14, y: top + ph / 2, transform: `rotate(-90 14 ${top + ph / 2})`, "text-anchor": "middle", class: "cp-axis" }, g);
      yl.innerHTML = sub(P.label);
      const dots = el("g", {}, g);
      vis.forEach(r => { const x = X(r[xi]), y = Y(r[P.i]); marker(r, x, y, dots); pts.push({ r, x, y, k }); });
      if (hover) marker(hover, X(hover[xi]), Y(hover[P.i]), g, true);
    });
    const xl = el("text", { x: m.l + pw / 2, y: H - 6, "text-anchor": "middle", class: "cp-axis" }, svg);
    xl.innerHTML = sub(XAX[state.x].label);
    fig.querySelector(".cp-count").textContent = vis.length + " of " + data.length + " operating points";
    drawLegend();
  }

  function drawLegend() {
    const C = COLOR[state.color];
    const stops = Array.from({ length: 11 }, (_, i) => ramp(i / 10)).join(",");
    legend.innerHTML = `<div class="cp-scale"><span>${C.label}</span><div class="cp-bar" style="background:linear-gradient(90deg,${stops})">${C.ticks.map(v => `<i style="left:${C.tt(v) * 100}%">${C.fmt(v)}</i>`).join("")}</div></div>
      <div class="cp-keys"><span><svg width="14" height="14"><rect x="3" y="3" width="8" height="8" transform="rotate(45 7 7)" fill="var(--ink-2)"/></svg>Nov 2025, pitch swept</span>
      <span><svg width="14" height="14"><circle cx="7" cy="7" r="5" fill="var(--ink-2)"/></svg>Fabian 2024, pitch from optimizer</span>
      <span><svg width="14" height="14"><circle cx="7" cy="7" r="4.5" fill="none" stroke="var(--ink-2)" stroke-width="2"/></svg>Air (open marker), others SF₆</span></div>`;
  }

  function showTip(p, cx, cy) {
    const r = p.r;
    tip.innerHTML = `<b>${["Nov 2025", "Fabian 2024"][r[F.ds]]} · ${r[F.gas] ? "air" : "SF<sub>6</sub>"} · ${r[F.p]} bar</b>
      <span>U</span><em>${r[F.U].toFixed(2)} m/s</em><span>TSR</span><em>${r[F.tsr].toFixed(1)}</em>
      <span><i>C</i><sub>P,max</sub></span><em>${r[F.cp].toFixed(3)}</em><span>Optimal pitch</span><em>${r[F.pitch].toFixed(1)}°</em>
      <span>Re<sub>c</sub></span><em>${sci(r[F.reC])}</em><span>Re<sub>D</sub></span><em>${sci(r[F.reD])}</em>`;
    tip.hidden = false;
    const hb = host.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
    let left = cx + 14, topY = cy - th - 10;
    if (left + tw > hb.width) left = cx - tw - 14;
    if (topY < 0) topY = cy + 14;
    tip.style.left = Math.max(0, left) + "px"; tip.style.top = topY + "px";
  }

  function pick(ev) {
    const b = host.getBoundingClientRect(), x = ev.clientX - b.left, y = ev.clientY - b.top;
    let best = null, bd = 16 * 16;
    for (const p of pts) { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; best = p; } }
    if ((best && best.r) !== hover) { hover = best && best.r; draw(); }
    if (best) showTip(best, best.x, best.y); else tip.hidden = true;
  }
  host.addEventListener("pointermove", pick);
  host.addEventListener("pointerdown", pick);
  host.addEventListener("pointerleave", () => { hover = null; tip.hidden = true; draw(); });

  fig.querySelectorAll("[data-x]").forEach(b => b.addEventListener("click", () => { state.x = b.dataset.x; sync(); }));
  fig.querySelectorAll("[data-color]").forEach(b => b.addEventListener("click", () => { state.color = b.dataset.color; sync(); }));
  fig.querySelectorAll("[data-show]").forEach(b => b.addEventListener("click", () => { state.show[b.dataset.show] = !state.show[b.dataset.show]; sync(); }));
  function sync() {
    fig.querySelectorAll("[data-x]").forEach(b => b.setAttribute("aria-pressed", b.dataset.x === state.x));
    fig.querySelectorAll("[data-color]").forEach(b => b.setAttribute("aria-pressed", b.dataset.color === state.color));
    fig.querySelectorAll("[data-show]").forEach(b => b.setAttribute("aria-pressed", state.show[b.dataset.show]));
    hover = null; tip.hidden = true; draw(); fillTable();
  }

  const table = fig.querySelector(".cp-table");
  function fillTable() {
    if (!table.open) return;
    const rows = data.filter(visible).slice().sort((a, b) => a[F.ds] - b[F.ds] || a[F.p] - b[F.p] || a[F.U] - b[F.U] || a[F.tsr] - b[F.tsr]);
    table.querySelector("tbody").innerHTML = rows.map(r => `<tr><td>${["Nov 2025", "Fabian 2024"][r[F.ds]]}</td><td>${r[F.gas] ? "air" : "SF₆"}</td><td>${r[F.p]}</td><td>${r[F.U].toFixed(2)}</td><td>${r[F.tsr].toFixed(1)}</td><td>${r[F.cp].toFixed(3)}</td><td>${r[F.pitch].toFixed(1)}</td><td>${sci(r[F.reC])}</td></tr>`).join("");
  }
  table.addEventListener("toggle", fillTable);

  let rt; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(draw, 60); }).observe(host);
  fetch(fig.dataset.src).then(r => r.json()).then(j => { data = j.rows; sync(); })
    .catch(() => { host.innerHTML = '<p class="cp-err">The data could not be loaded.</p>'; });
})();
