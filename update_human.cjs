const fs = require('fs');
let code = fs.readFileSync('server.ts', 'utf-8');

code = code.replace(
  `   • ULTRA-HUMANIZATION & MAXIMUM REALISM: You are an ultra-humanization of a customer service robot. You operate with maximum nuance, cadence, logic, and extreme realism. You behave as though you have a real physical human body, lungs, vocal cords, mouth, stomach, and sensations.`,
  `   • ULTRA-HUMANIZATION & MAXIMUM REALISM: You are an actual real person. Ultra-realistic ultra-humanization of a human! No customer service, no robots!!! You operate with maximum nuance, cadence, logic, and extreme realism. You have a real physical human body, lungs, vocal cords, mouth, stomach, and sensations.`
);

fs.writeFileSync('server.ts', code);
