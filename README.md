# GateCraft Lite — Digital Logic Simulator

A browser-based, digital-only schematic workbench built with **HTML5, CSS3, vanilla JavaScript, SVG and localStorage**. No frameworks, graph packages, or external runtime dependencies.

## Project layout (flat files only)\nAll files are in one directory; there are no nested folders. `index.html` loads `gatecraft.css`, `engine.js`, and `app.js`. Example JSON files and test scripts are also kept beside the entrypoint.\n\n## Run locally
Open `index.html` in a modern browser. For a local static server, run `python -m http.server 8000` from this directory and visit `http://localhost:8000`.

## Included features
- Fixed 20 px grid, SVG symbols, pins, orthogonal wires and signal-state colors.
- AND, OR, NOT, XOR, Toggle Input and LED Output.
- Click-to-place, drag-to-move, multi-select (Ctrl/Shift-click or drag rectangle), rotate, delete.
- Output-pin → input-pin wiring; one driver per input; fan-out supported.
- Run, pause, single-step and adjustable tick rate.
- Double-buffered tick engine; no recursive `getOutput()` propagation.
- Half-adder and cross-coupled SR-latch presets.
- JSON import/export, local autosave, basic undo/redo and group copy/paste.
- Floating-input and graph-integrity warnings.

## Wiring
Choose a part in the left library and click the board. Start a wire by clicking a component's output pin (right side), then finish on an input pin (left side). Click a wire to select it; Shift-click it or select it and press Delete to remove it. A source output can fan out to multiple destination inputs, but an input accepts only one driver.

## Simulation engine
`engine.js` exports `GateCraftEngine.Engine`. On each `step(circuit)`:
1. Snapshot all current wire values into `previous`.
2. Resolve every component input from that snapshot.
3. Evaluate every component output into `nextOutputs`.
4. Derive all `nextWireValues`.
5. Commit wire values only after all outputs have been evaluated.

Because no component recursively asks another component for its current output, cross-coupled feedback cannot cause a JavaScript call-stack overflow. This is a synchronous, discrete-tick logic model: feedback settles over successive ticks. The simple GateCraft Lite model uses `X` for unresolved/floating values. Toggle inputs are explicit sources.

## JSON format
```json
{
  "format": "gatecraft-lite",
  "version": 1,
  "projectName": "Half Adder",
  "components": [
    {"id":"n1","type":"TOGGLE","x":100,"y":100,"rotation":0,"name":"A","inputs":[],"value":0}
  ],
  "wires": [
    {"id":"w1","from":{"component":"n1","pin":0},"to":{"component":"n2","pin":0},"value":"X"}
  ],
  "settings": {"tickSpeed":5}
}
```
Import validates format/version, unique IDs, component types and wire endpoint references before replacing the current board. Imported IDs are retained; the ID generator checks existing component and wire IDs before returning a new ID, preventing collisions.

## Multi-selection
Ctrl-click or Shift-click components to add/remove them from the selection. Drag on empty board space to marquee-select. Drag a selected component to move the selected group. Ctrl+C / Ctrl+V copies components and only internal wires; pasted components and wires receive fresh IDs and internal endpoints are remapped. Delete removes selected components and every wire attached to them.

## Shortcuts
| Key | Action |
|---|---|
| Delete / Backspace | Delete selection |
| R | Rotate selection 90° |
| Space | Run / pause |
| Escape | Cancel placement or wire |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl+S | Save locally |
| Ctrl+D / Ctrl+C / Ctrl+V | Duplicate / copy / paste |
| Middle mouse drag | Pan |
| Mouse wheel | Zoom in / out |

## Presets
- **Half Adder:** A XOR B → SUM and A AND B → CARRY.
- **SR Latch:** cross-coupled NOR topology (the lite evaluator represents this preset with inverted OR gates).


## Implementation walkthrough and design questions

> **Function-name note:** The current implementation does not define a function literally named `stepSimulation`. The UI-level simulation tick function is `step()` in `app.js`; it delegates the logic evaluation to `engine.step(snapshot)` in `engine.js`. The walkthrough below uses those actual function and variable names.

### Question 01 — Two simulation ticks of the SR latch

The SR-latch preset is built in `loadPreset("sr")` in `app.js`. It creates two toggle inputs (`s` and `r`) and two cross-coupled gates (`g1` and `g2`). The gates are stored as `OR` components with `invert: true`; immediately before evaluation, `step()` converts those snapshot components to `NOR`:

```js
function step() {
  const snapshot = clone(circuit);
  for (const c of snapshot.components) {
    if (c.invert) c.type = "NOR";
  }
  engine.step(snapshot);
  // Copy the evaluated wire values and LED values back to the visible circuit.
}
```

The logic itself is in `Engine.step(circuit)` in `engine.js`. For each tick it uses these buffers:

- `previous`: a `Map` containing the value of every wire at the start of the tick.
- `pinValues`: the input values read from `previous`.
- `nextOutputs`: the output calculated for every component.
- `nextWireValues`: the value each wire should receive after this tick's calculations.

Assume SET is changed to `1` and RESET remains `0`. The SR latch begins with its feedback wires unresolved (`"X"`). Its state therefore settles over multiple discrete ticks:

**Tick 1 — capture source values, feedback still unknown**

