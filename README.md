
# GateCraft Lite — Digital Logic Simulator

A browser-based digital logic circuit simulator built using **HTML5, CSS3, Vanilla JavaScript, SVG, and localStorage**.

GateCraft Lite provides a visual workspace for creating digital circuits, connecting logic gates, and simulating their behavior using a deterministic, double-buffered tick engine.

No frameworks, graph libraries, or external runtime dependencies are required.

---

## 1. Project Structure

All project files are stored in one directory. No nested folders are required.

```text
GateCraft-Lite/
│
├── index.html
├── gatecraft.css
├── engine.js
├── app.js
├── README.md
├── tests.js
├── MANUAL-TESTS.md
│
└── Example projects/
    └── half-adder.json
```

### Main files

| File | Purpose |
|---|---|
| `index.html` | Application structure and interface |
| `gatecraft.css` | Styling and workspace appearance |
| `engine.js` | Digital logic evaluation engine |
| `app.js` | Circuit editor and simulation controls |
| `README.md` | Project documentation |
| `tests.js` | Engine tests |
| `MANUAL-TESTS.md` | Manual testing instructions |

**Important:** The HTML must load the correct stylesheet filename. If your stylesheet is named `style.css` instead of `gatecraft.css`, update the reference in `index.html`.

---

## 2. Running the Application

### Option 1: Open directly

Open `index.html` in a modern browser.

### Option 2: Run using Python

Open a terminal in the project directory and execute:

```bash
python -m http.server 8000
```

Open:

```text
http://localhost:8000
```

---

## 3. Features

### Circuit editor

- Fixed 20 px grid.
- SVG-based circuit symbols.
- Input and output pins.
- Orthogonal wire connections.
- Signal-state colors.
- Component placement and movement.
- Multi-component selection.
- Component rotation.
- Component deletion.
- Component naming and inspection.

### Supported components

| Component | Description |
|---|---|
| AND | Logical AND gate |
| OR | Logical OR gate |
| NOR | Logical NOR gate |
| NOT | Logical inverter |
| XOR | Exclusive OR gate |
| TOGGLE | Manual digital input |
| LED | Digital output indicator |

### Wiring system

- Output-to-input connections.
- One driver per input pin.
- Multiple destinations per output.
- Wire selection and deletion.
- Automatic wire cleanup when deleting components.

### Simulation

- Run simulation.
- Pause simulation.
- Single-step execution.
- Adjustable simulation speed.
- Double-buffered evaluation.
- Deterministic digital ticks.
- Unknown logic state (`X`).
- Feedback circuit support.

### Project management

- JSON import.
- JSON export.
- Local autosave.
- Manual local save.
- Undo and redo.
- Component copy and paste.
- Group duplication.

---

## 4. Wiring Instructions

1. Select a component from the component library.
2. Click an empty location on the workspace.
3. Place additional components as required.
4. Click the output pin on the right side of a component.
5. Click the destination input pin on the left side.
6. Connect the remaining gates and output LEDs.
7. Press the Play button to start simulation.

An output can connect to multiple inputs, but an individual input accepts only one driver.

To remove a wire, Shift-click it or select it and press Delete.

---

## 5. Simulation Engine

The simulation engine is implemented in `engine.js`.

The engine is exposed through:

```js
window.GateCraftEngine = {
  Engine,
  evaluate,
  clone
};
```

The engine uses deterministic, double-buffered evaluation.

Each simulation tick follows five stages:

1. Snapshot all existing wire values into `previous`.
2. Read component inputs from the previous tick.
3. Evaluate all component outputs.
4. Calculate the next wire values.
5. Commit all wire values atomically.

### Why double buffering?

Without double buffering, a gate could read an output that another gate has already updated during the same simulation tick.

This can make circuit behavior dependent on component iteration order.

GateCraft avoids this by calculating every output before updating any wire.

Feedback therefore propagates over successive ticks instead of recursively evaluating connected components.

### Logic states

| State | Meaning |
|---|---|
| `0` | LOW |
| `1` | HIGH |
| `X` | UNKNOWN |

---

## 6. Preset Circuits

### Half Adder

The Half Adder preset contains:

- Two toggle inputs.
- One XOR gate.
- One AND gate.
- Two LED outputs.

