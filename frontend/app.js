const apiUrl = "/api/farms/dashboard";
const farmGrid = document.querySelector("#farm-grid");
const summary = document.querySelector("#summary");
const message = document.querySelector("#message");
const updatedAt = document.querySelector("#updated-at");
const farmCount = document.querySelector("#farm-count");
const refreshButton = document.querySelector("#refresh-button");
const farmForm = document.querySelector("#farm-form");
const farmFormMessage = document.querySelector("#farm-form-message");
const farmSearch = document.querySelector("#farm-search");
const farmPicker = document.querySelector("#farm-picker");
let currentFarms = [];
let selectedFarmId = "";

const metricDefinitions = [
  ["Temperature", "temperature"],
  ["Humidity", "humidity"],
  ["Rainfall", "rainfall"],
  ["Soil moisture · 0–1 cm", "soilMoisture0To1cm"],
  ["Soil temperature", "soilTemperature"],
  ["ET₀", "evapotranspiration"],
  ["Wind speed", "windSpeed"]
];
const historyMetrics = {
  soilMoisture0To1cm: "Soil moisture · 0–1 cm",
  rainfall: "Rainfall",
  temperature: "Temperature"
};
const cropCatalog = {
  wheat: {
    label: "Wheat",
    stages: [
      ["establishment", "Establishment"],
      ["crown_root_initiation", "Crown root initiation", true],
      ["tillering", "Tillering"],
      ["shooting", "Shooting / jointing", true],
      ["earing", "Earing", true],
      ["grain_filling", "Grain filling"]
    ]
  },
  maize: {
    label: "Maize",
    stages: [
      ["establishment", "Establishment"],
      ["vegetative", "Vegetative growth"],
      ["tasseling", "Tasseling", true],
      ["silking", "Silking", true],
      ["grain_filling", "Grain filling"]
    ]
  },
  rice: {
    label: "Rice",
    stages: [
      ["establishment", "Establishment"],
      ["tillering", "Tillering"],
      ["primordial_development", "Primordial development", true],
      ["heading", "Heading", true],
      ["flowering", "Flowering", true],
      ["grain_filling", "Grain filling"]
    ]
  }
};
const soilCatalog = {
  sand: "Sand",
  sandy_loam: "Sandy loam",
  loam: "Loam",
  clay_loam: "Clay loam",
  clay: "Clay"
};

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function measurement(reading, key) {
  const item = reading && reading.measurements && reading.measurements[key];
  if (!item || item.value === null || item.value === undefined) return "—";
  return `${item.value} ${item.unit || ""}`.trim();
}

