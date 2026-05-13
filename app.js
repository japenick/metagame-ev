const STORAGE_KEY = "metagameEvScenarios.v1";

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

const baseMatchups = [
  ["stiflenought", "goblins", 50],
  ["stiflenought", "burn", 75],
  ["stiflenought", "wu-control", 45],
  ["stiflenought", "replenish", 60],
  ["stiflenought", "elves", 30],
  ["stiflenought", "enchantress", 50],
  ["stiflenought", "oath", 50],
  ["stiflenought", "terrageddon", 45],
  ["stiflenought", "psychatog", 35],
  ["goblins", "burn", 40],
  ["goblins", "wu-control", 50],
  ["goblins", "replenish", 30],
  ["goblins", "elves", 75],
  ["goblins", "enchantress", 40],
  ["goblins", "oath", 30],
  ["goblins", "terrageddon", 35],
  ["goblins", "psychatog", 60],
  ["burn", "wu-control", 40],
  ["burn", "replenish", 55],
  ["burn", "elves", 60],
  ["burn", "enchantress", 30],
  ["burn", "oath", 60],
  ["burn", "terrageddon", 50],
  ["burn", "psychatog", 65],
  ["wu-control", "replenish", 60],
  ["wu-control", "elves", 35],
  ["wu-control", "enchantress", 60],
  ["wu-control", "oath", 45],
  ["wu-control", "terrageddon", 55],
  ["wu-control", "psychatog", 50],
  ["replenish", "elves", 55],
  ["replenish", "enchantress", 50],
  ["replenish", "oath", 45],
  ["replenish", "terrageddon", 60],
  ["replenish", "psychatog", 55],
  ["elves", "enchantress", 55],
  ["elves", "oath", 35],
  ["elves", "terrageddon", 45],
  ["elves", "psychatog", 45],
  ["enchantress", "oath", 55],
  ["enchantress", "terrageddon", 50],
  ["enchantress", "psychatog", 45],
  ["oath", "terrageddon", 55],
  ["oath", "psychatog", 45],
  ["terrageddon", "psychatog", 55]
];

baseMatchups.forEach(([a, b, rate]) => {
  sampleScenario.matchups[pairKey(a, b)] = { first: a, second: b, rate };
});

let scenarios = loadScenarios();
let activeScenarioId = scenarios[0].id;
let activeScenario = cloneScenario(scenarios[0]);
let saveTimer;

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
    downloadFile(
      `${slugify(activeScenario.name)}.metagame-ev.json`,
      JSON.stringify(serializeScenario(activeScenario), null, 2),
      "application/json"
    );
    setStatus("Scenario exported.");
  });

  els.importScenarioInput.addEventListener("change", handleImport);

  els.deleteScenarioBtn.addEventListener("click", () => {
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

function render() {
  els.scenarioName.value = activeScenario.name;
  renderScenarioOptions();
  renderDecks();
  renderResults();
  renderMatrix();
}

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

function renderShareSummary() {
  const shareTotal = totalShare(activeScenario);
  const shareSummary = document.querySelector(".share-summary");
  els.shareTotal.textContent = `${shareTotal.toFixed(1)}%`;
  els.shareMeter.value = Math.min(shareTotal, 100);
  shareSummary.classList.toggle("warning", Math.abs(shareTotal - 100) > 0.5);
}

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

function matrixHead(label) {
  const head = document.createElement("div");
  head.className = "matrix-head";
  head.textContent = label;
  return head;
}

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

function totalShare(scenario) {
  return scenario.decks.reduce((sum, deck) => sum + (Number(deck.share) || 0), 0);
}

function getWinRate(scenario, deckA, deckB) {
  if (deckA === deckB) return 50;
  const stored = scenario.matchups[pairKey(deckA, deckB)];
  if (!stored) return 50;
  return stored.first === deckA ? stored.rate : 100 - stored.rate;
}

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

function pairKey(deckA, deckB) {
  return [deckA, deckB].sort().join("__");
}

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

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveActiveScenario();
  }, 120);
}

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

function loadScenarios() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (Array.isArray(stored) && stored.length) return stored.map(normalizeScenario);
  } catch {
    localStorage.removeItem(STORAGE_KEY);
  }
  return [cloneScenario(sampleScenario)];
}

function persistScenarios() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(scenarios.map(serializeScenario)));
}

function serializeScenario(scenario) {
  return normalizeScenario(cloneScenario(scenario));
}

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

function csvEscape(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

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

function heatColor(value) {
  const t = clamp(value, 0, 100) / 100;
  if (t < 0.5) {
    const mix = t / 0.5;
    return blend([212, 91, 83], [247, 248, 245], mix);
  }
  return blend([247, 248, 245], [68, 167, 117], (t - 0.5) / 0.5);
}

function blend(start, end, t) {
  const rgb = start.map((value, index) => Math.round(value + (end[index] - value) * t));
  return `rgb(${rgb.join(", ")})`;
}

function cloneScenario(scenario) {
  return JSON.parse(JSON.stringify(scenario));
}

function makeId(prefix = "id") {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function slugify(value) {
  return String(value || "scenario")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "scenario";
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function cleanNumber(value) {
  return Number.parseFloat(Number(value).toFixed(2));
}

function formatPercent(value) {
  return `${(value * 100).toFixed(2)}%`;
}

function setStatus(message) {
  els.scenarioStatus.textContent = message;
}
