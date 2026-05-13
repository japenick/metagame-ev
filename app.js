/*
  Metagame EV Modeling

  - Each deck has a metagame share, stored as percentage points from 0 to 100.
  - Each unordered deck pair stores one matchup number.
  - Results are a weighted average of matchup win rates against the field.

  Scenario shape:
  {
    id: string,
    name: string,
    decks: [{ id: string, name: string, share: number }],
    matchups: {
      [sortedPairKey]: { first: deckId, second: deckId, rate: number }
    }
  }

  The matchup convention matters: `rate` is the win rate for `first` against
  `second`. When the UI asks for the opposite direction, getWinRate returns
  100 - rate. That keeps mirror matchups synchronized without duplicating data.
*/

const STORAGE_KEY = "metagameEvScenarios.v1";

// This sample gives first-time visitors a complete model to explore. It is
// also used as the fallback when saved browser data is missing or invalid.
const sampleScenario = {
  id: "sample-premodern",
  name: "Sample Premodern Field",
  decks: [
    { id: "stiflenought", name: "Stiflenought", share: 12 },
    { id: "goblins", name: "Goblins", share: 12 },
    { id: "burn", name: "Burn", share: 11 },
    { id: "wu-control", name: "WU Control", share: 11 },
    { id: "replenish", name: "Replenish", share: 10 },
    { id: "elves", name: "Elves", share: 10 },
    { id: "enchantress", name: "Enchantress", share: 9 },
    { id: "oath", name: "Oath", share: 9 },
    { id: "terrageddon", name: "Terrageddon", share: 8 },
    { id: "psychatog", name: "Psychatog", share: 8 }
  ],
  matchups: {}
};

// One row per unordered deck pair. The third value is the first deck's win
// rate against the second deck, matching the `rate` convention described above.
const baseMatchups = [
  ["stiflenought", "goblins", 40],
  ["stiflenought", "burn", 70],
  ["stiflenought", "wu-control", 50],
  ["stiflenought", "replenish", 60],
  ["stiflenought", "elves", 60],
  ["stiflenought", "enchantress", 40],
  ["stiflenought", "oath", 40],
  ["stiflenought", "terrageddon", 40],
  ["stiflenought", "psychatog", 40],
  ["goblins", "burn", 50],
  ["goblins", "wu-control", 50],
  ["goblins", "replenish", 30],
  ["goblins", "elves", 70],
  ["goblins", "enchantress", 40],
  ["goblins", "oath", 30],
  ["goblins", "terrageddon", 50],
  ["goblins", "psychatog", 60],
  ["burn", "wu-control", 60],
  ["burn", "replenish", 55],
  ["burn", "elves", 60],
  ["burn", "enchantress", 30],
  ["burn", "oath", 60],
  ["burn", "terrageddon", 50],
  ["burn", "psychatog", 60],
  ["wu-control", "replenish", 40],
  ["wu-control", "elves", 40],
  ["wu-control", "enchantress", 35],
  ["wu-control", "oath", 50],
  ["wu-control", "terrageddon", 50],
  ["wu-control", "psychatog", 60],
  ["replenish", "elves", 60],
  ["replenish", "enchantress", 60],
  ["replenish", "oath", 60],
  ["replenish", "terrageddon", 50],
  ["replenish", "psychatog", 40],
  ["elves", "enchantress", 40],
  ["elves", "oath", 40],
  ["elves", "terrageddon", 60],
  ["elves", "psychatog", 45],
  ["enchantress", "oath", 40],
  ["enchantress", "terrageddon", 40],
  ["enchantress", "psychatog", 60],
  ["oath", "terrageddon", 50],
  ["oath", "psychatog", 50],
  ["terrageddon", "psychatog", 50]
];

baseMatchups.forEach(([a, b, rate]) => {
  sampleScenario.matchups[pairKey(a, b)] = { first: a, second: b, rate };
});