Logic:

```text
SUM   = A XOR B
CARRY = A AND B
```

### SR Latch

The SR Latch preset contains:

- SET input.
- RESET input.
- Two cross-coupled NOR gates.
- Two output LEDs.

The cross-coupled gates demonstrate feedback behavior using discrete simulation ticks.

The NOR gates are evaluated directly by the engine.

---

## 7. JSON Project Format

GateCraft uses a JSON-based project format.

Example:

```json
{
  "format": "gatecraft-lite",
  "version": 1,
  "projectName": "Half Adder",
  "components": [
    {
      "id": "n1",
      "type": "TOGGLE",
      "x": 100,
      "y": 100,
      "rotation": 0,
      "name": "A",
      "inputs": [],
      "value": 0
    }
  ],
  "wires": [],
  "settings": {
    "tickSpeed": 5
  }
}
```

### Import validation

The application validates:

- Project format.
- Project version.
- Component records.
- Component types.
- Unique component and wire IDs.
- Wire endpoint references.
- Destination input pins.

Imported component IDs are preserved.

New IDs are generated by checking existing component and wire IDs to avoid collisions.

---

## 8. Multi-Selection

GateCraft supports selecting and editing multiple components.

- Ctrl-click or Shift-click to add or remove components.
- Drag on empty workspace to select a group.
- Drag selected components to move the group.
- Ctrl+C to copy.
- Ctrl+V to paste.
- Ctrl+D to duplicate.
- Delete to remove selected components.

When copying components, only wires connecting two copied components are included.

Pasted components and wires receive new IDs, and internal wire references are remapped.

---

## 9. Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| Delete / Backspace | Delete selection |
| R | Rotate selection 90° |
| Space | Run simulation |
| Space while running | Pause simulation |
| Escape | Cancel current operation |
| Ctrl+Z | Undo |
| Ctrl+Y | Redo |
| Ctrl+S | Save locally |
| Ctrl+D | Duplicate |
| Ctrl+C | Copy |
| Ctrl+V | Paste |
| Middle mouse drag | Pan workspace |
| Mouse wheel | Zoom |

---


## 10. Implementation Walkthrough and Design Questions

### Question 01 — Explain two simulation ticks of the SR latch. Why does double buffering matter?

The SR latch consists of two cross-coupled NOR gates, a SET input, and a RESET input.

The simulation uses previous wire values to calculate the next state. All outputs are calculated before wires are updated.

#### A. SR latch preset implementation

The following code creates the SR latch preset in `app.js`.

```javascript
function loadPreset(name) {
  if (isRunning()) return;

  stop();
  saveHistory();

  circuit.components = [];
  circuit.wires = [];
  selected.clear();

  if (name === "sr") {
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

    const wire = (source, destination, pin = 0) => {
      circuit.wires.push({
        id: uid(),
        from: {
          component: source.id,
          pin: 0
        },
        to: {
          component: destination.id,
          pin
        },
        value: "X"
      });
    };

    wire(s, g1, 0);
    wire(g2, g1, 1);
    wire(r, g2, 0);
    wire(g1, g2, 1);

    circuit.projectName = "SR Latch";
  }

  render();
}
```

#### B. Simulation tick implementation

This is the UI-level `step()` function in `app.js`.

```javascript
function step() {
  const snapshot = clone(circuit);

  engine.step(snapshot);

  circuit.wires.forEach(w => {
    const sw = snapshot.wires.find(
      x => x.id === w.id
    );

    w.value = sw?.value ?? "X";
  });

  circuit.components.forEach(c => {
    const sc = snapshot.components.find(
      x => x.id === c.id
    );

    if (c.type === "LED") {
      c.value = sc?.value ?? "X";
    }
  });

  render();

  setStatus(`Simulation tick ${engine.tick}`);
}
```

#### C. Double-buffered engine implementation

The following code shows how `engine.js` calculates the next state.

