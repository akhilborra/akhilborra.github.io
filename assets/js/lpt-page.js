// LPT project page (projects/field-lpt.html): "Reset view" for the 3D setup model.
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
})();
