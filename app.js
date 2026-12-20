(() => {
"use strict";
const $=id=>document.getElementById(id), NS="http://www.w3.org/2000/svg", GRID=20;
const board=$("board"), wrap=$("boardWrap"), viewport=$("viewport"), wireLayer=$("wireLayer"), nodeLayer=$("nodeLayer"), previewLayer=$("previewLayer");
const engine=new GateCraftEngine.Engine();
let circuit={format:"gatecraft-lite",version:1,projectName:"Untitled Circuit",components:[],wires:[],settings:{tickSpeed:5}};
let selected=new Set(), selectedWire=null, placing=null, wireStart=null, drag=null, selectRect=null, pan=null, scale=1, offset={x:0,y:0}, timer=null, dirty=false, clipboard=null, undoStack=[],redoStack=[];
const types={AND:{ins:2,outs:1},OR:{ins:2,outs:1},NOT:{ins:1,outs:1},XOR:{ins:2,outs:1},TOGGLE:{ins:0,outs:1},LED:{ins:1,outs:0}};
const snap=n=>Math.round(n/GRID)*GRID, uid=()=>{let id;do{id="n"+Math.random().toString(36).slice(2,9)}while(circuit.components.some(c=>c.id===id)||circuit.wires.some(w=>w.id===id));return id;};
const clone=o=>JSON.parse(JSON.stringify(o));
function point(e){const r=board.getBoundingClientRect();return {x:snap((e.clientX-r.left-offset.x)/scale),y:snap((e.clientY-r.top-offset.y)/scale)}}
function screenPoint(x,y){return {x:x*scale+offset.x,y:y*scale+offset.y}}
function saveHistory(){undoStack.push(clone(circuit));if(undoStack.length>80)undoStack.shift();redoStack=[];markDirty();}
function markDirty(){dirty=true;$("dirtyState").textContent="MODIFIED";localStorage.setItem("gatecraft-autosave",JSON.stringify(circuit));}
function setStatus(s){$("statusMessage").textContent=s}
function isRunning(){return timer!==null}
function syncRunUI(){
 const running=isRunning();
 $("runState").classList.toggle("running",running);
 $("runLabel").textContent=running?"RUNNING":"STOPPED";
 $("runLabel").classList.toggle("active",running);
 $("playBtn").disabled=running;
 $("pauseBtn").disabled=!running;
 $("stepBtn").disabled=running;
 $("speedInput").disabled=false;
 ["newBtn","importBtn","undoBtn","redoBtn","clearBtn"].forEach(id=>$(id).disabled=running);
 document.querySelectorAll(".part[data-type],.part.preset").forEach(b=>b.disabled=running);
 $("toolMode").textContent=running?"SIMULATION · READ ONLY":(placing?"PLACE "+placing:"SELECT");
 $("boardWrap").classList.toggle("simulation-locked",running);
 $("inspectorContent").classList.toggle("simulation-locked",running);
 if(running) {
   placing=null;wireStart=null;drag=null;selectRect=null;
   document.querySelectorAll(".part").forEach(x=>x.classList.remove("active"));
   drawInspector();
 }
}
function addComponent(type,x,y,props={}){const d=types[type];if(!d)return;const c={id:uid(),type,x,y,rotation:0,name:type+"_"+(circuit.components.filter(n=>n.type===type).length+1),inputs:Array(d.ins).fill("X"),value:type==="TOGGLE"?0:"X",...props};circuit.components.push(c);return c;}
function pinPos(c,kind,index){let x,y;if(kind==="out"){x=c.x+40;y=c.y;}else{x=c.x-40;y=c.y+(index-(c.inputs.length-1)/2)*20;}const a=((c.rotation||0)%360+360)%360*Math.PI/180;const dx=x-c.x,dy=y-c.y;return {x:c.x+dx*Math.cos(a)-dy*Math.sin(a),y:c.y+dx*Math.sin(a)+dy*Math.cos(a)}}
function componentById(id){return circuit.components.find(c=>c.id===id)}
function render(){
 wireLayer.replaceChildren();nodeLayer.replaceChildren();previewLayer.replaceChildren();
 for(const w of circuit.wires){const a=componentById(w.from.component),b=componentById(w.to.component);if(!a||!b)continue;const p=pinPos(a,"out",0),q=pinPos(b,"in",w.to.pin),mid=snap((p.x+q.x)/2);const path=el("path",{d:`M${p.x},${p.y} H${mid} V${q.y} H${q.x}`,class:"wire "+(w.value===1?"high":w.value===0?"low":"unknown")+(selectedWire===w.id?" selected":""),"data-wire":w.id});wireLayer.append(path);}
 for(const c of circuit.components)drawNode(c);
 $("emptyHint").classList.toggle("hidden",circuit.components.length>0);
 $("counts").textContent=`${circuit.components.length} COMPONENTS · ${circuit.wires.length} WIRES`;
 $("boardName").textContent=circuit.projectName;drawInspector();validate();
}
function el(tag,attrs={},parent){const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);if(parent)parent.append(n);return n}
function drawNode(c){
 const g=el("g",{class:"node"+(selected.has(c.id)?" selected":""),transform:`translate(${c.x} ${c.y}) rotate(${c.rotation||0})`,"data-node":c.id},nodeLayer);
 if(c.type==="LED"){el("circle",{cx:0,cy:0,r:12,class:"led-glow "+(c.value===1?"high":"")},g);el("text",{x:0,y:29},g).textContent=c.name;drawPin(g,c,"in",0,-40,0);}
 else if(c.type==="TOGGLE"){el("rect",{x:-27,y:-15,width:54,height:30,rx:3,class:"body"},g);el("circle",{cx: c.value?12:-12,cy:0,r:8,class:c.value?"toggle-on":"toggle-off"},g);el("text",{x:0,y:29},g).textContent=c.name;drawPin(g,c,"out",0,40,0);}
 else {let shape;if(c.type==="NOT")shape="M-27 -19 H13 Q28 0 13 19 H-27 Z";else if(c.type==="AND")shape="M-27 -20 H-4 A20 20 0 0 1 -4 20 H-27 Z";else if(c.type==="OR")shape="M-27 -20 Q-3 -20 27 0 Q-3 20 -27 20 Q-10 0 -27 -20 Z";else shape="M-27 -20 Q-10 0 -27 20 Q-3 20 27 0 Q-3 -20 -27 -20 Z";
 el("path",{d:shape,class:"body"},g);el("text",{x:0,y:4},g).textContent=c.type;el("text",{x:0,y:33,class:"subtext"},g).textContent=c.name;
 c.inputs.forEach((_,i)=>drawPin(g,c,"in",i,-40,(i-(c.inputs.length-1)/2)*20));drawPin(g,c,"out",0,40,0);}
}
function drawPin(g,c,kind,index,x,y){let val=c.value;if(kind==="in"){const wire=circuit.wires.find(w=>w.to.component===c.id&&w.to.pin===index);val=wire?wire.value:"X";}const stateClass=val===1?"high":val===0?"low":"unknown";el("circle",{cx:x,cy:y,r:4,class:"pin "+stateClass,"data-pin":`${c.id}:${kind}:${index}`},g);}
function drawInspector(){const box=$("inspectorContent"),c=selected.size===1?componentById([...selected][0]):null;if(!c){box.innerHTML=selected.size?`<div class="inspector-empty">${selected.size} components selected.</div>`:'<div class="inspector-empty">Select a component to inspect its properties.</div>';return}
 box.innerHTML=`<div class="field"><label>REFERENCE / NAME</label><input id="propName" value="${esc(c.name)}"></div><div class="field"><label>COMPONENT TYPE</label><input class="readonly" readonly value="${c.type}"></div><div class="field"><label>INPUT PINS</label><input class="readonly" readonly value="${c.inputs.length}"></div><div class="field"><label>OUTPUT PINS</label><input class="readonly" readonly value="${types[c.type].outs}"></div>${c.type==="TOGGLE"?`<div class="field"><label>LOGIC STATE</label><select id="propValue"><option value="0" ${c.value===0?"selected":""}>LOW (0)</option><option value="1" ${c.value===1?"selected":""}>HIGH (1)</option></select></div>`:""}<div class="inspector-actions"><button id="rotateProp">Rotate 90°</button><button id="deleteProp">Delete</button></div>`;
 $("propName").disabled=isRunning();if($("propValue"))$("propValue").disabled=isRunning();
 $("rotateProp").disabled=isRunning();$("deleteProp").disabled=isRunning();
 $("propName").onchange=e=>{if(isRunning())return;saveHistory();c.name=e.target.value||c.type;render()};
 if($("propValue"))$("propValue").onchange=e=>{if(isRunning())return;saveHistory();c.value=+e.target.value;render()};
 $("rotateProp").onclick=()=>{if(!isRunning())rotateSelected()};
 $("deleteProp").onclick=()=>{if(!isRunning())deleteSelected()};
}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function validate(){const v=$("validation");const msgs=[];for(const c of circuit.components)if(c.type!=="TOGGLE"&&c.type!=="LED")for(let i=0;i<c.inputs.length;i++)if(!circuit.wires.some(w=>w.to.component===c.id&&w.to.pin===i))msgs.push({kind:"warn",text:`${c.name}: input ${i+1} is floating`});for(const w of circuit.wires)if(!componentById(w.from.component)||!componentById(w.to.component))msgs.push({kind:"error",text:"Dangling wire reference"});v.innerHTML=msgs.length?msgs.slice(0,8).map(m=>`<div class="validation-item ${m.kind}">${m.kind==="warn"?"!":"×"} ${esc(m.text)}</div>`).join(""):'<div class="validation-item ok">✓ No graph integrity errors</div>'}
function addWire(a,b){if(isRunning())return;if(a.component===b.component&&a.pin===b.pin)return;if(circuit.wires.some(w=>w.to.component===b.component&&w.to.pin===b.pin)){setStatus("Input already has a driver");return}const src=componentById(a.component),dst=componentById(b.component);if(!src||!dst||types[src.type].outs===0||b.pin>=dst.inputs.length){setStatus("Invalid pin connection");return}saveHistory();circuit.wires.push({id:uid(),from:a,to:b,value:"X"});wireStart=null;setStatus("Wire connected");render()}
function deleteSelected(){if(isRunning()||!selected.size)return;saveHistory();const ids=new Set(selected);circuit.components=circuit.components.filter(c=>!ids.has(c.id));circuit.wires=circuit.wires.filter(w=>!ids.has(w.from.component)&&!ids.has(w.to.component));selected.clear();render();setStatus("Selected components and attached wires deleted")}
function rotateSelected(){if(isRunning()||!selected.size)return;saveHistory();for(const id of selected){const c=componentById(id);if(c)c.rotation=((c.rotation||0)+90)%360}render()}
function loadPreset(name){if(isRunning())return;stop();saveHistory();circuit.components=[];circuit.wires=[];selected.clear();if(name==="half"){
 const a=addComponent("TOGGLE",100,100,{name:"A"}),b=addComponent("TOGGLE",100,220,{name:"B"}),x=addComponent("XOR",300,100,{name:"SUM"}),g=addComponent("AND",300,220,{name:"CARRY"}),l1=addComponent("LED",500,100,{name:"SUM_LED"}),l2=addComponent("LED",500,220,{name:"CARRY_LED"});
 const wire=(s,d,p=0)=>circuit.wires.push({id:uid(),from:{component:s.id,pin:0},to:{component:d.id,pin:p},value:"X"});wire(a,x,0);wire(b,x,1);wire(a,g,0);wire(b,g,1);wire(x,l1);wire(g,l2);circuit.projectName="Half Adder";
 }else{const s=addComponent("TOGGLE",100,100,{name:"SET"}),r=addComponent("TOGGLE",100,220,{name:"RESET"}),g1=addComponent("NOR",300,100,{name:"NOR_TOP"}),g2=addComponent("NOR",300,220,{name:"NOR_BOTTOM"});/* NOR is represented by OR with inversion in preset-compatible engine extension below */g1.type="OR";g2.type="OR";g1.invert=true;g2.invert=true;g1.inputs=["X","X"];g2.inputs=["X","X"];circuit.wires.push({id:uid(),from:{component:s.id,pin:0},to:{component:g1.id,pin:0},value:"X"},{id:uid(),from:{component:g2.id,pin:0},to:{component:g1.id,pin:1},value:"X"},{id:uid(),from:{component:r.id,pin:0},to:{component:g2.id,pin:0},value:"X"},{id:uid(),from:{component:g1.id,pin:0},to:{component:g2.id,pin:1},value:"X"});circuit.projectName="SR Latch (cross-coupled NOR)";}
 render();setStatus(name==="half"?"Half adder preset loaded":"SR latch preset loaded · use SET/RESET toggles and step");}
function step(){const snapshot=clone(circuit);for(const c of snapshot.components)if(c.invert)c.type="NOR";engine.step(snapshot);circuit.wires.forEach(w=>{const sw=snapshot.wires.find(x=>x.id===w.id);w.value=sw?.value??"X"});circuit.components.forEach(c=>{const sc=snapshot.components.find(x=>x.id===c.id);if(c.type==="LED")c.value=sc?.value??"X"});render();setStatus(`Simulation tick ${engine.tick}`)}
function run(){if(timer)return;const ms=1000/(+$("speedInput").value);timer=setInterval(step,ms);syncRunUI();setStatus("Simulation running · circuit editing locked") }
function stop(){if(timer)clearInterval(timer);timer=null;syncRunUI()}
function pause(){if(!timer)return;stop();setStatus("Simulation paused · editing enabled")}
function undo(){if(isRunning()||!undoStack.length)return;redoStack.push(clone(circuit));circuit=undoStack.pop();selected.clear();render();markDirty()}
function redo(){if(isRunning()||!redoStack.length)return;undoStack.push(clone(circuit));circuit=redoStack.pop();selected.clear();render();markDirty()}
function exportJSON(){const blob=new Blob([JSON.stringify(circuit,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=(circuit.projectName||"gatecraft").toLowerCase().replace(/[^a-z0-9]+/g,"-")+".json";a.click();URL.revokeObjectURL(url);setStatus("JSON exported")}
function validateImport(data){if(!data||data.format!=="gatecraft-lite"||data.version!==1||!Array.isArray(data.components)||!Array.isArray(data.wires))throw Error("Unsupported or malformed GateCraft project");const ids=new Set();for(const c of data.components){if(!c.id||ids.has(c.id)||!types[c.type]||!Number.isFinite(c.x)||!Number.isFinite(c.y)||!Array.isArray(c.inputs))throw Error("Invalid component record");ids.add(c.id)}for(const w of data.wires){if(!w.id||ids.has(w.id)||!ids.has(w.from?.component)||!ids.has(w.to?.component))throw Error("Invalid wire reference or duplicate ID");ids.add(w.id);const dst=data.components.find(c=>c.id===w.to.component);if(!dst||w.to.pin<0||w.to.pin>=dst.inputs.length)throw Error("Invalid destination pin")}return true}
function importObject(data){if(isRunning())throw Error("Pause the simulation before importing");validateImport(data);stop();saveHistory();circuit=clone(data);selected.clear();engine.reset();render();markDirty();setStatus("Project imported successfully")}
board.addEventListener("pointerdown",e=>{
 const p=point(e),pin=e.target.closest("[data-pin]"),node=e.target.closest("[data-node]"),wire=e.target.closest("[data-wire]");
 if(e.button===1){pan={x:e.clientX-offset.x,y:e.clientY-offset.y};board.setPointerCapture(e.pointerId);return}
 if(isRunning()){setStatus("Simulation is running · pause to edit the circuit");return}
 if(pin){const [id,kind,index]=pin.dataset.pin.split(":");if(kind==="out"){wireStart={component:id,pin:+index};setStatus("Wire started · click an input pin")}else if(wireStart)addWire(wireStart,{component:id,pin:+index});return}
 if(wire){selectedWire=wire.dataset.wire;selected.clear();render();return}
 if(placing){saveHistory();const c=addComponent(placing,p.x,p.y);placing=null;document.querySelectorAll(".part").forEach(x=>x.classList.remove("active"));$("toolMode").textContent="SELECT";selected=new Set([c.id]);render();setStatus(`${c.type} placed`);return}
 if(node){const id=node.dataset.node;if(e.ctrlKey||e.shiftKey){selected.has(id)?selected.delete(id):selected.add(id)}else if(!selected.has(id)){selected.clear();selected.add(id)}selectedWire=null;saveHistory();drag={start:p,orig:new Map([...selected].map(k=>{const c=componentById(k);return[k,{x:c.x,y:c.y}]})),moved:false};board.setPointerCapture(e.pointerId);render();return}
 selected.clear();selectedWire=null;selectRect={start:p,current:p};board.setPointerCapture(e.pointerId);render();
});
board.addEventListener("pointermove",e=>{const p=point(e);if(pan){offset={x:e.clientX-pan.x,y:e.clientY-pan.y};board.style.transformOrigin="0 0";board.style.backgroundPosition=`${offset.x}px ${offset.y}px`;render();return}if(drag){const dx=p.x-drag.start.x,dy=p.y-drag.start.y;if(dx||dy)drag.moved=true;for(const [id,o] of drag.orig){const c=componentById(id);if(c){c.x=o.x+dx;c.y=o.y+dy}}render();return}if(selectRect){selectRect.current=p;previewLayer.replaceChildren();const a=selectRect.start,b=p;el("rect",{x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(a.x-b.x),height:Math.abs(a.y-b.y),class:"selection-box"},previewLayer)}});
board.addEventListener("pointerup",()=>{if(pan)pan=null;if(drag){if(drag.moved){markDirty()}drag=null;render()}if(selectRect){const a=selectRect.start,b=selectRect.current;for(const c of circuit.components)if(c.x>=Math.min(a.x,b.x)-35&&c.x<=Math.max(a.x,b.x)+35&&c.y>=Math.min(a.y,b.y)-25&&c.y<=Math.max(a.y,b.y)+25)selected.add(c.id);selectRect=null;render()}});
board.addEventListener("dblclick",e=>{const n=e.target.closest("[data-node]");if(n){selected=new Set([n.dataset.node]);render();$("propName")?.focus()}});
board.addEventListener("click",e=>{if(isRunning())return;if(e.target.closest("[data-wire]")){const id=e.target.closest("[data-wire]").dataset.wire;if(e.shiftKey){saveHistory();circuit.wires=circuit.wires.filter(w=>w.id!==id);selectedWire=null;render();setStatus("Wire deleted")}}});
document.querySelectorAll(".part[data-type]").forEach(b=>b.onclick=()=>{if(isRunning())return;placing=b.dataset.type;document.querySelectorAll(".part").forEach(x=>x.classList.toggle("active",x===b));$("toolMode").textContent="PLACE "+placing;setStatus(`Click workspace to place ${placing}`)});
$("halfAdderBtn").onclick=()=>loadPreset("half");$("srLatchBtn").onclick=()=>loadPreset("sr");
$("playBtn").onclick=run;$("pauseBtn").onclick=pause;$("stepBtn").onclick=()=>{if(!isRunning())step()};$("speedInput").oninput=e=>{$("speedOut").textContent=e.target.value+"/s";if(timer){clearInterval(timer);timer=setInterval(step,1000/(+e.target.value));syncRunUI()}};
$("exportBtn").onclick=exportJSON;$("saveBtn").onclick=()=>{localStorage.setItem("gatecraft-project",JSON.stringify(circuit));dirty=false;$("dirtyState").textContent="SAVED";setStatus("Project saved locally")};
$("importBtn").onclick=()=>$("fileInput").click();$("fileInput").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{importObject(JSON.parse(await f.text()))}catch(err){setStatus("Import failed: "+err.message)}e.target.value=""};
$("newBtn").onclick=()=>{if(isRunning())return;if(!confirm("Create a new circuit? Unsaved changes are autosaved."))return;stop();saveHistory();circuit={format:"gatecraft-lite",version:1,projectName:"Untitled Circuit",components:[],wires:[],settings:{tickSpeed:5}};selected.clear();engine.reset();render();markDirty()};
$("clearBtn").onclick=()=>{if(isRunning())return;saveHistory();circuit.components=[];circuit.wires=[];selected.clear();render();markDirty()};
$("undoBtn").onclick=undo;$("redoBtn").onclick=redo;$("fitBtn").onclick=()=>{offset={x:0,y:0};scale=1;render()};
$("zoomInBtn").onclick=()=>zoomAt(1.15,wrap.clientWidth/2,wrap.clientHeight/2);
$("zoomOutBtn").onclick=()=>zoomAt(1/1.15,wrap.clientWidth/2,wrap.clientHeight/2);
function zoomAt(factor,cx,cy){const old=scale;scale=Math.max(.35,Math.min(2.5,scale*factor));const k=scale/old;offset={x:cx-(cx-offset.x)*k,y:cy-(cy-offset.y)*k};render()}
board.addEventListener("wheel",e=>{e.preventDefault();const r=board.getBoundingClientRect();zoomAt(e.deltaY<0?1.1:1/1.1,e.clientX-r.left,e.clientY-r.top)},{passive:false});
document.addEventListener("keydown",e=>{const tag=e.target.tagName;if(["INPUT","TEXTAREA","SELECT"].includes(tag))return;
 if(isRunning()){if(e.code==="Space"){e.preventDefault();pause()}return}
 if(e.key==="Delete"||e.key==="Backspace"){if(selectedWire){saveHistory();circuit.wires=circuit.wires.filter(w=>w.id!==selectedWire);selectedWire=null;render()}else deleteSelected()}if(e.key.toLowerCase()==="r")rotateSelected();if(e.key==="Escape"){placing=null;wireStart=null;drag=null;selectRect=null;render();setStatus("Operation cancelled")}if(e.code==="Space"){e.preventDefault();timer?pause():run()}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){e.preventDefault();undo()}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="y"){e.preventDefault();redo()}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"){e.preventDefault();$("saveBtn").click()}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="d"){e.preventDefault();duplicate()}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="c")copy();if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="v")paste()});
function copy(){if(!selected.size)return;const cs=circuit.components.filter(c=>selected.has(c.id)),ws=circuit.wires.filter(w=>selected.has(w.from.component)&&selected.has(w.to.component));clipboard={components:clone(cs),wires:clone(ws)};setStatus("Selection copied")}
function paste(){if(!clipboard)return;saveHistory();const map=new Map();const cs=clipboard.components.map(c=>{const n=clone(c);map.set(c.id,uid());n.id=map.get(c.id);n.x+=40;n.y+=40;return n});const ws=clipboard.wires.map(w=>({...clone(w),id:uid(),from:{...w.from,component:map.get(w.from.component)},to:{...w.to,component:map.get(w.to.component)}}));circuit.components.push(...cs);circuit.wires.push(...ws);selected=new Set(cs.map(c=>c.id));render();setStatus("Group pasted with internal wires remapped")}
function duplicate(){copy();paste()}
function init(){syncRunUI();const saved=localStorage.getItem("gatecraft-autosave")||localStorage.getItem("gatecraft-project");if(saved){try{const d=JSON.parse(saved);validateImport(d);circuit=d}catch{}}$("speedOut").textContent="5/s";render()}
init();
})();