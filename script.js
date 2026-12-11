// DOM Elements
const solarSlider = document.getElementById("solarPanels");
const windSlider = document.getElementById("windTurbines");
const batterySlider = document.getElementById("batteryKwh");
const loadSlider = document.getElementById("dailyLoad");
const buildingSelect = document.getElementById("buildingType");
const seasonSelect = document.getElementById("seasonSelect");
const edlSelect = document.getElementById("edlHours");

const solarVal = document.getElementById("solarPanelsVal");
const windVal = document.getElementById("windTurbinesVal");
const batteryVal = document.getElementById("batteryKwhVal");
const loadVal = document.getElementById("dailyLoadVal");

const kpiCleanShare = document.getElementById("kpiCleanShare");
const cleanRing = document.getElementById("cleanRing");
const ecoGradeBadge = document.getElementById("ecoGradeBadge");

const kpiCo2Saved = document.getElementById("kpiCo2Saved");
const kpiTreesEq = document.getElementById("kpiTreesEq");
const kpiDieselLiters = document.getElementById("kpiDieselLiters");
const kpiDieselKwh = document.getElementById("kpiDieselKwh");
const kpiMoneySaved = document.getElementById("kpiMoneySaved");

const barRenewable = document.getElementById("barRenewable");
const barEdl = document.getElementById("barEdl");
const barDiesel = document.getElementById("barDiesel");
const lblRenewable = document.getElementById("lblRenewable");
const lblEdl = document.getElementById("lblEdl");
const lblDiesel = document.getElementById("lblDiesel");

const sceneStatusText = document.getElementById("sceneStatusText");
const sceneHourBadge = document.getElementById("sceneHourBadge");

const chartCanvas = document.getElementById("powerChart");
const ctx = chartCanvas.getContext("2d");

const sceneCanvas = document.getElementById("houseScene");
const sctx = sceneCanvas.getContext("2d");

// Constants
const PANEL_WATTS = 0.45;
const TURBINE_KW = 1.5;
const CO2_DIESEL = 0.82;
const CO2_EDL = 0.65;
const DIESEL_LITERS_PER_KWH = 0.30;
const DIESEL_COST_PER_KWH = 0.38;
const TREE_CO2_PER_YEAR = 21;

const LOAD_PROFILE = [
  0.025, 0.020, 0.018, 0.018, 0.020, 0.028,
  0.042, 0.052, 0.048, 0.038, 0.035, 0.038,
  0.042, 0.045, 0.042, 0.040, 0.045, 0.058,
  0.072, 0.078, 0.072, 0.058, 0.040, 0.026
];

const SOLAR_CURVE = [
  0.00, 0.00, 0.00, 0.00, 0.00, 0.00,
  0.08, 0.26, 0.50, 0.74, 0.91, 1.00,
  0.98, 0.88, 0.70, 0.46, 0.22, 0.05,
  0.00, 0.00, 0.00, 0.00, 0.00, 0.00
];

const SEASON_CONFIG = {
  summer: { solarDerate: 0.88, windFactor: 0.16 },
  spring: { solarDerate: 0.74, windFactor: 0.22 },
  winter: { solarDerate: 0.46, windFactor: 0.32 }
};

let latestHourlyData = [];
let hoveredHour = null;
let animTick = 0;

function syncLoadSliderRange() {
  if (!buildingSelect || !loadSlider) return;
  const isBuilding = buildingSelect.value === "building";
  loadSlider.min = isBuilding ? "20" : "6";
  loadSlider.max = isBuilding ? "120" : "40";

  let val = Number(loadSlider.value);
  if (isBuilding && val < 20) val = 55;
  if (!isBuilding && val > 40) val = 32;
  loadSlider.value = String(val);
}

