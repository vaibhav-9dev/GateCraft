/* GateCraft deterministic, double-buffered digital tick engine. */
(() => {
  const clone = x => JSON.parse(JSON.stringify(x));
  const state = v => v === 0 || v === 1 ? v : "X";
  function evaluate(type, a) {
    const vals = a.map(state);
    if (type === "NOT") return vals[0] === "X" ? "X" : 1 - vals[0];
    if (type === "AND") return vals.includes(0) ? 0 : vals.every(v => v === 1) ? 1 : "X";
    if (type === "OR") return vals.includes(1) ? 1 : vals.every(v => v === 0) ? 0 : "X";
    if (type === "NOR") { const v = vals.includes(1) ? 1 : vals.every(x => x === 0) ? 0 : "X"; return v === "X" ? "X" : 1-v; }
    if (type === "XOR") return vals.some(v => v === "X") ? "X" : vals.reduce((p,v)=>p^v,0);
    return "X";
  }
  class Engine {
    constructor(){ this.tick=0; this.running=false; this.history=[]; }
    reset(){ this.tick=0; this.history=[]; }
    step(circuit) {
      const comps=circuit.components, wires=circuit.wires;
      const previous=new Map(wires.map(w=>[w.id,state(w.value)]));
      const pinValues=new Map();
      // Input pins read the value on their incoming wire from the PREVIOUS tick.
      for(const c of comps) (c.inputs||[]).forEach((p,i)=>{
        const w=wires.find(x=>x.to.component===c.id && x.to.pin===i);
        pinValues.set(c.id+":"+i,w?previous.get(w.id):"X");
      });
      // All outputs are computed before any wire is changed: no recursive traversal.
      const nextOutputs=new Map();
      for(const c of comps) {
        const ins=(c.inputs||[]).map((_,i)=>pinValues.get(c.id+":"+i) ?? "X");
        if(c.type==="TOGGLE") nextOutputs.set(c.id,c.value);
        else if(c.type==="LED") nextOutputs.set(c.id,null);
        else nextOutputs.set(c.id,evaluate(c.type,ins));
      }
      const nextWireValues=new Map();
      for(const w of wires) nextWireValues.set(w.id,nextOutputs.get(w.from.component) ?? "X");
      // Atomic commit after the entire circuit has been evaluated.
      for(const w of wires) w.value=nextWireValues.get(w.id);
      for(const c of comps) if(c.type==="LED") {
        const w=wires.find(x=>x.to.component===c.id);
        c.value=w?nextWireValues.get(w.id):"X";
      }
      this.tick++;
      this.history.push({tick:this.tick,values:Object.fromEntries(wires.map(w=>[w.id,w.value]))});
      if(this.history.length>2000)this.history.shift();
      return this.history[this.history.length-1];
    }
  }
  window.GateCraftEngine={Engine,evaluate,clone};
})();