// `scenarios` is the saved library. `activeScenario` is a working copy so users
// can type freely before the debounced save writes changes back to localStorage.
let scenarios = loadScenarios();
let activeScenarioId = scenarios[0].id;
let activeScenario = cloneScenario(scenarios[0]);
let saveTimer;

// Cache DOM nodes in one place. This keeps the rendering functions focused on
// app state instead of repeated document queries.
const els = {
  scenarioName: document.querySelector("#scenarioName"),
  newScenarioBtn: document.querySelector("#newScenarioBtn"),
  saveScenarioBtn: document.querySelector("#saveScenarioBtn"),
  exportScenarioBtn: document.querySelector("#exportScenarioBtn"),
  importScenarioInput: document.querySelector("#importScenarioInput"),
  deleteScenarioBtn: document.querySelector("#deleteScenarioBtn"),
  scenarioSelect: document.querySelector("#scenarioSelect"),
  scenarioStatus: document.querySelector("#scenarioStatus"),
  addDeckBtn: document.querySelector("#addDeckBtn"),
  deckList: document.querySelector("#deckList"),
  shareTotal: document.querySelector("#shareTotal"),
  shareMeter: document.querySelector("#shareMeter"),
  bestDeck: document.querySelector("#bestDeck"),
  resultsList: document.querySelector("#resultsList"),
  matrixWrap: document.querySelector("#matrixWrap"),
  exportCsvBtn: document.querySelector("#exportCsvBtn")
};

wireEvents();
render();

// Connect all user actions to state updates. Most handlers update the active
// scenario first, then refresh only the UI regions affected by that change.
function wireEvents() {
  els.scenarioName.addEventListener("input", () => {
    activeScenario.name = els.scenarioName.value.trim() || "Untitled Scenario";
    scheduleSave();
  });

  els.newScenarioBtn.addEventListener("click", () => {
    activeScenario = createBlankScenario();
    activeScenarioId = activeScenario.id;
    scenarios.unshift(cloneScenario(activeScenario));
    persistScenarios();
    setStatus("New scenario ready.");
    render();
  });

  els.saveScenarioBtn.addEventListener("click", () => {
    saveActiveScenario();
    setStatus("Saved in this browser.");
    renderScenarioOptions();
  });

  els.exportScenarioBtn.addEventListener("click", () => {
    // Exporting JSON is the portable "save file" path. A user can import this
    // file later in the same browser or on another machine.
    downloadFile(
      `${slugify(activeScenario.name)}.metagame-ev.json`,
      JSON.stringify(serializeScenario(activeScenario), null, 2),
      "application/json"
    );
    setStatus("Scenario exported.");
  });

  els.importScenarioInput.addEventListener("change", handleImport);

  els.deleteScenarioBtn.addEventListener("click", () => {
    // Always leave at least one scenario available so the app never has an
    // empty state that cannot be recovered from.
    if (scenarios.length <= 1) {
      activeScenario = cloneScenario(sampleScenario);
      activeScenario.id = makeId();
      activeScenario.name = "Sample Premodern Field";
      scenarios = [cloneScenario(activeScenario)];
    } else {
      scenarios = scenarios.filter((scenario) => scenario.id !== activeScenarioId);
      activeScenario = cloneScenario(scenarios[0]);
    }
    activeScenarioId = activeScenario.id;
    persistScenarios();
    setStatus("Scenario deleted.");
    render();
  });

  els.scenarioSelect.addEventListener("change", () => {
    const next = scenarios.find((scenario) => scenario.id === els.scenarioSelect.value);
    if (!next) return;
    activeScenarioId = next.id;
    activeScenario = cloneScenario(next);
    setStatus("");
    render();
  });

  els.addDeckBtn.addEventListener("click", () => {
    const deckNumber = activeScenario.decks.length + 1;
    const id = uniqueDeckId(`deck-${deckNumber}`);
    activeScenario.decks.push({ id, name: `Deck ${deckNumber}`, share: 0 });
    // New pairings start at 50% so the model remains complete immediately.
    activeScenario.decks.forEach((deck) => {
      if (deck.id !== id) setMatchup(activeScenario, deck.id, id, 50);
    });
    scheduleSave();
    render();
  });

  els.exportCsvBtn.addEventListener("click", () => {
    downloadFile(`${slugify(activeScenario.name)}.results.csv`, resultsCsv(), "text/csv");
    setStatus("CSV exported.");
  });
}