function runSimulation() {
  syncLoadSliderRange();

  const panels = Number(solarSlider.value);
  const turbines = Number(windSlider.value);
  const batteryCap = Number(batterySlider.value);
  const dailyLoad = Number(loadSlider.value);
  const season = seasonSelect.value;
  const edlHours = Number(edlSelect.value);

  const solarKw = panels * PANEL_WATTS;
  const windKw = turbines * TURBINE_KW;

  solarVal.textContent = `${panels} Panels • ${solarKw.toFixed(1)} kW`;
  windVal.textContent = `${turbines} Turbines • ${windKw.toFixed(1)} kW`;
  batteryVal.textContent = `${batteryCap} kWh`;
  loadVal.textContent = `${dailyLoad} kWh / day`;

  const { solarDerate, windFactor } = SEASON_CONFIG[season];

  const edlActiveHours = new Set();
  if (edlHours >= 4) [2, 3, 14, 15].forEach(h => edlActiveHours.add(h));
  if (edlHours >= 8) [8, 9, 20, 21].forEach(h => edlActiveHours.add(h));

  const minReserve = batteryCap * 0.20;
  let batterySoc = batteryCap * 0.50;

  let totalRenewableUsed = 0;
  let totalEdlUsed = 0;
  let totalDieselUsed = 0;

  latestHourlyData = [];

  for (let hour = 0; hour < 24; hour++) {
    const demand = dailyLoad * LOAD_PROFILE[hour];
    const solarGen = solarKw * SOLAR_CURVE[hour] * solarDerate;
    const windDiurnal = 0.85 + 0.3 * Math.sin(((hour - 10) / 24) * Math.PI * 2);
    const windGen = windKw * windFactor * windDiurnal;
    const renewableGen = solarGen + windGen;

    let net = renewableGen - demand;
    let renewableDirect = Math.min(renewableGen, demand);
    let batteryDischarge = 0;
    let edlSupply = 0;
    let dieselSupply = 0;

    if (net >= 0) {
      if (batteryCap > 0 && batterySoc < batteryCap) {
        const space = batteryCap - batterySoc;
        batterySoc += Math.min(space, net * 0.90);
      }
    } else {
      let deficit = Math.abs(net);
      if (batteryCap > 0 && batterySoc > minReserve) {
        const available = (batterySoc - minReserve) * 0.95;
        batteryDischarge = Math.min(deficit, available);
        batterySoc -= batteryDischarge / 0.95;
        deficit -= batteryDischarge;
      }
      if (deficit > 0 && edlActiveHours.has(hour)) {
        edlSupply = deficit;
        deficit = 0;
      }
      if (deficit > 0) {
        dieselSupply = deficit;
      }
    }

    totalRenewableUsed += renewableDirect + batteryDischarge;
    totalEdlUsed += edlSupply;
    totalDieselUsed += dieselSupply;

    latestHourlyData.push({
      hour,
      demand,
      renewableGen,
      dieselSupply,
      edlSupply,
      socPercent: batteryCap > 0 ? (batterySoc / batteryCap) * 100 : 0
    });
  }

  const cleanPct = Math.min(100, (totalRenewableUsed / dailyLoad) * 100);
  const edlPct = (totalEdlUsed / dailyLoad) * 100;
  const dieselPct = (totalDieselUsed / dailyLoad) * 100;

  // Circular Gauge Update
  const circumference = 402.12;
  const offset = circumference - (cleanPct / 100) * circumference;
  cleanRing.style.strokeDashoffset = offset;
  kpiCleanShare.textContent = `${Math.round(cleanPct)}%`;

  if (cleanPct >= 80) {
    cleanRing.style.stroke = "#10b981";
    ecoGradeBadge.textContent = "Grade A+ • Eco Champion";
    ecoGradeBadge.style.color = "#6ee7b7";
  } else if (cleanPct >= 45) {
    cleanRing.style.stroke = "#38bdf8";
    ecoGradeBadge.textContent = "Grade B • Smart Hybrid";
    ecoGradeBadge.style.color = "#7dd3fc";
  } else {
    cleanRing.style.stroke = "#f59e0b";
    ecoGradeBadge.textContent = "Grade D • High Emissions";
    ecoGradeBadge.style.color = "#fcd34d";
  }

  // CO2 & Savings
  const baselineDieselKwh = dailyLoad * ((24 - edlHours) / 24);
  const baselineEdlKwh = dailyLoad - baselineDieselKwh;
  const baselineCo2Daily = baselineDieselKwh * CO2_DIESEL + baselineEdlKwh * CO2_EDL;
  const actualCo2Daily = totalDieselUsed * CO2_DIESEL + totalEdlUsed * CO2_EDL;
  const annualCo2Saved = Math.round(Math.max(0, baselineCo2Daily - actualCo2Daily) * 365);

  const dieselLitersDaily = totalDieselUsed * DIESEL_LITERS_PER_KWH;
  const dieselAvoidedDaily = Math.max(0, baselineDieselKwh - totalDieselUsed);
  const annualDollarSaved = Math.round(dieselAvoidedDaily * DIESEL_COST_PER_KWH * 365);

  kpiCo2Saved.textContent = `${annualCo2Saved.toLocaleString()} kg`;
  kpiTreesEq.textContent = `Equal to ${Math.round(annualCo2Saved / TREE_CO2_PER_YEAR)} trees planted`;
  kpiDieselLiters.textContent = `${dieselLitersDaily.toFixed(1)} L / day`;
  kpiDieselKwh.textContent = `${totalDieselUsed.toFixed(1)} kWh generator backup`;
  kpiMoneySaved.textContent = `$${annualDollarSaved.toLocaleString()}`;

  // Stacked Bar
  barRenewable.style.width = `${cleanPct}%`;
  barEdl.style.width = `${edlPct}%`;
  barDiesel.style.width = `${dieselPct}%`;

  lblRenewable.textContent = `☀️ Renewables: ${Math.round(cleanPct)}%`;
  lblEdl.textContent = `🔌 Public Grid: ${Math.round(edlPct)}%`;
  lblDiesel.textContent = `🏭 Diesel: ${Math.round(dieselPct)}%`;

  drawChart();
}