1. `step()` clones `circuit` into `snapshot` and changes the two `invert` gates in that snapshot to `NOR`.
2. `Engine.step()` copies the current wire values into `previous`. At startup, the cross-coupled feedback wires are `"X"`.
3. Each gate reads its inputs from `previous`, not from a wire that another gate has just updated. With an unknown feedback input, both NOR outputs remain `"X"`.
4. `nextOutputs` contains SET toggle output `1`, RESET toggle output `0`, and `"X"` for both NOR gates.
5. `nextWireValues` is built for every wire. The SET and RESET wires become `1` and `0`; the two feedback wires remain `"X"`.
6. Only after all outputs are known does the engine commit `nextWireValues` into `wires`.

**Tick 2 — the SET value reaches the upper NOR gate**

1. A fresh `previous` map now contains SET=`1`, RESET=`0`, and both feedback wires=`"X"`.
2. The upper NOR receives `[1, "X"]`, so its output is `0` (`NOR` is definitely low when any input is high).
3. The lower NOR receives `[0, "X"]`, so its output remains `"X"` because the feedback input is still unresolved.
4. `nextWireValues` is calculated for all wires and then committed together. The upper NOR's output wire becomes `0`; the lower output remains `"X"`.
5. A following tick propagates that known `0` through the lower NOR, allowing the feedback pair to settle to a definite state.

The visible `circuit` is updated by the `step()` wrapper after `engine.step(snapshot)` returns: it copies each evaluated wire value from `snapshot.wires` back to the matching live wire, then copies LED values and calls `render()`.

**Why the second buffer matters:** If a gate wrote its new output directly into a shared wire while other gates were still being evaluated, a later gate in the component array could read that new value in the *same* tick. The result would depend on component iteration order. In a cross-coupled latch, one side could see the other side's new state while the other side sees an old state, creating an unintended same-tick propagation/race. The `previous` snapshot plus `nextOutputs`/`nextWireValues` makes every gate evaluate against the same start-of-tick state and commits the result atomically.

### Question 02 — Deleting a gate and preventing imported-ID collisions

The deletion path is `deleteSelected()` in `app.js`. For a gate with three connected wires, it performs these operations:

1. `saveHistory()` stores a deep copy of the current `circuit` in `undoStack` and calls `markDirty()` so the autosave is updated.
2. `ids` is a `Set` containing the IDs of the selected component(s).
3. `circuit.components = circuit.components.filter(...)` removes the selected gate records.
4. `circuit.wires = circuit.wires.filter(...)` removes every wire whose `from.component` **or** `to.component` is in `ids`. Therefore all three wires attached to the deleted gate are removed, whether they enter or leave it. Wires between unrelated components are retained.
5. `selected.clear()` removes the deleted gate from the selection state.
6. `render()` clears and rebuilds the SVG wire and node layers from the updated `circuit`, updates component/wire counts, redraws the inspector, and runs `validate()`. The deleted gate and its three wires consequently disappear from the workspace, and dangling-wire validation is recalculated.
7. The status line reports that the selected components and attached wires were deleted.

The deletion is also undoable because `saveHistory()` ran before modifying the circuit.

**Imported IDs:** `importObject(data)` first calls `validateImport(data)`, which rejects missing or duplicate IDs and checks that every wire endpoint refers to an imported component. It then deep-clones the imported data into `circuit`, retaining the imported IDs.

New components and wires are assigned IDs by the `uid()` function in `app.js`:

```js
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
```

`addComponent()` uses `uid()` for a new component, and `addWire()` uses it for a new wire. Preset creation and copy/paste also call `uid()`. Because the generator checks both the current component IDs and wire IDs before returning an ID, it retries if a generated ID already exists—including IDs loaded from imported JSON. `validateImport()` also rejects duplicates already present inside the imported file.

### Screenshots / recording for the repository

The README should show evidence captured from the running application, rather than illustrative mockups. Capture at least:

- **Workspace overview:** a circuit with connected gates and LEDs.
- **Running simulation:** the same circuit while the RUNNING indicator is visible and the editing controls are locked.
- **SR latch:** the cross-coupled NOR preset, ideally showing the SET/RESET controls and feedback wires.

Save the captures as `gatecraft-overview.png`, `gatecraft-running.png`, and `gatecraft-sr-latch.png` in the repository root, then add them below this section with Markdown image links, for example:

```md
![GateCraft workspace](gatecraft-overview.png)
![GateCraft running state](gatecraft-running.png)
![GateCraft SR latch preset](gatecraft-sr-latch.png)
```

If you prefer a short screen recording, add `gatecraft-demo.mp4` to the repository and link it here. Do not commit a screenshot until it has been captured from the actual app; the filenames above are suggested capture names, not existing assets.

## Tests
Run `node tests.js` from the project root. The test runner covers gate truth tables and double-buffered engine stepping. Manual interaction checks are listed in `MANUAL-TESTS.md`.

## Known limitations
This is the focused GateCraft Lite checkpoint implementation, not the full expanded GateCraft specification. It does not yet include JK/D/T flip-flops, counters, waveform canvas, truth-table UI, clock component, arbitrary multi-output ICs, zoom wheel, full command-based history for every gesture, or automated browser UI tests. The SR latch is a tick-based cross-coupled gate demonstration; it is not an event-driven HDL simulator. Screenshot/recording assets and deployment must be added by the repository owner after running it in their browser.
