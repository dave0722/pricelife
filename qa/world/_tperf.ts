import { terrainY } from '/workspace/wt-world/src/world/layout';
let t = performance.now(); let s = 0; for (let j = 0; j < 820; j++) for (let i = 0; i < 360; i++) s += terrainY(-480 + i * 3, -2140 + j * 3); console.log("295k terrainY ms", (performance.now() - t).toFixed(0), s.toFixed(3));