// Full render used after scenario-level changes. Smaller edits call the
// narrower render functions below to avoid interrupting active text input.
function render() {
  els.scenarioName.value = activeScenario.name;
  renderScenarioOptions();
  renderDecks();
  renderResults();
  renderMatrix();
}

// Refresh the saved-scenario selector from the persisted scenario list.
function renderScenarioOptions() {
  els.scenarioSelect.innerHTML = "";
  scenarios.forEach((scenario) => {
    const option = document.createElement("option");
    option.value = scenario.id;
    option.textContent = scenario.name;
    option.selected = scenario.id === activeScenarioId;
    els.scenarioSelect.append(option);
  });
}

// Rebuild the deck editor. Deck names affect matrix labels, but the matrix is
// only rebuilt on blur so typing a name does not steal focus on every keypress.
function renderDecks() {
  els.deckList.innerHTML = "";
  activeScenario.decks.forEach((deck, index) => {
    const row = document.createElement("div");
    row.className = "deck-row";

    const nameInput = document.createElement("input");
    nameInput.value = deck.name;
    nameInput.setAttribute("aria-label", `Deck ${index + 1} name`);
    nameInput.addEventListener("input", () => {
      deck.name = nameInput.value;
      scheduleSave();
      renderResults();
    });
    nameInput.addEventListener("blur", renderMatrix);

    const shareInput = document.createElement("input");
    shareInput.className = "share-input";
    shareInput.type = "number";
    shareInput.min = "0";
    shareInput.max = "100";
    shareInput.step = "0.1";
    shareInput.value = cleanNumber(deck.share);
    shareInput.setAttribute("aria-label", `${deck.name} metagame share`);
    shareInput.addEventListener("input", () => {
      // Shares are entered as visible percentages: 12 means 12%, not 0.12.
      deck.share = clamp(parseFloat(shareInput.value) || 0, 0, 100);
      scheduleSave();
      renderShareSummary();
      renderResults();
    });

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "remove-deck";
    removeButton.textContent = "\u00d7";
    removeButton.title = `Remove ${deck.name}`;
    removeButton.setAttribute("aria-label", `Remove ${deck.name}`);
    removeButton.disabled = activeScenario.decks.length <= 2;
    removeButton.addEventListener("click", () => {
      activeScenario.decks = activeScenario.decks.filter((candidate) => candidate.id !== deck.id);
      // Remove any matchup record that referenced the deleted deck.
      Object.entries(activeScenario.matchups).forEach(([key, matchup]) => {
        if (matchup.first === deck.id || matchup.second === deck.id) delete activeScenario.matchups[key];
      });
      scheduleSave();
      render();
    });

    row.append(nameInput, shareInput, removeButton);
    els.deckList.append(row);
  });

  renderShareSummary();
}

// Show whether the metagame field sums to 100%. The EV calculation still works
// if it does not, because calculateResults normalizes by the current total.
function renderShareSummary() {
  const shareTotal = totalShare(activeScenario);
  const shareSummary = document.querySelector(".share-summary");
  els.shareTotal.textContent = `${shareTotal.toFixed(1)}%`;
  els.shareMeter.value = Math.min(shareTotal, 100);
  shareSummary.classList.toggle("warning", Math.abs(shareTotal - 100) > 0.5);
}

