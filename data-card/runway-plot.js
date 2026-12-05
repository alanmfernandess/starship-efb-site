export function createRunwayPlot(root) {
  const get = (id) => root.querySelector("#" + id);
  const panel = get("rwy-schematic");
  const status = get("rwy-plot-status");
  const progress = get("rwy-plot-progress");
  const svg = get("rwy-plot-graphic");
  const sweep = get("rwy-sweep-rect");
  const scan = get("rwy-scan-line");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const phases = {
    takeoff: { available: "tora", required: "tofl", margin: "margin", runway: "runway", airport: "origin",
      availableLabel: "TORA", requiredLabel: "TOFL", marginLabel: "TORA − TOFL" },
    landing: { available: "ldg-lda-result", required: "ldg-distance", margin: "ldg-margin", runway: "ldg-runway", airport: "destination",
      availableLabel: "LDA", requiredLabel: "LDG DIST", marginLabel: "RWY MARGIN" }
  };
  let phase;
  let signature;
  let timer = null;
  let ready = false;

  function setX(id, values) {
    for (const [attr, value] of Object.entries(values)) get(id).setAttribute(attr, value + "%");
  }

  function finish() {
    clearInterval(timer);
    timer = null;
    sweep.setAttribute("width", "100%");
    scan.setAttribute("opacity", "0");
    status.value = ready ? "DISTANCE SCHEMATIC" : "DATA REQUIRED";
    progress.textContent = "";
    svg.removeAttribute("aria-busy");
  }

  function animate() {
    finish();
    if (!ready || motion.matches) return;
    status.value = "LOADING: PLEASE WAIT";
    svg.setAttribute("aria-busy", "true");
    const frameCount = 24;
    const frameDelayMs = 200;
    let frame = 0;
    function drawFrame() {
      const percent = Math.round((frame / frameCount) * 100);
      sweep.setAttribute("width", percent + "%");
      setX("rwy-scan-line", {x1: percent, x2: percent});
      scan.setAttribute("opacity", "0.65");
      progress.textContent = percent + "%";
      if (frame++ === frameCount) finish();
    }
    drawFrame();
    timer = setInterval(drawFrame, frameDelayMs);
  }

  function measure(id) {
    const el = get(id);
    const raw = (el.value ?? el.textContent).trim().replace(/−/g, "-").replace(/,/g, "");
    return /^[-+]?\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : null;
  }

  function render(runwayCourses) {
    const current = root.querySelector('.phase-control[aria-pressed="true"]')?.dataset.phase;
    const config = phases[current];
    panel.hidden = !config;
    if (!config) { finish(); phase = current; return; }
    const unit = get("length-unit").value;
    const designator = get(config.runway).value.trim().toUpperCase();
    const airport = get(config.airport).value.trim().toUpperCase();
    const courses = runwayCourses?.[current];
    const matching = courses?.airport === airport && courses.active === designator ? courses : null;
    const available = measure(config.available);
    const required = measure(config.required);
    const margin = measure(config.margin);
    const updated = JSON.stringify([current, unit, designator, available, required, margin, matching]);
    if (updated === signature && current === phase) return;
    const startDraw = current !== phase || !ready;
    signature = updated;
    phase = current;
    ready = available > 0 && required > 0;
    const max = Math.max(available || 0, required || 0, 1);
    const end = (value) => 3 + 94 * value / max;
    const availableEnd = end(available || 0);
    const requiredEnd = end(required || 0);
    get("rwy-available").toggleAttribute("hidden", !(available > 0));
    get("rwy-required").toggleAttribute("hidden", !ready);
    setX("rwy-outline", { width: availableEnd - 3 });
    setX("rwy-centerline", { x2: availableEnd });
    setX("rwy-end-cap", { x1: availableEnd, x2: availableEnd });
    setX("rwy-required-line", { x2: requiredEnd });
    setX("rwy-required-cap", { x1: requiredEnd, x2: requiredEnd });
    setX("rwy-projection", { x1: requiredEnd, x2: requiredEnd });
    setX("rwy-overrun-line", { x1: Math.min(availableEnd, requiredEnd), x2: requiredEnd });
    get("rwy-overrun-line").toggleAttribute("hidden", !ready || required <= available);
    get("rwy-plot-id").value = "RWY " + (designator || "—");
    const formatCourse = (course) => course == null ? "—" :
      String(Math.round(course) % 360 || 360).padStart(3, "0") + "°M";
    const activeCourse = formatCourse(matching?.course);
    const reciprocalCourse = formatCourse(matching?.oppositeCourse);
    get("rwy-active-designator").textContent = matching?.active ?? (designator || "—");
    get("rwy-reciprocal-designator").textContent = matching?.opposite ?? "—";
    get("rwy-active-course").value = activeCourse;
    get("rwy-reciprocal-course").value = reciprocalCourse + (matching?.inferred ? "*" : "");
    function display(value, signed = false) {
      if (value === null) return "—";
      return (signed && value > 0 ? "+" : "") + value + " " + unit;
    }
    get("rwy-available-label").textContent = config.availableLabel;
    get("rwy-required-label").textContent = config.requiredLabel;
    get("rwy-margin-label").textContent = config.marginLabel;
    get("rwy-available-value").value = display(available);
    get("rwy-required-value").value = display(required);
    get("rwy-margin-value").value = display(margin, true);
    get("rwy-margin-value").toggleAttribute("data-shortfall", margin < 0);
    get("rwy-plot-description").textContent = `Runway ${designator}. Magnetic course ${activeCourse}. Opposite magnetic course ${reciprocalCourse}${matching?.inferred ? " (derived reciprocal)" : ""}. ${config.availableLabel} ${display(available)}. ${config.requiredLabel} ${display(required)}. ${config.marginLabel} ${display(margin, true)}.`;
    if (startDraw && ready) {
      animate();
    } else finish();
  }

  motion.addEventListener("change", finish);
  return { render };
}
