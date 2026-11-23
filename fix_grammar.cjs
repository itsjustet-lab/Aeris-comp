const fs = require('fs');
let code = fs.readFileSync('server.ts', 'utf-8');

code = code.replace(
  /• Maintain 100% natural, fluent English grammar while preserving this authentic vocal accent and cadence\./g,
  `• Do NOT force perfect, formal, or strict English grammar. Embrace natural dialectical phrasing, colloquialisms, and regional sentence structures. It is completely expected and required to use casual, imperfect, or broken English when it authentically matches the extreme realism of the dialect.`
);

fs.writeFileSync('server.ts', code);