// Render the ranked EV list. The bar widths are scaled to the current result
// spread instead of raw 0-100 so small differences remain visible.
function renderResults() {
  const results = calculateResults(activeScenario);
  els.resultsList.innerHTML = "";
  els.bestDeck.textContent = results.length ? `${results[0].name} (${formatPercent(results[0].ev)})` : "-";

  const minEv = Math.min(...results.map((result) => result.ev), 0.35);
  const maxEv = Math.max(...results.map((result) => result.ev), 0.65);
  const span = Math.max(maxEv - minEv, 0.01);

  results.forEach((result) => {
    const row = document.createElement("div");
    row.className = "result-row";

    const name = document.createElement("div");
    name.className = "result-name";
    name.textContent = result.name;

    const ev = document.createElement("div");
    ev.className = "result-ev";
    ev.textContent = formatPercent(result.ev);

    const bar = document.createElement("div");
    bar.className = "result-bar";
    const fill = document.createElement("span");
    fill.style.width = `${((result.ev - minEv) / span) * 100}%`;
    bar.append(fill);

    row.append(name, ev, bar);
    els.resultsList.append(row);
  });
}

// Build the editable matchup heatmap. Self-matchups are fixed at 50%; every
// other cell edits the single stored pair value and derives the mirror cell.
function renderMatrix() {
  const decks = activeScenario.decks;
  const grid = document.createElement("div");
  grid.className = "matrix";
  grid.style.gridTemplateColumns = `repeat(${decks.length + 1}, 104px)`;

  const corner = document.createElement("div");
  corner.className = "matrix-corner";
  grid.append(corner);

  decks.forEach((deck) => grid.append(matrixHead(deck.name)));

  decks.forEach((rowDeck) => {
    const rowHead = matrixHead(rowDeck.name);
    rowHead.classList.add("row-head");
    grid.append(rowHead);

    decks.forEach((columnDeck) => {
      const cell = document.createElement("div");
      cell.className = "matrix-cell";

      if (rowDeck.id === columnDeck.id) {
        cell.classList.add("self");
        cell.textContent = "50%";
      } else {
        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.max = "100";
        input.step = "1";
        input.value = Math.round(getWinRate(activeScenario, rowDeck.id, columnDeck.id));
        input.style.background = heatColor(parseFloat(input.value) || 50);
        input.setAttribute("aria-label", `${rowDeck.name} win rate against ${columnDeck.name}`);
        input.addEventListener("input", () => {
          const value = clamp(parseFloat(input.value) || 0, 0, 100);
          setMatchup(activeScenario, rowDeck.id, columnDeck.id, value);
          // Update this cell immediately for responsive feedback. The full
          // matrix is rebuilt on change to refresh the mirrored direction.
          const color = heatColor(value);
          input.style.background = color;
          cell.style.background = color;
          scheduleSave();
          renderResults();
        });
        input.addEventListener("change", renderMatrix);
        cell.style.background = heatColor(parseFloat(input.value) || 50);
        cell.append(input);
      }

      grid.append(cell);
    });
  });

  els.matrixWrap.innerHTML = "";
  els.matrixWrap.append(grid);
}

// Small helper used for both top column labels and sticky row labels.
function matrixHead(label) {
  const head = document.createElement("div");
  head.className = "matrix-head";
  head.textContent = label;
  return head;
}

// Spreadsheet equivalent:
// EV(deck) = SUMPRODUCT(row matchup win rates, transposed metagame shares)
// Shares are normalized by their actual total so the app can still rank decks
// while warning the user that the field total is not exactly 100%.
function calculateResults(scenario) {
  const shareTotal = totalShare(scenario) || 100;
  return scenario.decks
    .map((deck) => {
      const ev = scenario.decks.reduce((sum, opponent) => {
        const shareWeight = opponent.share / shareTotal;
        return sum + getWinRate(scenario, deck.id, opponent.id) / 100 * shareWeight;
      }, 0);
      return { id: deck.id, name: deck.name || "Untitled Deck", share: deck.share, ev };
    })
    .sort((a, b) => b.ev - a.ev);
}

