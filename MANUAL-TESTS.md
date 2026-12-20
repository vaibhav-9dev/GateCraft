# Manual browser checks
1. Place two Toggle Inputs, one AND gate and one LED; wire both toggles to the AND inputs and the AND output to the LED.
2. Step twice after setting inputs HIGH. Confirm the output becomes HIGH after the propagation tick(s).
3. Load Half Adder; toggle A/B and step; confirm SUM (XOR) and CARRY (AND) output LEDs.
4. Load SR Latch; toggle SET or RESET and step several times. Confirm no stack overflow or page freeze.
5. Select multiple parts with Ctrl-click or marquee; drag; copy/paste; inspect that only internal wires are copied.
6. Delete a component with attached wires; confirm the wire count drops and no dangling wires remain.
7. Export JSON, clear board, import JSON; place another component and confirm unique IDs.
8. Refresh the page; confirm autosaved board is restored.
