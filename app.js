
(() => {
"use strict";

const $ = id => document.getElementById(id);
const NS = "http://www.w3.org/2000/svg";
const GRID = 20;

const board = $("board");
const wrap = $("boardWrap");
const wireLayer = $("wireLayer");
const nodeLayer = $("nodeLayer");
const previewLayer = $("previewLayer");

const engine = new GateCraftEngine.Engine();

let circuit = {
  format: "gatecraft-lite",
  version: 1,
  projectName: "Untitled Circuit",
  components: [],
  wires: [],
  settings: { tickSpeed: 5 }
};

let selected = new Set();
let selectedWire = null;
let placing = null;
let wireStart = null;
let drag = null;
let selectRect = null;
let pan = null;
let scale = 1;
let offset = { x: 0, y: 0 };
let timer = null;
let clipboard = null;
let undoStack = [];
let redoStack = [];

const types = {
  AND: { ins: 2, outs: 1 },
  OR: { ins: 2, outs: 1 },
  NOR: { ins: 2, outs: 1 },
  NOT: { ins: 1, outs: 1 },
  XOR: { ins: 2, outs: 1 },
  TOGGLE: { ins: 0, outs: 1 },
  LED: { ins: 1, outs: 0 }
};

const snap = n => Math.round(n / GRID) * GRID;
const clone = o => JSON.parse(JSON.stringify(o));

const uid = () => {
  let id;
  do {
    id = "n" + Math.random().toString(36).slice(2, 9);
  } while (
    circuit.components.some(c => c.id === id) ||
    circuit.wires.some(w => w.id === id)
  );
  return id;
};

function setStatus(message) {
  $("statusMessage").textContent = message;
}

function isRunning() {
  return timer !== null;
}

function markDirty() {
  $("dirtyState").textContent = "MODIFIED";
  try {
    localStorage.setItem(
      "gatecraft-autosave",
      JSON.stringify(circuit)
    );
  } catch {
    setStatus("Autosave unavailable");
  }
}

function saveHistory() {
  undoStack.push(clone(circuit));
  if (undoStack.length > 80) undoStack.shift();
  redoStack = [];
  markDirty();
}

function componentById(id) {
  return circuit.components.find(c => c.id === id);
}

function addComponent(type, x, y, props = {}) {
  const d = types[type];
  if (!d) return null;

  const c = {
    id: uid(),
    type,
    x,
    y,
    rotation: 0,
    name: type + "_" +
      (circuit.components.filter(n => n.type === type).length + 1),
    inputs: Array(d.ins).fill("X"),
    value: type === "TOGGLE" ? 0 : "X",
    ...props
  };

  circuit.components.push(c);
  return c;
}

function pinPos(c, kind, index) {
  let x, y;

  if (kind === "out") {
    x = c.x + 40;
    y = c.y;
  } else {
    x = c.x - 40;
    y = c.y +
      (index - (c.inputs.length - 1) / 2) * 20;
  }

  const a = ((c.rotation || 0) % 360) * Math.PI / 180;
  const dx = x - c.x;
  const dy = y - c.y;

  return {
    x: c.x + dx * Math.cos(a) - dy * Math.sin(a),
    y: c.y + dx * Math.sin(a) + dy * Math.cos(a)
  };
}

function point(e) {
  const r = board.getBoundingClientRect();

  return {
    x: snap((e.clientX - r.left - offset.x) / scale),
    y: snap((e.clientY - r.top - offset.y) / scale)
  };
}

function el(tag, attrs = {}, parent) {
  const n = document.createElementNS(NS, tag);

  Object.entries(attrs).forEach(([k, v]) => {
    n.setAttribute(k, v);
  });

  if (parent) parent.append(n);
  return n;
}

function render() {
  wireLayer.replaceChildren();
  nodeLayer.replaceChildren();
  previewLayer.replaceChildren();

  for (const w of circuit.wires) {
    const a = componentById(w.from.component);
    const b = componentById(w.to.component);

    if (!a || !b) continue;

    const p = pinPos(a, "out", 0);
    const q = pinPos(b, "in", w.to.pin);
    const mid = snap((p.x + q.x) / 2);

    el("path", {
      d: `M${p.x},${p.y} H${mid} V${q.y} H${q.x}`,
      class: "wire " +
        (w.value === 1 ? "high" :
         w.value === 0 ? "low" : "unknown") +
        (selectedWire === w.id ? " selected" : ""),
      "data-wire": w.id
    }, wireLayer);
  }

  circuit.components.forEach(drawNode);

  $("emptyHint").classList.toggle(
    "hidden",
    circuit.components.length > 0
  );

  $("counts").textContent =
    `${circuit.components.length} COMPONENTS · ${circuit.wires.length} WIRES`;

  $("boardName").textContent = circuit.projectName;

  drawInspector();
  validate();
}

function drawPin(g, c, kind, index, x, y) {
  let val = c.value;

  if (kind === "in") {
    const w = circuit.wires.find(
      w => w.to.component === c.id && w.to.pin === index
    );

    val = w ? w.value : "X";
  }

  el("circle", {
    cx: x,
    cy: y,
    r: 4,
    class: "pin " +
      (val === 1 ? "high" :
       val === 0 ? "low" : "unknown"),
    "data-pin": `${c.id}:${kind}:${index}`
  }, g);
}

function drawNode(c) {
  const g = el("g", {
    class: "node" +
      (selected.has(c.id) ? " selected" : ""),
    transform:
      `translate(${c.x} ${c.y}) rotate(${c.rotation || 0})`,
    "data-node": c.id
  }, nodeLayer);

  if (c.type === "LED") {
    el("circle", {
      cx: 0,
      cy: 0,
      r: 12,
      class: "led-glow " +
        (c.value === 1 ? "high" : "")
    }, g);

    el("text", {
      x: 0,
      y: 29
    }, g).textContent = c.name;

    drawPin(g, c, "in", 0, -40, 0);
    return;
  }

  if (c.type === "TOGGLE") {
    el("rect", {
      x: -27,
      y: -15,
      width: 54,
      height: 30,
      rx: 3,
      class: "body"
    }, g);

    el("circle", {
      cx: c.value ? 12 : -12,
      cy: 0,
      r: 8,
      class: c.value ? "toggle-on" : "toggle-off"
    }, g);

    el("text", {
      x: 0,
      y: 29
    }, g).textContent = c.name;

    drawPin(g, c, "out", 0, 40, 0);
    return;
  }

  let shape;

  if (c.type === "NOT") {
    shape = "M-27 -19 H13 Q28 0 13 19 H-27 Z";
  } else if (c.type === "AND") {
    shape = "M-27 -20 H-4 A20 20 0 0 1 -4 20 H-27 Z";
  } else if (c.type === "XOR") {
    shape = "M-27 -20 Q-10 0 -27 20 Q-3 20 27 0 Q-3 -20 -27 -20 Z";
  } else {
    shape = "M-27 -20 Q-3 -20 27 0 Q-3 20 -27 20 Q-10 0 -27 -20 Z";
  }

  el("path", {
    d: shape,
    class: "body"
  }, g);

  if (c.type === "NOT" || c.type === "NOR") {
    el("circle", {
      cx: 32,
      cy: 0,
      r: 4,
      class: "pin unknown"
    }, g);
  }

  el("text", {
    x: 0,
    y: 4
  }, g).textContent = c.type;

  el("text", {
    x: 0,
    y: 33,
    class: "subtext"
  }, g).textContent = c.name;

  c.inputs.forEach((_, i) => {
    drawPin(
      g,
      c,
      "in",
      i,
      -40,
      (i - (c.inputs.length - 1) / 2) * 20
    );
  });

  drawPin(g, c, "out", 0, 40, 0);
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);
}

function drawInspector() {
  const box = $("inspectorContent");

  const c = selected.size === 1
    ? componentById([...selected][0])
    : null;

  if (!c) {
    box.innerHTML = selected.size
      ? `<div class="inspector-empty">${selected.size} components selected.</div>`
      : '<div class="inspector-empty">Select a component to inspect its properties.</div>';

    return;
  }

  box.innerHTML = `
    <div class="field">
      <label>REFERENCE / NAME</label>
      <input id="propName" value="${esc(c.name)}">
    </div>

    <div class="field">
      <label>COMPONENT TYPE</label>
      <input class="readonly" readonly value="${c.type}">
    </div>

    <div class="field">
      <label>INPUT PINS</label>
      <input class="readonly" readonly value="${c.inputs.length}">
    </div>

    <div class="field">
      <label>OUTPUT PINS</label>
      <input class="readonly" readonly value="${types[c.type].outs}">
    </div>

    ${c.type === "TOGGLE" ? `
      <div class="field">
        <label>LOGIC STATE</label>
        <select id="propValue">
          <option value="0" ${c.value === 0 ? "selected" : ""}>
            LOW (0)
          </option>
          <option value="1" ${c.value === 1 ? "selected" : ""}>
            HIGH (1)
          </option>
        </select>
      </div>
    ` : ""}

    <div class="inspector-actions">
      <button id="rotateProp">Rotate 90°</button>
      <button id="deleteProp">Delete</button>
    </div>
  `;

  $("propName").disabled = isRunning();

  $("propName").onchange = e => {
    if (isRunning()) return;

    saveHistory();
    c.name = e.target.value || c.type;
    render();
  };

  if ($("propValue")) {
    $("propValue").disabled = isRunning();

    $("propValue").onchange = e => {
      if (isRunning()) return;

      saveHistory();
      c.value = Number(e.target.value);
      render();
    };
  }

  $("rotateProp").disabled = isRunning();
  $("deleteProp").disabled = isRunning();

  $("rotateProp").onclick = rotateSelected;
  $("deleteProp").onclick = deleteSelected;
}

function validate() {
  const msgs = [];

  for (const c of circuit.components) {
    for (let i = 0; i < c.inputs.length; i++) {
      if (!circuit.wires.some(
        w => w.to.component === c.id && w.to.pin === i
      )) {
        msgs.push({
          kind: "warn",
          text: `${c.name}: input ${i + 1} is floating`
        });
      }
    }
  }

  for (const w of circuit.wires) {
    if (
      !componentById(w.from.component) ||
      !componentById(w.to.component)
    ) {
      msgs.push({
        kind: "error",
        text: "Dangling wire reference"
      });
    }
  }

  $("validation").innerHTML = msgs.length
    ? msgs.slice(0, 8).map(m => `
        <div class="validation-item ${m.kind}">
          ${m.kind === "warn" ? "!" : "×"} ${esc(m.text)}
        </div>
      `).join("")
    : '<div class="validation-item ok">✓ No graph integrity errors</div>';
}

function addWire(a, b) {
  if (isRunning()) return;

  const src = componentById(a.component);
  const dst = componentById(b.component);

  if (!src || !dst || types[src.type].outs === 0 ||
      b.pin < 0 || b.pin >= dst.inputs.length) {
    setStatus("Invalid pin connection");
    return;
  }

  if (circuit.wires.some(
    w => w.to.component === b.component &&
         w.to.pin === b.pin
  )) {
    setStatus("Input already has a driver");
    return;
  }

  saveHistory();

  circuit.wires.push({
    id: uid(),
    from: a,
    to: b,
    value: "X"
  });

  wireStart = null;
  render();
  setStatus("Wire connected");
}

function deleteSelected() {
  if (isRunning() || !selected.size) return;

  saveHistory();

  const ids = new Set(selected);

  circuit.components = circuit.components.filter(
    c => !ids.has(c.id)
  );

  circuit.wires = circuit.wires.filter(
    w => !ids.has(w.from.component) &&
         !ids.has(w.to.component)
  );

  selected.clear();
  render();
  setStatus("Components deleted");
}

function rotateSelected() {
  if (isRunning() || !selected.size) return;

  saveHistory();

  for (const id of selected) {
    const c = componentById(id);

    if (c) {
      c.rotation = ((c.rotation || 0) + 90) % 360;
    }
  }

  render();
}

function loadPreset(name) {
  if (isRunning()) return;

  saveHistory();

  circuit.components = [];
  circuit.wires = [];
  selected.clear();
  selectedWire = null;
  engine.reset();

  const wire = (a, b, pin = 0) => {
    circuit.wires.push({
      id: uid(),
      from: { component: a.id, pin: 0 },
      to: { component: b.id, pin },
      value: "X"
    });
  };

  if (name === "half") {
    const a = addComponent("TOGGLE", 100, 100, {
      name: "A"
    });

    const b = addComponent("TOGGLE", 100, 220, {
      name: "B"
    });

    const x = addComponent("XOR", 300, 100, {
      name: "SUM"
    });

    const g = addComponent("AND", 300, 220, {
      name: "CARRY"
    });

    const l1 = addComponent("LED", 500, 100, {
      name: "SUM_LED"
    });

    const l2 = addComponent("LED", 500, 220, {
      name: "CARRY_LED"
    });

    wire(a, x, 0);
    wire(b, x, 1);
    wire(a, g, 0);
    wire(b, g, 1);
    wire(x, l1);
    wire(g, l2);

    circuit.projectName = "Half Adder";

  } else {
    const s = addComponent("TOGGLE", 100, 100, {
      name: "SET"
    });

    const r = addComponent("TOGGLE", 100, 220, {
      name: "RESET"
    });

    const g1 = addComponent("NOR", 300, 100, {
      name: "NOR_TOP"
    });

    const g2 = addComponent("NOR", 300, 220, {
      name: "NOR_BOTTOM"
    });

    const l1 = addComponent("LED", 500, 100, {
      name: "Q"
    });

    const l2 = addComponent("LED", 500, 220, {
      name: "Q_NOT"
    });

    wire(s, g1, 0);
    wire(g2, g1, 1);
    wire(r, g2, 0);
    wire(g1, g2, 1);
    wire(g1, l1);
    wire(g2, l2);

    circuit.projectName = "SR Latch";
  }

  render();
  setStatus("Preset loaded");
}

function step() {
  const snapshot = clone(circuit);

  engine.step(snapshot);

  circuit.wires.forEach(w => {
    const sw = snapshot.wires.find(
      x => x.id === w.id
    );

    w.value = sw ? sw.value : "X";
  });

  circuit.components.forEach(c => {
    const sc = snapshot.components.find(
      x => x.id === c.id
    );

    if (c.type === "LED") {
      c.value = sc ? sc.value : "X";
    }
  });

  render();
  setStatus(`Simulation tick ${engine.tick}`);
}

function run() {
  if (timer) return;

  timer = setInterval(
    step,
    1000 / Number($("speedInput").value)
  );

  syncRunUI();
  setStatus("Simulation running");
}

function stop() {
  if (timer) clearInterval(timer);

  timer = null;
  syncRunUI();
}

function pause() {
  if (!timer) return;

  stop();
  setStatus("Simulation paused");
}

function syncRunUI() {
  const running = isRunning();

  $("runState").classList.toggle(
    "running",
    running
  );

  $("runLabel").textContent =
    running ? "RUNNING" : "STOPPED";

  $("runLabel").classList.toggle(
    "active",
    running
  );

  $("playBtn").disabled = running;
  $("pauseBtn").disabled = !running;
  $("stepBtn").disabled = running;

  [
    "newBtn",
    "importBtn",
    "undoBtn",
    "redoBtn",
    "clearBtn"
  ].forEach(id => {
    $(id).disabled = running;
  });

  document.querySelectorAll(".part").forEach(b => {
    b.disabled = running;
  });

  $("toolMode").textContent =
    running
      ? "SIMULATION · READ ONLY"
      : placing
        ? "PLACE " + placing
        : "SELECT";

  wrap.classList.toggle(
    "simulation-locked",
    running
  );

  $("inspectorContent").classList.toggle(
    "simulation-locked",
    running
  );

  if (running) {
    placing = null;
    wireStart = null;
    drag = null;
    selectRect = null;

    document.querySelectorAll(".part").forEach(x => {
      x.classList.remove("active");
    });

    drawInspector();
  }
}

function undo() {
  if (isRunning() || !undoStack.length) return;

  redoStack.push(clone(circuit));
  circuit = undoStack.pop();

  engine.reset();
  selected.clear();

  render();
  markDirty();
}

function redo() {
  if (isRunning() || !redoStack.length) return;

  undoStack.push(clone(circuit));
  circuit = redoStack.pop();

  engine.reset();
  selected.clear();

  render();
  markDirty();
}

function exportJSON() {
  const blob = new Blob(
    [JSON.stringify(circuit, null, 2)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");

  a.href = url;
  a.download = "gatecraft-project.json";
  a.click();

  setTimeout(() => URL.revokeObjectURL(url), 1000);

  setStatus("JSON exported");
}

function validateImport(data) {
  if (
    !data ||
    data.format !== "gatecraft-lite" ||
    data.version !== 1 ||
    !Array.isArray(data.components) ||
    !Array.isArray(data.wires)
  ) {
    throw Error("Invalid project format");
  }

  const ids = new Set();

  for (const c of data.components) {
    if (
      !c.id ||
      ids.has(c.id) ||
      !types[c.type] ||
      !Number.isFinite(c.x) ||
      !Number.isFinite(c.y) ||
      !Array.isArray(c.inputs) ||
      c.inputs.length !== types[c.type].ins
    ) {
      throw Error("Invalid component");
    }

    ids.add(c.id);
  }

  for (const w of data.wires) {
    if (
      !w.id ||
      ids.has(w.id) ||
      !ids.has(w.from?.component) ||
      !ids.has(w.to?.component)
    ) {
      throw Error("Invalid wire");
    }

    const dst = data.components.find(
      c => c.id === w.to.component
    );

    if (
      !dst ||
      !Number.isInteger(w.to.pin) ||
      w.to.pin < 0 ||
      w.to.pin >= dst.inputs.length
    ) {
      throw Error("Invalid destination pin");
    }

    ids.add(w.id);
  }

  return true;
}

function importObject(data) {
  if (isRunning()) {
    throw Error("Pause simulation first");
  }

  validateImport(data);
  saveHistory();

  circuit = clone(data);
  selected.clear();
  selectedWire = null;

  engine.reset();

  render();
  markDirty();

  setStatus("Project imported");
}

// Board interaction

board.addEventListener("pointerdown", e => {
  const p = point(e);

  const pin = e.target.closest("[data-pin]");
  const node = e.target.closest("[data-node]");
  const wire = e.target.closest("[data-wire]");

  if (e.button === 1) {
    pan = {
      x: e.clientX - offset.x,
      y: e.clientY - offset.y
    };

    board.setPointerCapture(e.pointerId);
    return;
  }

  if (isRunning()) {
    setStatus("Pause simulation to edit");
    return;
  }

  if (pin) {
    const [id, kind, index] =
      pin.dataset.pin.split(":");

    if (kind === "out") {
      wireStart = {
        component: id,
        pin: Number(index)
      };

      setStatus("Select an input pin");

    } else if (wireStart) {
      addWire(wireStart, {
        component: id,
        pin: Number(index)
      });
    }

    return;
  }

  if (wire) {
    selectedWire = wire.dataset.wire;
    selected.clear();
    render();
    return;
  }

  if (placing) {
    saveHistory();

    const c = addComponent(
      placing,
      p.x,
      p.y
    );

    placing = null;
    selected = new Set([c.id]);

    document.querySelectorAll(".part").forEach(
      b => b.classList.remove("active")
    );

    render();
    setStatus("Component placed");
    return;
  }

  if (node) {
    const id = node.dataset.node;

    if (e.ctrlKey || e.shiftKey) {
      selected.has(id)
        ? selected.delete(id)
        : selected.add(id);

    } else if (!selected.has(id)) {
      selected.clear();
      selected.add(id);
    }

    selectedWire = null;

    saveHistory();

    drag = {
      start: p,
      orig: new Map(
        [...selected].map(id => {
          const c = componentById(id);

          return [
            id,
            { x: c.x, y: c.y }
          ];
        })
      ),
      moved: false
    };

    board.setPointerCapture(e.pointerId);
    render();
    return;
  }

  selected.clear();
  selectedWire = null;

  selectRect = {
    start: p,
    current: p
  };

  board.setPointerCapture(e.pointerId);
  render();
});

board.addEventListener("pointermove", e => {
  const p = point(e);

  if (pan) {
    offset = {
      x: e.clientX - pan.x,
      y: e.clientY - pan.y
    };

    render();
    return;
  }

  if (drag) {
    const dx = p.x - drag.start.x;
    const dy = p.y - drag.start.y;

    if (dx || dy) {
      drag.moved = true;
    }

    for (const [id, o] of drag.orig) {
      const c = componentById(id);

      if (c) {
        c.x = o.x + dx;
        c.y = o.y + dy;
      }
    }

    render();
    return;
  }

  if (selectRect) {
    selectRect.current = p;
    previewLayer.replaceChildren();

    const a = selectRect.start;
    const b = p;

    el("rect", {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      width: Math.abs(a.x - b.x),
      height: Math.abs(a.y - b.y),
      class: "selection-box"
    }, previewLayer);
  }
});

board.addEventListener("pointerup", () => {
  if (pan) pan = null;

  if (drag) {
    if (drag.moved) {
      markDirty();
    }

    drag = null;
    render();
  }

  if (selectRect) {
    const a = selectRect.start;
    const b = selectRect.current;

    circuit.components.forEach(c => {
      if (
        c.x >= Math.min(a.x, b.x) - 35 &&
        c.x <= Math.max(a.x, b.x) + 35 &&
        c.y >= Math.min(a.y, b.y) - 25 &&
        c.y <= Math.max(a.y, b.y) + 25
      ) {
        selected.add(c.id);
      }
    });

    selectRect = null;
    render();
  }
});

board.addEventListener("click", e => {
  if (isRunning()) return;

  const wire = e.target.closest("[data-wire]");

  if (wire && e.shiftKey) {
    saveHistory();

    circuit.wires = circuit.wires.filter(
      w => w.id !== wire.dataset.wire
    );

    selectedWire = null;
    render();

    setStatus("Wire deleted");
  }
});

// Component placement buttons

document.querySelectorAll(".part[data-type]").forEach(b => {
  b.onclick = () => {
    if (isRunning()) return;

    placing = b.dataset.type;

    document.querySelectorAll(".part").forEach(x => {
      x.classList.toggle("active", x === b);
    });

    $("toolMode").textContent = "PLACE " + placing;
    setStatus("Click workspace to place " + placing);
  };
});

// Presets

$("halfAdderBtn").onclick = () => loadPreset("half");
$("srLatchBtn").onclick = () => loadPreset("sr");

// Simulation controls

$("playBtn").onclick = run;
$("pauseBtn").onclick = pause;

$("stepBtn").onclick = () => {
  if (!isRunning()) step();
};

$("speedInput").oninput = e => {
  const speed = Number(e.target.value);

  $("speedOut").textContent = speed + "/s";

  if (timer) {
    clearInterval(timer);

    timer = setInterval(
      step,
      1000 / speed
    );

    syncRunUI();
  }
};

// Save and export

$("exportBtn").onclick = exportJSON;

$("saveBtn").onclick = () => {
  try {
    localStorage.setItem(
      "gatecraft-project",
      JSON.stringify(circuit)
    );

    $("dirtyState").textContent = "SAVED";
    setStatus("Project saved locally");
  } catch {
    setStatus("Unable to save project");
  }
};

// Import

$("importBtn").onclick = () => {
  if (!isRunning()) {
    $("fileInput").click();
  }
};

$("fileInput").onchange = async e => {
  const file = e.target.files[0];

  if (!file) return;

  try {
    const data = JSON.parse(await file.text());
    importObject(data);
  } catch (err) {
    setStatus("Import failed: " + err.message);
  }

  e.target.value = "";
};

// New circuit

$("newBtn").onclick = () => {
  if (isRunning()) return;

  if (!confirm("Create a new circuit?")) return;

  saveHistory();

  circuit = {
    format: "gatecraft-lite",
    version: 1,
    projectName: "Untitled Circuit",
    components: [],
    wires: [],
    settings: { tickSpeed: 5 }
  };

  selected.clear();
  selectedWire = null;

  engine.reset();

  render();
  markDirty();

  setStatus("New circuit created");
};

// Clear circuit

$("clearBtn").onclick = () => {
  if (isRunning()) return;

  if (!confirm("Clear the entire circuit?")) return;

  saveHistory();

  circuit.components = [];
  circuit.wires = [];

  selected.clear();
  selectedWire = null;

  engine.reset();

  render();
  markDirty();

  setStatus("Circuit cleared");
};

// Undo and redo

$("undoBtn").onclick = undo;
$("redoBtn").onclick = redo;

// Fit workspace

$("fitBtn").onclick = () => {
  offset = { x: 0, y: 0 };
  scale = 1;

  board.style.transform = "";
  board.style.transformOrigin = "0 0";
  board.style.backgroundPosition = "";

  render();
};

// Zoom

function zoomAt(factor, cx, cy) {
  const old = scale;

  scale = Math.max(
    0.35,
    Math.min(2.5, scale * factor)
  );

  const k = scale / old;

  offset = {
    x: cx - (cx - offset.x) * k,
    y: cy - (cy - offset.y) * k
  };

  board.style.transformOrigin = "0 0";
  board.style.transform =
    `translate(${offset.x}px, ${offset.y}px) scale(${scale})`;

  render();
}

$("zoomInBtn").onclick = () => {
  zoomAt(
    1.15,
    wrap.clientWidth / 2,
    wrap.clientHeight / 2
  );
};

$("zoomOutBtn").onclick = () => {
  zoomAt(
    1 / 1.15,
    wrap.clientWidth / 2,
    wrap.clientHeight / 2
  );
};

// Mouse wheel zoom

board.addEventListener("wheel", e => {
  e.preventDefault();

  const r = wrap.getBoundingClientRect();

  zoomAt(
    e.deltaY < 0 ? 1.1 : 1 / 1.1,
    e.clientX - r.left,
    e.clientY - r.top
  );
}, { passive: false });

// Copy and paste

function copy() {
  if (!selected.size) return;

  const components = circuit.components.filter(
    c => selected.has(c.id)
  );

  const wires = circuit.wires.filter(
    w =>
      selected.has(w.from.component) &&
      selected.has(w.to.component)
  );

  clipboard = {
    components: clone(components),
    wires: clone(wires)
  };

  setStatus("Selection copied");
}

function paste() {
  if (!clipboard || !clipboard.components.length) return;

  saveHistory();

  const map = new Map();

  const components = clipboard.components.map(c => {
    const n = clone(c);

    map.set(c.id, uid());

    n.id = map.get(c.id);
    n.x += 40;
    n.y += 40;

    return n;
  });

  const wires = clipboard.wires.map(w => ({
    ...clone(w),
    id: uid(),
    from: {
      ...w.from,
      component: map.get(w.from.component)
    },
    to: {
      ...w.to,
      component: map.get(w.to.component)
    }
  }));

  circuit.components.push(...components);
  circuit.wires.push(...wires);

  selected = new Set(
    components.map(c => c.id)
  );

  render();

  setStatus("Components pasted");
}

function duplicate() {
  copy();
  paste();
}

// Keyboard shortcuts

document.addEventListener("keydown", e => {
  const tag = e.target.tagName;

  if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) {
    return;
  }

  if (isRunning()) {
    if (e.code === "Space") {
      e.preventDefault();
      pause();
    }
    return;
  }

  if (e.key === "Delete" || e.key === "Backspace") {
    if (selectedWire) {
      saveHistory();

      circuit.wires = circuit.wires.filter(
        w => w.id !== selectedWire
      );

      selectedWire = null;
      render();
    } else {
      deleteSelected();
    }
  }

  if (e.key.toLowerCase() === "r") {
    rotateSelected();
  }

  if (e.key === "Escape") {
    placing = null;
    wireStart = null;
    drag = null;
    selectRect = null;

    document.querySelectorAll(".part").forEach(b => {
      b.classList.remove("active");
    });

    render();
    setStatus("Operation cancelled");
  }

  if (e.code === "Space") {
    e.preventDefault();
    run();
  }

  if ((e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === "z") {
    e.preventDefault();
    undo();
  }

  if ((e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === "y") {
    e.preventDefault();
    redo();
  }

  if ((e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === "s") {
    e.preventDefault();
    $("saveBtn").click();
  }

  if ((e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === "d") {
    e.preventDefault();
    duplicate();
  }

  if ((e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === "c") {
    copy();
  }

  if ((e.ctrlKey || e.metaKey) &&
      e.key.toLowerCase() === "v") {
    paste();
  }
});

// Double-click component to inspect

board.addEventListener("dblclick", e => {
  const node = e.target.closest("[data-node]");

  if (!node) return;

  selected = new Set([node.dataset.node]);

  render();

  $("propName")?.focus();
});

// Initialization

function init() {
  syncRunUI();

  const saved =
    localStorage.getItem("gatecraft-autosave") ||
    localStorage.getItem("gatecraft-project");

  if (saved) {
    try {
      const data = JSON.parse(saved);

      validateImport(data);
      circuit = data;
    } catch (err) {
      console.warn("Saved project could not be loaded:", err);
    }
  }

  $("speedOut").textContent = "5/s";

  render();
}

init();

})();