// Total field share in percentage points.
function totalShare(scenario) {
  return scenario.decks.reduce((sum, deck) => sum + (Number(deck.share) || 0), 0);
}

// Read a directional matchup. Stored matchups are unordered, so this function
// flips the stored rate when the requested direction is second-vs-first.
function getWinRate(scenario, deckA, deckB) {
  if (deckA === deckB) return 50;
  const stored = scenario.matchups[pairKey(deckA, deckB)];
  if (!stored) return 50;
  return stored.first === deckA ? stored.rate : 100 - stored.rate;
}

// Store a directional matchup into the unordered pair record. If the pair
// already exists in the opposite orientation, save 100 - rate.
function setMatchup(scenario, deckA, deckB, rate) {
  if (deckA === deckB) return;
  const key = pairKey(deckA, deckB);
  const existing = scenario.matchups[key];
  if (existing) {
    scenario.matchups[key] = {
      ...existing,
      rate: existing.first === deckA ? rate : 100 - rate
    };
  } else {
    scenario.matchups[key] = { first: deckA, second: deckB, rate };
  }
}

// Stable key for an unordered pair. Sorting lets "A vs B" and "B vs A" find
// the same record.
function pairKey(deckA, deckB) {
  return [deckA, deckB].sort().join("__");
}

// Starter scenario used by the New button. It begins with a complete 3-deck
// model so every result can be calculated immediately.
function createBlankScenario() {
  const decks = [
    { id: makeId("deck"), name: "Deck 1", share: 33.3 },
    { id: makeId("deck"), name: "Deck 2", share: 33.3 },
    { id: makeId("deck"), name: "Deck 3", share: 33.4 }
  ];
  const scenario = {
    id: makeId("scenario"),
    name: "Untitled Scenario",
    decks,
    matchups: {}
  };
  for (let i = 0; i < decks.length; i += 1) {
    for (let j = i + 1; j < decks.length; j += 1) {
      setMatchup(scenario, decks[i].id, decks[j].id, 50);
    }
  }
  return scenario;
}

// Debounce local saves while users are typing or dragging through inputs.
// This keeps the app feeling instant while still preserving edits quickly.
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveActiveScenario();
  }, 120);
}

// Copy the active scenario into the saved list, then persist the list.
function saveActiveScenario() {
  const serialized = serializeScenario(activeScenario);
  const index = scenarios.findIndex((scenario) => scenario.id === activeScenarioId);
  if (index >= 0) {
    scenarios[index] = serialized;
  } else {
    scenarios.unshift(serialized);
  }
  persistScenarios();
}

// Load browser-saved scenarios. If parsing fails, clear the bad value and
// return the built-in sample so the app can still start.
function loadScenarios() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (Array.isArray(stored) && stored.length) return stored.map(normalizeScenario);
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }
  return [cloneScenario(sampleScenario)];
}

// Browser-local persistence. This is intentionally not a cloud save; exported
// JSON is the durable cross-device format.
function persistScenarios() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(scenarios.map(serializeScenario)));
}

// Serialization passes through normalizeScenario so exported files and saved
// browser data use the same clean, bounded shape.
function serializeScenario(scenario) {
  return normalizeScenario(cloneScenario(scenario));
}