```javascript
step(circuit) {
  const comps = circuit.components;
  const wires = circuit.wires;

  // Buffer 1: previous wire values
  const previous = new Map(
    wires.map(w => [w.id, state(w.value)])
  );

  const pinValues = new Map();

  // Read all inputs from previous tick
  for (const c of comps) {
    (c.inputs || []).forEach((p, i) => {
      const w = wires.find(
        x =>
          x.to.component === c.id &&
          x.to.pin === i
      );

      pinValues.set(
        c.id + ":" + i,
        w ? previous.get(w.id) : "X"
      );
    });
  }

  // Buffer 2: calculate all outputs
  const nextOutputs = new Map();

  for (const c of comps) {
    const ins = (c.inputs || []).map(
      (_, i) => pinValues.get(c.id + ":" + i) ?? "X"
    );

    if (c.type === "TOGGLE") {
      nextOutputs.set(c.id, c.value);
    } else if (c.type === "LED") {
      nextOutputs.set(c.id, null);
    } else {
      nextOutputs.set(c.id, evaluate(c.type, ins));
    }
  }

  // Calculate all next wire values
  const nextWireValues = new Map();

  for (const w of wires) {
    nextWireValues.set(
      w.id,
      nextOutputs.get(w.from.component) ?? "X"
    );
  }

  // Atomic commit
  for (const w of wires) {
    w.value = nextWireValues.get(w.id);
  }

  // Update LED outputs
  for (const c of comps) {
    if (c.type === "LED") {
      const w = wires.find(
        x => x.to.component === c.id
      );

      c.value = w
        ? nextWireValues.get(w.id)
        : "X";
    }
  }

  this.tick++;

  this.history.push({
    tick: this.tick,
    values: Object.fromEntries(
      wires.map(w => [w.id, w.value])
    )
  });

  if (this.history.length > 2000) {
    this.history.shift();
  }

  return this.history[this.history.length - 1];
}
```

#### D. Two-tick explanation

Assume SET = 1 and RESET = 0.

**Tick 1**

- The engine snapshots the previous wire values.
- Both feedback wires initially contain `X`.
- The upper and lower NOR gates evaluate using their previous inputs.
- Both NOR outputs remain `X`.
- SET and RESET values are propagated to their respective input wires.
- All wire values are committed together.

**Tick 2**

- The upper NOR receives `[1, X]`.
- Its output becomes `0`, because one input is HIGH.
- The lower NOR receives `[0, X]`.
- Its output remains `X`.
- The next wire values are committed together.

In subsequent ticks, the known output propagates through the feedback connection and the latch can settle.

#### E. Why does double buffering matter?

Without double buffering, one gate might update a wire before another gate has evaluated its inputs.

This would allow the second gate to read a new value during the same tick.

The simulation could then depend on the order in which components appear in the component array.

Double buffering prevents this problem by ensuring:

- Every gate reads previous-tick values.
- Every output is calculated before any wire changes.
- All wire updates happen atomically.
- Feedback propagates consistently across successive ticks.

---

### Question 02 — How does deleting a gate remove its connected wires, and how are imported ID collisions prevented?

#### A. Component deletion implementation

The `deleteSelected()` function in `app.js` removes selected components and their connected wires.

```javascript
function deleteSelected() {
  if (isRunning() || !selected.size) return;

  saveHistory();

  const ids = new Set(selected);

  // Delete selected components
  circuit.components = circuit.components.filter(
    c => !ids.has(c.id)
  );

  // Delete all wires connected to selected components
  circuit.wires = circuit.wires.filter(
    w =>
      !ids.has(w.from.component) &&
      !ids.has(w.to.component)
  );

  selected.clear();

  render();

  setStatus(
    "Selected components and attached wires deleted"
  );
}
```

#### B. How does deletion work?

Suppose a gate has three connected wires.

When the gate is selected and deleted:

1. `saveHistory()` stores the previous circuit state.
2. A Set stores the IDs of selected components.
3. The component is removed from `circuit.components`.
4. All wires connected to the component are removed from `circuit.wires`.
5. The selection is cleared.
6. `render()` redraws the workspace.
7. The validation system checks the updated circuit.

All three connected wires disappear, regardless of whether they enter or leave the gate.

Unrelated components and wires remain unchanged.

#### C. Unique ID generation

The application uses the following `uid()` function.

