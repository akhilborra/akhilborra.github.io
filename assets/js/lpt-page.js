// LPT project page (projects/field-lpt.html): "Reset view" for the 3D setup model, and the section nav
// highlighting the section currently on screen.
(() => {
  // Reset view: back to the shared start view (behind the turbine, to its right, ~30 deg up)
  const mv = document.getElementById("lpt-model");
  const reset = document.querySelector("[data-reset-view]");
  if (mv && reset) reset.addEventListener("click", () => {
    if (typeof mv.resetTurntableRotation === "function") mv.resetTurntableRotation(0);
    mv.cameraTarget = "0m 14m 2m";
    mv.fieldOfView = "40deg";
    mv.cameraOrbit = "-54.5deg 60deg 48m";
    if (typeof mv.jumpCameraToGoal === "function") mv.jumpCameraToGoal();
  });

  // Section nav: mark the link of the last section whose heading has passed the top quarter of the window
  const links = [...document.querySelectorAll(".sec-nav a[href^='#']")];
  const secs = links.map(a => document.getElementById(a.getAttribute("href").slice(1))).filter(Boolean);
  if (!secs.length) return;
  let queued = false, last = -2;
  const update = () => {
    queued = false;
    const y = window.innerHeight * 0.25;
    let cur = -1;
    secs.forEach((s, i) => { if (s.getBoundingClientRect().top <= y) cur = i; });
    if (cur === last) return;
    last = cur;
    links.forEach(a => a.removeAttribute("aria-current"));
    if (cur >= 0) {
      links[cur].setAttribute("aria-current", "true");
      const nav = links[cur].parentElement;
      if (nav.scrollWidth > nav.clientWidth) nav.scrollTo({ left: links[cur].offsetLeft - 16, behavior: "smooth" });
    }
  };
  addEventListener("scroll", () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener("resize", update);
  update();
})();