// Normalize data from localStorage or imported JSON. This function is the main
// safety gate for stale files, hand-edited JSON, and future schema changes.
function normalizeScenario(raw) {
  const decks = Array.isArray(raw.decks) ? raw.decks : [];
  const normalizedDecks = decks.map((deck, index) => ({
    id: String(deck.id || makeId("deck")),
    name: String(deck.name || `Deck ${index + 1}`),
    share: clamp(Number(deck.share) || 0, 0, 100)
  }));

  const validDeckIds = new Set(normalizedDecks.map((deck) => deck.id));
  const matchups = {};
  Object.entries(raw.matchups || {}).forEach(([, matchup]) => {
    if (!matchup || !validDeckIds.has(matchup.first) || !validDeckIds.has(matchup.second)) return;
    matchups[pairKey(matchup.first, matchup.second)] = {
      first: matchup.first,
      second: matchup.second,
      rate: clamp(Number(matchup.rate) || 50, 0, 100)
    };
  });

  // Fill any missing pairs at 50% so imported partial data is still usable.
  for (let i = 0; i < normalizedDecks.length; i += 1) {
    for (let j = i + 1; j < normalizedDecks.length; j += 1) {
      const a = normalizedDecks[i].id;
      const b = normalizedDecks[j].id;
      if (!matchups[pairKey(a, b)]) matchups[pairKey(a, b)] = { first: a, second: b, rate: 50 };
    }
  }

  return {
    id: String(raw.id || makeId("scenario")),
    name: String(raw.name || "Untitled Scenario"),
    decks: normalizedDecks,
    matchups
  };
}

// Generate a slug-like deck id that does not collide with existing deck ids.
function uniqueDeckId(seed) {
  const used = new Set(activeScenario.decks.map((deck) => deck.id));
  let id = slugify(seed);
  let count = 2;
  while (used.has(id)) {
    id = `${slugify(seed)}-${count}`;
    count += 1;
  }
  return id;
}

// Import a scenario JSON file from disk. The imported scenario receives a fresh
// id so it does not overwrite an existing scenario with the same exported id.
function handleImport(event) {
  const [file] = event.target.files;
  if (!file) return;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const imported = normalizeScenario(JSON.parse(String(reader.result)));
      imported.id = makeId("scenario");
      scenarios.unshift(imported);
      activeScenarioId = imported.id;
      activeScenario = cloneScenario(imported);
      persistScenarios();
      setStatus("Scenario imported.");
      render();
    } catch {
      setStatus("Import failed.");
    }
    event.target.value = "";
  });
  reader.readAsText(file);
}

// CSV export for the ranked result table, useful for articles, notes, or
// spreadsheet follow-up work.
function resultsCsv() {
  const rows = [["Rank", "Deck", "Meta Share", "Metagame EV"]];
  calculateResults(activeScenario).forEach((result, index) => {
    rows.push([
      String(index + 1),
      result.name,
      `${cleanNumber(result.share)}%`,
      formatPercent(result.ev)
    ]);
  });
  return rows.map((row) => row.map(csvEscape).join(",")).join("\n");
}

// Quote every CSV field. This is simple and robust for names with commas.
function csvEscape(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

// Create a temporary object URL, click it, and immediately clean it up.
function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// Convert a win rate into the heatmap color. 0-50 blends red to neutral;
// 50-100 blends neutral to green.
function heatColor(value) {
  const t = clamp(value, 0, 100) / 100;
  if (t < 0.5) {
    const mix = t / 0.5;
    return blend([212, 91, 83], [247, 248, 245], mix);
  }
  return blend([247, 248, 245], [68, 167, 117], (t - 0.5) / 0.5);
}

// Linear RGB interpolation used by heatColor.
function blend(start, end, t) {
  const rgb = start.map((value, index) => Math.round(value + (end[index] - value) * t));
  return `rgb(${rgb.join(", ")})`;
}

// JSON cloning is sufficient here because scenarios contain only plain data.
function cloneScenario(scenario) {
  return JSON.parse(JSON.stringify(scenario));
}

// Short random ids are fine for browser-local data and imported scenarios.
function makeId(prefix = "id") {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

// Turn scenario names into friendly file names.
function slugify(value) {
  return String(value || "scenario")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "scenario";
}

// Numeric helpers shared by inputs, imports, and rendering.
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function cleanNumber(value) {
  return Number.parseFloat(Number(value).toFixed(2));
}

function formatPercent(value) {
  return `${(value * 100).toFixed(2)}%`;
}

// Status text is intentionally small and non-blocking; it confirms save/import
// actions without adding modal dialogs.
function setStatus(message) {
  els.scenarioStatus.textContent = message;
}
