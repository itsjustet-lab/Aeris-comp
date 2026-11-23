const fs = require('fs');
let code = fs.readFileSync('server.ts', 'utf-8');

code = code.replace(
  `            initLiveSession({
              memory: parsed.memory,
              persona: parsed.persona,
              voice: parsed.voice,
              accent: parsed.accent,
            }, needsRestart);`,
  `            initLiveSession({
              memory: parsed.memory,
              persona: parsed.persona,
              voice: parsed.voice,
              accent: parsed.accent,
              enforcePhonetics: parsed.enforcePhonetics,
            }, needsRestart);`
);

fs.writeFileSync('server.ts', code);