// Interactive 24-Hour Graph
function drawChart() {
  const w = chartCanvas.width;
  const h = chartCanvas.height;
  const pad = { top: 22, right: 48, bottom: 32, left: 46 };
  const plotW = w - pad.left - pad.right;
  const plotH = h - pad.top - pad.bottom;

  ctx.clearRect(0, 0, w, h);

  const maxKw = Math.max(4, ...latestHourlyData.map(d => Math.max(d.demand, d.renewableGen, d.dieselSupply)));
  const yMax = Math.ceil(maxKw);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
  ctx.fillStyle = "#94a3b8";
  ctx.font = "11px 'JetBrains Mono', monospace";

  for (let i = 0; i <= 4; i++) {
    const y = pad.top + (plotH / 4) * i;
    const kwVal = (yMax * (1 - i / 4)).toFixed(1);
    const pctVal = Math.round(100 * (1 - i / 4));

    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(w - pad.right, y);
    ctx.stroke();

    ctx.textAlign = "right";
    ctx.fillText(`${kwVal}kW`, pad.left - 8, y + 4);
    ctx.textAlign = "left";
    ctx.fillText(`${pctVal}%`, w - pad.right + 8, y + 4);
  }

  ctx.textAlign = "center";
  for (let hr = 0; hr < 24; hr += 3) {
    const x = pad.left + (hr / 23) * plotW;
    ctx.fillText(`${String(hr).padStart(2, "0")}:00`, x, h - 10);
  }

  const getX = hr => pad.left + (hr / 23) * plotW;
  const getYKw = val => pad.top + plotH - (val / yMax) * plotH;
  const getYPct = pct => pad.top + plotH - (pct / 100) * plotH;

  const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + plotH);
  grad.addColorStop(0, "rgba(16, 185, 129, 0.32)");
  grad.addColorStop(1, "rgba(16, 185, 129, 0.0)");

  ctx.beginPath();
  ctx.moveTo(getX(0), getYKw(0));
  latestHourlyData.forEach(d => ctx.lineTo(getX(d.hour), getYKw(d.renewableGen)));
  ctx.lineTo(getX(23), getYKw(0));
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  function drawLine(accessor, color, dashed = false) {
    ctx.beginPath();
    ctx.setLineDash(dashed ? [5, 5] : []);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    latestHourlyData.forEach((d, idx) => {
      const x = getX(d.hour);
      const y = accessor(d);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }

  drawLine(d => getYKw(d.renewableGen), "#10b981");
  drawLine(d => getYKw(d.demand), "#3b82f6");
  drawLine(d => getYKw(d.dieselSupply), "#ef4444");
  drawLine(d => getYPct(d.socPercent), "#a855f7", true);

  if (hoveredHour !== null && latestHourlyData[hoveredHour]) {
    const d = latestHourlyData[hoveredHour];
    const hx = getX(d.hour);

    ctx.beginPath();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.4)";
    ctx.lineWidth = 1.5;
    ctx.moveTo(hx, pad.top);
    ctx.lineTo(hx, pad.top + plotH);
    ctx.stroke();

    [
      { y: getYKw(d.renewableGen), c: "#10b981" },
      { y: getYKw(d.demand), c: "#3b82f6" },
      { y: getYPct(d.socPercent), c: "#a855f7" }
    ].forEach(pt => {
      ctx.beginPath();
      ctx.arc(hx, pt.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = pt.c;
      ctx.fill();
    });
  }
}

// Live Animated 2D Eco-House / Villa / Building Scene
function renderHouseScene() {
  animTick += 0.04;
  const w = sceneCanvas.width;
  const h = sceneCanvas.height;
  sctx.clearRect(0, 0, w, h);

  const panels = Number(solarSlider.value);
  const turbines = Number(windSlider.value);
  const batteryCap = Number(batterySlider.value);
  const dailyLoad = Number(loadSlider.value);
  const season = seasonSelect.value;
  const isBuilding = buildingSelect && buildingSelect.value === "building";

  const activeHr = hoveredHour !== null ? hoveredHour : 12;
  const hourData = latestHourlyData[activeHr] || { renewableGen: 0, dieselSupply: 0, socPercent: 50 };
  const isNight = activeHr < 6 || activeHr >= 19;

  sceneHourBadge.textContent = `${String(activeHr).padStart(2, "0")}:00`;
  if (hourData.dieselSupply > 0.05) {
    sceneStatusText.textContent = "⚠️ Diesel generator running to cover power deficit";
  } else if (hourData.renewableGen > 0.2) {
    sceneStatusText.textContent = "☀️ Clean solar/wind energy powering the property";
  } else {
    sceneStatusText.textContent = "🔋 Battery storage supplying quiet evening power";
  }

  // Sky Gradient
  const skyGrad = sctx.createLinearGradient(0, 0, 0, h);
  if (isNight) {
    skyGrad.addColorStop(0, "#050a18");
    skyGrad.addColorStop(1, "#13223f");
  } else if (season === "winter") {
    skyGrad.addColorStop(0, "#1e293b");
    skyGrad.addColorStop(1, "#475569");
  } else {
    skyGrad.addColorStop(0, "#0284c7");
    skyGrad.addColorStop(1, "#38bdf8");
  }
  sctx.fillStyle = skyGrad;
  sctx.fillRect(0, 0, w, h);

  // Sun, Winter Pale Sun + Clouds, or Moon
  if (isNight) {
    sctx.fillStyle = "#f8fafc";
    sctx.beginPath();
    sctx.arc(72, 42, 15, 0, Math.PI * 2);
    sctx.fill();
  } else if (season === "winter") {
    const winterGlow = sctx.createRadialGradient(72, 42, 3, 72, 42, 26);
    winterGlow.addColorStop(0, "rgba(254, 249, 195, 0.45)");
    winterGlow.addColorStop(1, "rgba(226, 232, 240, 0)");
    sctx.fillStyle = winterGlow;
    sctx.beginPath();
    sctx.arc(72, 42, 26, 0, Math.PI * 2);
    sctx.fill();

    sctx.fillStyle = "rgba(254, 249, 195, 0.55)";
    sctx.beginPath();
    sctx.arc(72, 42, 12, 0, Math.PI * 2);
    sctx.fill();

    const drawCloud = (cx, cy, scale) => {
      sctx.save();
      sctx.fillStyle = "rgba(226, 232, 240, 0.65)";
      sctx.beginPath();
      sctx.arc(cx, cy, 11 * scale, Math.PI * 0.5, Math.PI * 1.5);
      sctx.arc(cx + 14 * scale, cy - 5 * scale, 14 * scale, Math.PI, Math.PI * 2);
      sctx.arc(cx + 28 * scale, cy, 11 * scale, Math.PI * 1.5, Math.PI * 0.5);
      sctx.closePath();
      sctx.fill();
      sctx.restore();
    };
    const span = w + 120;
    const drift1 = ((animTick * 5) % span) - 60;
    const drift2 = ((animTick * 3.5 + 240) % span) - 60;
    drawCloud(drift1, 46, 1.0);
    drawCloud(drift2, 28, 0.85);
  } else {
    const sunGlow = sctx.createRadialGradient(72, 42, 8, 72, 42, 44);
    sunGlow.addColorStop(0, "#fef08a");
    sunGlow.addColorStop(0.5, "rgba(250, 204, 21, 0.45)");
    sunGlow.addColorStop(1, "rgba(250, 204, 21, 0)");
    sctx.fillStyle = sunGlow;
    sctx.beginPath();
    sctx.arc(72, 42, 44, 0, Math.PI * 2);
    sctx.fill();

    sctx.fillStyle = "#fde047";
    sctx.beginPath();
    sctx.arc(72, 42, 17, 0, Math.PI * 2);
    sctx.fill();
  }

  // Rolling Hills
  const groundY = 194;
  sctx.fillStyle = isNight ? "#064e3b" : season === "winter" ? "#047857" : "#059669";
  sctx.beginPath();
  sctx.moveTo(0, 182);
  sctx.quadraticCurveTo(180, 154, 360, 182);
  sctx.quadraticCurveTo(475, 196, w, 176);
  sctx.lineTo(w, h);
  sctx.lineTo(0, h);
  sctx.fill();

  // Wind Turbines on Right Hill
  for (let t = 0; t < turbines; t++) {
    const tx = 472 + t * 22;
    const ty = 180;
    sctx.strokeStyle = "#e2e8f0";
    sctx.lineWidth = 3;
    sctx.beginPath();
    sctx.moveTo(tx, ty);
    sctx.lineTo(tx, ty - 48);
    sctx.stroke();

    sctx.save();
    sctx.translate(tx, ty - 48);
    sctx.rotate(animTick * (season === "winter" ? 2.0 : 1.4) + t);
    sctx.strokeStyle = "#ffffff";
    sctx.lineWidth = 2.2;
    for (let b = 0; b < 3; b++) {
      sctx.rotate((Math.PI * 2) / 3);
      sctx.beginPath();
      sctx.moveTo(0, 0);
      sctx.lineTo(0, -18);
      sctx.stroke();
    }
    sctx.restore();
  }

  const centerX = 250;
  const winColor = isNight ? "#fde047" : "#fef08a";

  // Mode Tag in Top-Right of Canvas
  sctx.font = "bold 11px 'JetBrains Mono', monospace";
  sctx.textAlign = "right";
  sctx.fillStyle = "rgba(255, 255, 255, 0.85)";
  const modeLabel = isBuilding
    ? "MODE: APARTMENT BUILDING"
    : dailyLoad >= 28
      ? "MODE: 2-STORY VILLA"
      : "MODE: HOUSE";
  sctx.fillText(modeLabel, w - 14, 22);

  if (isBuilding) {
    // Multi-Story Apartment Building
    const ratio = Math.max(0, Math.min(1, (dailyLoad - 20) / (120 - 20)));
    const bWidth = 140 + ratio * 46;
    const bHeight = 88 + ratio * 46;
    const bx = centerX - bWidth / 2;
    const by = groundY - bHeight;

    sctx.fillStyle = "#e2e8f0";
    sctx.fillRect(bx, by, bWidth, bHeight);

    // Side Shading Strip
    sctx.fillStyle = "#cbd5e1";
    sctx.fillRect(bx + bWidth - 14, by, 14, bHeight);

    // Roof Parapet
    sctx.fillStyle = "#1e293b";
    sctx.fillRect(bx - 4, by - 7, bWidth + 8, 7);

    // Solar Panels on Flat Building Roof
    const visiblePanels = Math.min(7, Math.ceil(panels / 3));
    for (let p = 0; p < visiblePanels; p++) {
      const px = bx + 10 + p * ((bWidth - 28) / Math.max(1, visiblePanels));
      sctx.fillStyle = "#2563eb";
      sctx.strokeStyle = "#93c5fd";
      sctx.lineWidth = 1;
      sctx.fillRect(px, by - 14, 12, 6);
      sctx.strokeRect(px, by - 14, 12, 6);
    }

    // Window Grid Across Floors
    const cols = 4;
    const rows = ratio > 0.45 ? 3 : 2;
    const padX = 12;
    const padTop = 10;
    const cellW = (bWidth - padX * 2) / cols;
    const cellH = (bHeight - 28) / rows;
    const ww = Math.max(10, cellW * 0.52);
    const wh = Math.max(8, cellH * 0.55);

    sctx.fillStyle = winColor;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wx = bx + padX + c * cellW + (cellW - ww) / 2;
        const wy = by + padTop + r * cellH;
        sctx.fillRect(wx, wy, ww, wh);
      }
    }

    // Main Lobby Entrance
    sctx.fillStyle = "#334155";
    sctx.fillRect(centerX - 10, groundY - 20, 20, 20);

    // Battery & Generator beside Building
    if (batteryCap > 0) {
      const batX = bx - 34;
      const batY = groundY - 38;
      sctx.fillStyle = "#0f172a";
      sctx.strokeStyle = "#a855f7";
      sctx.lineWidth = 2;
      sctx.fillRect(batX, batY, 24, 38);
      sctx.strokeRect(batX, batY, 24, 38);
      const fillH = Math.max(4, (hourData.socPercent / 100) * 30);
      sctx.fillStyle = "#10b981";
      sctx.fillRect(batX + 4, batY + 34 - fillH, 16, fillH);
    }

    if (hourData.dieselSupply > 0.05) {
      const gx = bx + bWidth + 10;
      const gy = groundY - 26;
      sctx.fillStyle = "#dc2626";
      sctx.fillRect(gx, gy, 28, 26);
      const puffY = gy - 8 - ((animTick * 12) % 24);
      sctx.fillStyle = "rgba(148, 163, 184, 0.65)";
      sctx.beginPath();
      sctx.arc(gx + 14, puffY, 7, 0, Math.PI * 2);
      sctx.fill();
    }
  } else {
    // House -> 2-Story Villa Transition (Villa at >= 28 kWh/day)
    const isVilla = dailyLoad >= 28;
    const loadRatio = Math.max(0, Math.min(1, (dailyLoad - 6) / (40 - 6)));
    const houseScale = isVilla ? 1.18 + ((dailyLoad - 28) / 12) * 0.16 : 0.78 + loadRatio * 0.32;

    const houseW = (isVilla ? 156 : 132) * houseScale;
    const houseH = (isVilla ? 98 : 60) * houseScale;
    const scaledRoofH = (isVilla ? 22 : 34) * houseScale;

    const hx = centerX - houseW / 2;
    const hy = groundY - houseH;
    const peakX = hx + houseW / 2;
    const peakY = hy - scaledRoofH;
    const leftEaveX = hx - 10 * houseScale;
    const rightEaveX = hx + houseW + 10 * houseScale;

    // Walls
    sctx.fillStyle = isVilla ? "#f8fafc" : "#f1f5f9";
    sctx.fillRect(hx, hy, houseW, houseH);

    // Villa 2nd-Floor Divider Band & Balcony Rail
    if (isVilla) {
      const midY = hy + houseH * 0.48;
      sctx.fillStyle = "#334155";
      sctx.fillRect(hx - 4 * houseScale, midY, houseW + 8 * houseScale, 4 * houseScale);

      // Balcony railing along upper front
      const balX = hx + houseW * 0.10;
      const balW = houseW * 0.80;
      const balY = midY - 12 * houseScale;
      sctx.strokeStyle = "#64748b";
      sctx.lineWidth = 1.6;
      sctx.strokeRect(balX, balY, balW, 12 * houseScale);

      // Vertical balcony balusters
      const posts = 7;
      for (let i = 1; i < posts; i++) {
        const px = balX + (balW / posts) * i;
        sctx.beginPath();
        sctx.moveTo(px, balY);
        sctx.lineTo(px, balY + 12 * houseScale);
        sctx.stroke();
      }
    }

    // Roof
    sctx.fillStyle = isVilla ? "#0f172a" : "#1e293b";
    sctx.beginPath();
    sctx.moveTo(leftEaveX, hy);
    sctx.lineTo(peakX, peakY);
    sctx.lineTo(rightEaveX, hy);
    sctx.closePath();
    sctx.fill();

    // Solar Panels aligned along left roof slope
    const visiblePanels = Math.min(5, Math.ceil(panels / 5));
    if (visiblePanels > 0) {
      const slopeAngle = Math.atan2(hy - peakY, peakX - leftEaveX);
      for (let p = 0; p < visiblePanels; p++) {
        const tPos = 0.22 + p * 0.14;
        const sx = leftEaveX + (peakX - leftEaveX) * tPos;
        const sy = hy + (peakY - hy) * tPos;

        sctx.save();
        sctx.translate(sx, sy - 2 * houseScale);
        sctx.rotate(-slopeAngle);
        const pw = 11 * houseScale;
        const ph = 7 * houseScale;
        sctx.fillStyle = "#2563eb";
        sctx.strokeStyle = "#93c5fd";
        sctx.lineWidth = 1;
        sctx.fillRect(-pw / 2, -ph / 2, pw, ph);
        sctx.strokeRect(-pw / 2, -ph / 2, pw, ph);
        sctx.restore();
      }
    }

    // Windows (1 floor for house, 2 floors for villa)
    const winW = 19 * houseScale;
    const winH = 15 * houseScale;
    sctx.fillStyle = winColor;

    const floorsY = isVilla
      ? [hy + houseH * 0.12, hy + houseH * 0.58]
      : [hy + houseH * 0.26];

    floorsY.forEach(fy => {
      sctx.fillRect(hx + houseW * 0.14, fy, winW, winH);
      sctx.fillRect(hx + houseW * 0.86 - winW, fy, winW, winH);
      if (isVilla || loadRatio > 0.55) {
        sctx.fillRect(centerX - winW / 2, fy, winW, winH);
      }
    });

    // Front Door on Ground Floor
    const doorW = 17 * houseScale;
    const doorH = (isVilla ? 30 : 32) * houseScale;
    sctx.fillStyle = "#334155";
    sctx.fillRect(centerX - doorW / 2, groundY - doorH, doorW, doorH);

    // Battery Storage Box beside House/Villa
    if (batteryCap > 0) {
      const bx = hx - 34;
      const by = groundY - 36;
      sctx.fillStyle = "#0f172a";
      sctx.strokeStyle = "#a855f7";
      sctx.lineWidth = 2;
      sctx.fillRect(bx, by, 24, 36);
      sctx.strokeRect(bx, by, 24, 36);

      const fillH = Math.max(4, (hourData.socPercent / 100) * 28);
      sctx.fillStyle = "#10b981";
      sctx.fillRect(bx + 4, by + 32 - fillH, 16, fillH);
    }

    // Diesel Generator & Smoke Puff if Active
    if (hourData.dieselSupply > 0.05) {
      const gx = hx + houseW + 12;
      const gy = groundY - 26;
      sctx.fillStyle = "#dc2626";
      sctx.fillRect(gx, gy, 28, 26);

      const puffY = gy - 8 - ((animTick * 12) % 24);
      sctx.fillStyle = "rgba(148, 163, 184, 0.65)";
      sctx.beginPath();
      sctx.arc(gx + 14, puffY, 7, 0, Math.PI * 2);
      sctx.fill();
    }
  }

  requestAnimationFrame(renderHouseScene);
}

