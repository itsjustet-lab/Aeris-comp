const fs = require('fs');
let code = fs.readFileSync('src/hooks/useLiveVoice.ts', 'utf-8');

const oldPrefix = "    const enginePrefix = `[REAL-PERSON DIALECT ENGINE: Automatically adjust pronunciation and vocabulary based on the active accent. Maintain a conversational, realistic tone and style. Do NOT use perfect, robotic grammar. Embrace authentic phrasing.]\\n\\n`;";

const newPrefix = "    const enginePrefix = `[REAL-PERSON DIALECT ENGINE: You MUST automatically adjust your pronunciation, phonetics, and vocabulary to flawlessly match the ${validatedAccent} dialect. Maintain a conversational, realistic tone and style. Do NOT use perfect, robotic grammar. Embrace authentic phrasing for this specific dialect.]\\n\\n`;";

code = code.replace(oldPrefix, newPrefix);
fs.writeFileSync('src/hooks/useLiveVoice.ts', code);