function parseReadingTime(value, sourceTimezone = "GMT") {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const hasOffset = /[zZ]|[+-]\d\d:\d\d$/.test(raw);
  const isIndiaTime = /Asia\/(Kolkata|Calcutta)|^IST$/i.test(sourceTimezone);
  const date = new Date(hasOffset ? raw : `${raw}${isIndiaTime ? "+05:30" : "Z"}`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatIstDateTime(date, options = {}) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", ...options }).format(date);
}

function formatReadingTime(reading, options = {}) {
  const date = parseReadingTime(reading && (reading.observedAt || reading.time), reading && reading.timezone);
  return date ? `${formatIstDateTime(date, options)} IST` : "time unavailable";
}

function readingStatusClass(hasReading) {
  return hasReading ? "status status-ok" : "status status-neutral";
}

function addSelectOptions(select, options, prompt, selectedValue = "") {
  select.replaceChildren();
  const placeholder = element("option", "", prompt);
  placeholder.value = "";
  placeholder.disabled = true;
  placeholder.selected = !selectedValue;
  select.append(placeholder);
  for (const [value, label] of options) {
    const option = element("option", "", label);
    option.value = value;
    option.selected = value === selectedValue;
    select.append(option);
  }
}

function populateProfileSelects(form, profile = {}) {
  const cropSelect = form.elements.crop;
  const stageSelect = form.elements.growthStage;
  const soilSelect = form.elements.soilType;
  addSelectOptions(cropSelect, Object.entries(cropCatalog).map(([key, crop]) => [key, crop.label]), "Choose crop", profile.crop || "");
  const stages = cropCatalog[cropSelect.value]?.stages || [];
  addSelectOptions(stageSelect, stages.map(([key, label]) => [key, label]), "Choose growth stage", profile.growthStage || "");
  addSelectOptions(soilSelect, Object.entries(soilCatalog), "Choose soil type", profile.soilType || "");
  cropSelect.addEventListener("change", () => {
    const nextStages = cropCatalog[cropSelect.value]?.stages || [];
    addSelectOptions(stageSelect, nextStages.map(([key, label]) => [key, label]), "Choose growth stage");
  });
}

function profileText(profile) {
  if (!profile) return "Crop and soil profile not selected";
  const crop = cropCatalog[profile.crop];
  const stage = crop?.stages.find(([key]) => key === profile.growthStage);
  const soil = soilCatalog[profile.soilType];
  if (!crop || !stage || !soil) return "Crop and soil profile not selected";
  return `${crop.label} · ${stage[1]} · ${soil} (selected profile)`;
}

function renderAssessment(farm, container) {
  const profile = farm.profile;
  const crop = profile && cropCatalog[profile.crop];
  const stage = crop?.stages.find(([key]) => key === profile.growthStage);
  if (!crop || !stage || !soilCatalog[profile.soilType]) {
    container.replaceChildren(element("strong", "assessment-title", "Profile required"), element("p", "assessment-copy", "Choose a crop, growth stage, and soil type to show a farm-specific monitoring result."));
    return;
  }
  if (!farm.latestReading) {
    container.replaceChildren(element("strong", "assessment-title", "Waiting for a reading"), element("p", "assessment-copy", "The farm profile is saved. A model-derived estimate is needed before showing its recent moisture trend."));
    return;
  }
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const points = (farm.historyReadings || []).map(reading => {
    const timestamp = parseReadingTime(reading.observedAt, reading.timezone)?.getTime();
    const item = reading.measurements?.soilMoisture0To1cm;
    return Number.isFinite(timestamp) && timestamp >= cutoff && item && Number.isFinite(Number(item.value))
      ? { timestamp, value: Number(item.value) }
      : null;
  }).filter(Boolean).sort((a, b) => a.timestamp - b.timestamp);
  if (points.length < 2) {
    container.replaceChildren(element("strong", "assessment-title", "Collecting trend data"), element("p", "assessment-copy", "At least two estimates from the last seven days are needed to compare the shallow soil-moisture trend. No irrigation threshold is applied."));
    return;
  }
  const first = points[0];
  const last = points[points.length - 1];
  const declining = last.value < first.value;
  const sensitive = Boolean(stage[2]);
  const title = declining && sensitive ? "Priority field check" : declining ? "Check recent trend" : sensitive ? "Moisture-sensitive stage" : "Continue monitoring";
  const direction = declining ? "declined" : last.value > first.value ? "increased" : "was unchanged";
  const stageNote = sensitive
    ? `${crop.label} at ${stage[1]} is listed as a moisture-sensitive phase in the MANAGE crop reference.`
    : `${crop.label} at ${stage[1]} is not marked as a listed moisture-sensitive phase in this profile.`;
  const trendNote = `The model-derived 0–1 cm estimate ${direction} from ${first.value.toFixed(3)} to ${last.value.toFixed(3)} m³/m³ across the available seven-day window.`;
  const action = declining
    ? "Check field conditions and moisture deeper in the root zone before deciding whether to irrigate."
    : "Keep monitoring; these shallow estimates do not confirm root-zone water availability.";
  container.replaceChildren(
    element("strong", "assessment-title", title),
    element("p", "assessment-copy", `${stageNote} ${trendNote} ${action}`),
    element("p", "assessment-note", `Soil texture selected: ${soilCatalog[profile.soilType]}. It is stored as farm context; no generic soil-moisture cutoff is assumed.`)
  );
}

function renderSummary(farms) {
  const cards = [
    ["Registered farms", String(farms.length)],
    ["With current readings", String(farms.filter(farm => farm.latestReading).length)]
  ];
  summary.replaceChildren(...cards.map(([label, value]) => {
    const card = element("article", "summary-card");
    card.append(element("div", "summary-label", label), element("p", "summary-value", value));
    return card;
  }));
}

async function deleteFarm(farm, button) {
  const confirmed = window.confirm(`Delete ${farm.name || farm.id} and all of its stored readings? This cannot be undone.`);
  if (!confirmed) return;
  button.disabled = true;
  message.textContent = `Deleting ${farm.name || farm.id}…`;
  try {
    const response = await fetch(`/api/farms/${encodeURIComponent(farm.id)}`, { method: "DELETE", headers: { Accept: "application/json" } });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `Delete failed (${response.status})`);
    await loadDashboard();
    message.textContent = result.warning || `Deleted ${farm.name || farm.id} and ${result.deletedReadings} stored reading${result.deletedReadings === 1 ? "" : "s"}.`;
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

function renderFarmPicker(farms) {
  const search = farmSearch.value.trim().toLocaleLowerCase();
  const matches = farms.filter(farm => `${farm.name || ""} ${farm.id || ""}`.toLocaleLowerCase().includes(search));
  farmPicker.replaceChildren();
  if (!matches.length) {
    const row = element("tr", "farm-picker-empty");
    const cell = element("td", "", farms.length ? "No farms match your search." : "No farms are registered yet.");
    cell.colSpan = 4;
    row.append(cell);
    farmPicker.append(row);
    return;
  }
  for (const farm of matches) {
    const row = element("tr", `farm-table-row${farm.id === selectedFarmId ? " selected" : ""}`);
    row.tabIndex = 0;
    row.setAttribute("aria-selected", String(farm.id === selectedFarmId));
    row.append(
      element("th", "farm-table-name", farm.name || "Unnamed farm"),
      element("td", "farm-table-id", farm.id || "No farm ID"),
      element("td", "farm-table-reading", farm.latestReading ? "Available" : "No reading")
    );
    row.querySelector(".farm-table-name").scope = "row";
    row.addEventListener("click", () => {
      selectedFarmId = farm.id;
      renderFarmPicker(currentFarms);
      renderSelectedFarm();
    });
    row.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        row.click();
      }
    });
    const actionCell = element("td", "farm-table-action");
    const deleteButton = element("button", "button button-danger", "Delete");
    deleteButton.type = "button";
    deleteButton.setAttribute("aria-label", `Delete ${farm.name || farm.id} and its readings`);
    deleteButton.addEventListener("click", event => {
      event.stopPropagation();
      deleteFarm(farm, deleteButton);
    });
    actionCell.append(deleteButton);
    row.append(actionCell);
    farmPicker.append(row);
  }
}