// Hover Interaction on Graph
chartCanvas.addEventListener("mousemove", e => {
  const rect = chartCanvas.getBoundingClientRect();
  const scaleX = chartCanvas.width / rect.width;
  const mouseX = (e.clientX - rect.left) * scaleX;
  const padLeft = 46;
  const plotW = chartCanvas.width - 46 - 48;
  const hr = Math.round(((mouseX - padLeft) / plotW) * 23);

  if (hr >= 0 && hr <= 23) {
    hoveredHour = hr;
    drawChart();
  }
});

chartCanvas.addEventListener("mouseleave", () => {
  hoveredHour = null;
  drawChart();
});

// Scenario Preset Cards
document.querySelectorAll(".scenario-card").forEach(card => {
  card.addEventListener("click", () => {
    document.querySelectorAll(".scenario-card").forEach(c => c.classList.remove("active"));
    card.classList.add("active");

    const type = card.dataset.preset;
    if (type === "diesel") {
      solarSlider.value = "0";
      windSlider.value = "0";
      batterySlider.value = "0";
      loadSlider.value = "20";
      edlSelect.value = "4";
    } else if (type === "hybrid") {
      solarSlider.value = "8";
      windSlider.value = "0";
      batterySlider.value = "10";
      loadSlider.value = "18";
      edlSelect.value = "4";
    } else if (type === "offgrid") {
      solarSlider.value = "16";
      windSlider.value = "2";
      batterySlider.value = "24";
      loadSlider.value = "16";
      edlSelect.value = "4";
    }
    runSimulation();
  });
});

[solarSlider, windSlider, batterySlider, loadSlider, buildingSelect, seasonSelect, edlSelect].forEach(el => {
  if (!el) return;
  el.addEventListener("input", runSimulation);
  el.addEventListener("change", runSimulation);
});

// Start App
runSimulation();
renderHouseScene();
