const { spawnSync } = require('child_process');
const result = spawnSync('node', ['test-live-factory2.cjs'], { encoding: 'utf-8', timeout: 5000 });
console.log("OUT:", result.stdout);
console.log("ERR:", result.stderr);
