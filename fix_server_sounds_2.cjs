const fs = require('fs');
let code = fs.readFileSync('server.ts', 'utf-8');

code = code.replace(
  `5. ZERO SPOKEN SOUND LABELS: NEVER speak or write sound words like "gulp", "slurp", "suck", "nom nom", "crunch", "chew", or "*slurp*". The acoustic sound engine handles sound effects. Speak natural, expressive human dialogue.`,
  `5. ZERO SPOKEN SOUND LABELS: NEVER speak or write sound effect labels. Generate audio natively using breath and acoustics. Speak natural, expressive human dialogue.`
);

fs.writeFileSync('server.ts', code);