function renderSelectedFarm() {
  const farm = currentFarms.find(item => item.id === selectedFarmId);
  farmGrid.replaceChildren();
  if (!farm) {
    farmCount.textContent = `${currentFarms.length} farms`;
    return;
  }
  farmCount.textContent = `${currentFarms.length} farm${currentFarms.length === 1 ? "" : "s"} available`;
  farmGrid.append(renderFarm(farm));
}

function renderFarm(farm) {
  const card = element("article", "farm-card");
  const head = element("div", "farm-head");
  const identity = element("div");
  identity.append(element("h3", "farm-name", farm.name || "Unnamed farm"));
  identity.append(element("p", "farm-id", farm.id || "No farm ID"));
  head.append(identity, element("span", readingStatusClass(Boolean(farm.latestReading)), farm.latestReading ? "reading available" : "no reading"));
  card.append(head);
  card.append(element("p", "farm-profile", profileText(farm.profile)));

  const editor = element("details", "profile-editor");
  editor.open = !farm.profile;
  editor.append(element("summary", "", farm.profile ? "Edit crop and soil profile" : "Choose crop and soil profile"));
  const profileForm = element("form", "profile-form");
  for (const [labelText, name] of [["Crop", "crop"], ["Growth stage", "growthStage"], ["Soil type", "soilType"]]) {
    const label = element("label", "profile-label", labelText);
    const select = element("select");
    select.name = name;
    select.required = true;
    label.append(select);
    profileForm.append(label);
  }
  populateProfileSelects(profileForm, farm.profile || {});
  const profileSave = element("button", "button button-light", "Save profile");
  profileSave.type = "submit";
  const profileMessage = element("span", "profile-message", "");
  profileMessage.setAttribute("role", "status");
  profileForm.append(profileSave, profileMessage);
  profileForm.addEventListener("submit", async event => {
    event.preventDefault();
    profileSave.disabled = true;
    profileMessage.textContent = "Saving…";
    const values = new FormData(profileForm);
    const nextProfile = {
      crop: String(values.get("crop") || ""),
      growthStage: String(values.get("growthStage") || ""),
      soilType: String(values.get("soilType") || "")
    };
    try {
      const response = await fetch(`/api/farms/${encodeURIComponent(farm.id)}/profile`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(nextProfile)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
      farm.profile = result.profile;
      card.querySelector(".farm-profile").textContent = profileText(farm.profile);
      profileMessage.textContent = "Profile saved.";
      renderAssessment(farm, assessment);
      editor.open = false;
    } catch (error) {
      profileMessage.textContent = error.message;
    } finally {
      profileSave.disabled = false;
    }
  });
  editor.append(profileForm);
  card.append(editor);

  const metrics = element("div", "metric-grid");
  const reading = farm.latestReading;
  for (const [label, key] of metricDefinitions) {
    const box = element("div", "metric");
    box.append(element("div", "metric-label", label));
    box.append(element("p", "metric-value", reading ? measurement(reading, key) : "No reading"));
    metrics.append(box);
  }
  card.append(metrics);
  const seen = reading ? `Updated ${formatReadingTime(reading, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true })}` : "No stored estimate yet";
  card.append(element("div", "farm-foot", seen));

  const assessment = element("section", "assessment");
  assessment.setAttribute("aria-live", "polite");
  renderAssessment(farm, assessment);
  card.append(assessment);

  const history = element("section", "history-panel");
  const historyHead = element("div", "history-head");
  historyHead.append(element("h4", "history-title", "Reading history · IST"));
  const selector = element("select", "history-select");
  selector.setAttribute("aria-label", `History metric for ${farm.name || farm.id}`);
  for (const [key, label] of Object.entries(historyMetrics)) {
    const option = element("option", "", label);
    option.value = key;
    selector.append(option);
  }
  historyHead.append(selector);
  const canvas = element("canvas", "history-chart");
  canvas.setAttribute("aria-label", `Historical trend for ${farm.name || farm.id}`);
  canvas.height = 170;
  const note = element("p", "history-note", "Loading history…");
  history.append(historyHead, canvas, note);
  card.append(history);
  selector.addEventListener("change", () => drawHistory(canvas, farm.historyReadings || [], selector.value, note));
  loadFarmHistory(farm, canvas, selector, note, assessment);
  return card;
}

function drawHistory(canvas, readings, metric, note) {
  const context = canvas.getContext("2d");
  const ratio = window.devicePixelRatio || 1;
  const width = Math.max(280, canvas.clientWidth);
  const height = 170;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  const points = readings.map(reading => {
    const item = reading.measurements && reading.measurements[metric];
    return item && Number.isFinite(Number(item.value))
      ? { time: reading.observedAt, timezone: reading.timezone, value: Number(item.value), unit: item.unit || "" }
      : null;
  }).filter(Boolean);
  if (!points.length) {
    note.textContent = "No stored values for this metric yet.";
    return;
  }
  const padding = { left: 38, right: 12, top: 12, bottom: 27 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  let min = Math.min(...points.map(point => point.value));
  let max = Math.max(...points.map(point => point.value));
  if (metric === "rainfall") min = Math.min(0, min);
  if (min === max) { min -= 1; max += 1; }
  const extra = (max - min) * 0.12;
  min -= extra;
  max += extra;
  context.font = "10px system-ui, sans-serif";
  context.fillStyle = "#617369";
  context.strokeStyle = "#dfe7dc";
  context.lineWidth = 1;
  for (let i = 0; i <= 2; i++) {
    const y = padding.top + plotHeight * i / 2;
    const value = max - (max - min) * i / 2;
    context.beginPath(); context.moveTo(padding.left, y); context.lineTo(width - padding.right, y); context.stroke();
    context.fillText(value.toFixed(2), 2, y + 3);
  }
  const xAt = index => padding.left + (points.length === 1 ? plotWidth / 2 : plotWidth * index / (points.length - 1));
  const yAt = value => padding.top + (max - value) / (max - min) * plotHeight;
  context.strokeStyle = "#276449";
  context.lineWidth = 2.5;
  context.lineJoin = "round";
  context.beginPath();
  points.forEach((point, index) => index ? context.lineTo(xAt(index), yAt(point.value)) : context.moveTo(xAt(index), yAt(point.value)));
  context.stroke();
  context.fillStyle = "#276449";
  points.forEach((point, index) => { context.beginPath(); context.arc(xAt(index), yAt(point.value), 3, 0, Math.PI * 2); context.fill(); });
  context.fillStyle = "#617369";
  const first = points[0];
  const last = points[points.length - 1];
  const labelOptions = { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: true };
  context.fillText(formatReadingTime(first, labelOptions), padding.left, height - 7);
  const lastLabel = formatReadingTime(last, labelOptions);
  context.fillText(lastLabel, Math.max(padding.left, width - padding.right - context.measureText(lastLabel).width), height - 7);
  note.textContent = `${points.length} readings · ${points[0].unit}${readings.length !== points.length ? " · some readings lack this metric" : ""}`;
}

async function loadFarmHistory(farm, canvas, selector, note, assessment) {
  try {
    const path = `/api/farms/${encodeURIComponent(farm.id)}/history`;
    const response = await fetch(path, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`History request failed (${response.status})`);
    const data = await response.json();
    farm.historyReadings = Array.isArray(data.readings) ? data.readings : [];
    drawHistory(canvas, farm.historyReadings, selector.value, note);
    renderAssessment(farm, assessment);
  } catch (error) {
    note.textContent = `${error.message}. Deploy the updated Dashboard API flow.`;
    assessment.replaceChildren(element("strong", "assessment-title", "Assessment unavailable"), element("p", "assessment-copy", "Deploy the updated Dashboard API flow to load history for the farm result."));
  }
}

async function loadDashboard(preferredFarmId = "") {
  refreshButton.disabled = true;
  message.textContent = "Loading farm data…";
  try {
    const response = await fetch(apiUrl, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`Dashboard request failed (${response.status})`);
    const data = await response.json();
    const farms = Array.isArray(data.farms) ? data.farms : [];
    currentFarms = farms;
    if (preferredFarmId && farms.some(farm => farm.id === preferredFarmId)) selectedFarmId = preferredFarmId;
    if (!farms.some(farm => farm.id === selectedFarmId)) selectedFarmId = farms[0]?.id || "";
    renderSummary(farms);
    renderFarmPicker(farms);
    renderSelectedFarm();
    message.textContent = farms.length ? "" : "No farms are registered yet.";
    updatedAt.textContent = data.generatedAt ? `Updated ${formatIstDateTime(new Date(data.generatedAt), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true })} IST` : "Updated just now · IST";
  } catch (error) {
    message.textContent = `${error.message}. Check that the AgroNexus Dashboard API flow is deployed.`;
    farmGrid.replaceChildren();
    farmPicker.replaceChildren();
    summary.replaceChildren();
    farmCount.textContent = "— farms";
    updatedAt.textContent = "Data unavailable";
  } finally {
    refreshButton.disabled = false;
  }
}

refreshButton.addEventListener("click", loadDashboard);
farmSearch.addEventListener("input", () => renderFarmPicker(currentFarms));
farmForm.addEventListener("submit", async event => {
  event.preventDefault();
  const button = farmForm.querySelector("button[type='submit']");
  const values = new FormData(farmForm);
  const payload = {
    id: String(values.get("id") || "").trim(),
    name: String(values.get("name") || "").trim(),
    latitude: Number(values.get("latitude")),
    longitude: Number(values.get("longitude")),
    crop: String(values.get("crop") || ""),
    growthStage: String(values.get("growthStage") || ""),
    soilType: String(values.get("soilType") || "")
  };
  button.disabled = true;
  farmFormMessage.className = "form-message";
  farmFormMessage.textContent = "Saving farm…";
  try {
    const response = await fetch("/api/farms", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
    farmForm.reset();
    farmFormMessage.className = "form-message success";
    farmFormMessage.textContent = `Farm ${payload.id} added.`;
    await loadDashboard(payload.id);
  } catch (error) {
    farmFormMessage.className = "form-message error";
    farmFormMessage.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
populateProfileSelects(farmForm);
loadDashboard();
