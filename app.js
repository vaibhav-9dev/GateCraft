
/* GateCraft deterministic double-buffered digital engine */

(() => {
  "use strict";

  const clone = x => JSON.parse(JSON.stringify(x));

  const state = v =>
    v === 0 || v === 1 ? v : "X";

  function evaluate(type, inputs) {
    const vals = inputs.map(state);

    switch (type) {
      case "NOT":
        return vals[0] === "X" ? "X" : 1 - vals[0];

      case "AND":
        if (vals.includes(0)) return 0;
        return vals.every(v => v === 1) ? 1 : "X";

      case "OR":
        if (vals.includes(1)) return 1;
        return vals.every(v => v === 0) ? 0 : "X";

      case "NOR": {
        if (vals.includes(1)) return 0;
        if (vals.every(v => v === 0)) return 1;
        return "X";
      }

      case "XOR":
        if (vals.includes("X")) return "X";
        return vals.reduce((p, v) => p ^ v, 0);

      default:
        return "X";
    }
  }

  class Engine {
    constructor() {
      this.tick = 0;
      this.running = false;
      this.history = [];
    }

    reset() {
      this.tick = 0;
      this.history = [];
      this.running = false;
    }

    step(circuit) {
      const comps = circuit.components;
      const wires = circuit.wires;

      const previous = new Map(
        wires.map(w => [w.id, state(w.value)])
      );

      const pinValues = new Map();

      // Read all inputs from previous tick.
      for (const c of comps) {
        (c.inputs || []).forEach((_, i) => {
          const w = wires.find(
            x => x.to.component === c.id &&
                 x.to.pin === i
          );

          pinValues.set(
            c.id + ":" + i,
            w ? previous.get(w.id) : "X"
          );
        });
      }

      // Calculate every output before updating wires.
      const outputs = new Map();

      for (const c of comps) {
        const inputs = (c.inputs || []).map(
          (_, i) => pinValues.get(c.id + ":" + i) ?? "X"
        );

        if (c.type === "TOGGLE") {
          outputs.set(c.id, state(c.value));
        } else if (c.type === "LED") {
          outputs.set(c.id, null);
        } else {
          outputs.set(c.id, evaluate(c.type, inputs));
        }
      }

      const next = new Map();

      for (const w of wires) {
        next.set(
          w.id,
          outputs.get(w.from.component) ?? "X"
        );
      }

      // Atomic wire update.
      for (const w of wires) {
        w.value = next.get(w.id);
      }

      // Update LED display.
      for (const c of comps) {
        if (c.type === "LED") {
          const w = wires.find(
            x => x.to.component === c.id
          );

          c.value = w ? next.get(w.id) : "X";
        }
      }

      this.tick++;

      const result = {
        tick: this.tick,
        values: Object.fromEntries(
          wires.map(w => [w.id, w.value])
        )
      };

      this.history.push(result);

      if (this.history.length > 2000) {
        this.history.shift();
      }

      return result;
    }
  }

  window.GateCraftEngine = {
    Engine,
    evaluate,
    clone
  };

})();