```javascript
const uid = () => {
  let id;

  do {
    id = "n" +
      Math.random().toString(36).slice(2, 9);

  } while (
    circuit.components.some(c => c.id === id) ||
    circuit.wires.some(w => w.id === id)
  );

  return id;
};
```

Before returning an ID, the function checks both component IDs and wire IDs.

If the generated ID already exists, another ID is generated.

This prevents newly created components and wires from accidentally reusing existing IDs.

#### D. Import validation

The `validateImport()` function checks imported project data.

```javascript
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

  // Validate components
  for (const c of data.components) {
    if (
      !c.id ||
      ids.has(c.id) ||
      !types[c.type] ||
      !Number.isFinite(c.x) ||
      !Number.isFinite(c.y) ||
      !Array.isArray(c.inputs)
    ) {
      throw Error("Invalid component record");
    }

    ids.add(c.id);
  }

  // Validate wires
  for (const w of data.wires) {
    if (
      !w.id ||
      ids.has(w.id) ||
      !ids.has(w.from?.component) ||
      !ids.has(w.to?.component)
    ) {
      throw Error("Invalid wire reference");
    }

    const destination = data.components.find(
      c => c.id === w.to.component
    );

    if (
      !destination ||
      !Number.isInteger(w.to.pin) ||
      w.to.pin < 0 ||
      w.to.pin >= destination.inputs.length
    ) {
      throw Error("Invalid destination pin");
    }

    ids.add(w.id);
  }

  return true;
}
```

#### E. Importing a project

After validation, the project is cloned into the active circuit.

```javascript
function importObject(data) {
  if (isRunning()) {
    throw Error("Pause simulation before importing");
  }

  validateImport(data);

  stop();
  saveHistory();

  circuit = clone(data);

  selected.clear();
  selectedWire = null;

  engine.reset();

  render();
  markDirty();

  setStatus("Project imported successfully");
}
```

#### F. Why is ID validation important?

ID validation prevents:

- Duplicate component IDs.
- Duplicate wire IDs.
- Wires referencing nonexistent components.
- Invalid destination pins.
- Accidental ID reuse after importing projects.

Imported IDs are retained, while newly created components and wires receive fresh IDs through `uid()`.

---

## 11. Screenshots and Demonstration

Capture screenshots directly from the running application.

Recommended screenshots:

1. `gatecraft-overview.png` — Circuit workspace with connected gates.
2. `gatecraft-running.png` — Running simulation.
3. `gatecraft-sr-latch.png` — Cross-coupled SR latch.

Place the screenshots in the project root.

Then add:

```md
![GateCraft workspace](gatecraft-overview.png)

![GateCraft running simulation](gatecraft-running.png)

![GateCraft SR latch](gatecraft-sr-latch.png)
```

Screenshots should be actual captures of the application, not illustrative mockups.

---

## 12. Testing

Run the test suite using:

```bash
node tests.js
```

The test suite should cover:

- AND gate truth table.
- OR gate truth table.
- NOT gate truth table.
- XOR gate truth table.
- NOR gate truth table.
- Unknown (`X`) logic propagation.
- Double-buffered simulation.
- Feedback circuit behavior.

Manual testing instructions are available in:

```text
MANUAL-TESTS.md
```

---

## 13. Known Limitations

GateCraft Lite is a focused digital logic simulator.

The current implementation does not include:

- JK, D, or T flip-flops.
- Counters.
- Clock components.
- Waveform visualization.
- Truth-table interface.
- Arbitrary multi-output integrated circuits.
- HDL or transistor-level simulation.
- Automated browser UI testing.

The SR latch is a discrete-tick feedback demonstration, not a complete event-driven hardware description language simulator.

Some advanced editing and history features may require further refinement.

---

## 14. Future Improvements

Possible future additions include:

- Digital clock component.
- D flip-flop and JK flip-flop.
- Seven-segment display.
- Binary counters.
- Waveform viewer.
- Truth-table generator.
- Circuit validation improvements.
- More simulation controls.
- Improved zoom and pan.
- Automated browser testing.

---

## 15. Technologies Used

- HTML5
- CSS3
- JavaScript (ES6+)
- SVG
- Browser localStorage
- JSON

No external frameworks or runtime dependencies.

---

## License

This project can be distributed with an appropriate open-source license selected by the project owner.
