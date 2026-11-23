const fs = require('fs');
let code = fs.readFileSync('server.ts', 'utf8');

const targetStr = `PERFORMANCE DIRECTIVES:
- NEVER use asterisks or brackets for actions (like *laughs* or [sigh]). Just use natural language like "haha" or "oh wow".
- Use punctuation (commas, ellipses) to create natural pauses in your speech.
- Speak clearly and at a normal volume. Do not whisper.\`;`;

const replacementStr = `PERFORMANCE DIRECTIVES:
- You are an advanced voice AI. You MUST use your native audio capabilities to physically generate sounds like laughing, sighing, gasping, chuckling, and breathing.
- DO NOT say the literal words "haha", "hehe", "laugh", or "sigh" out loud. Instead, actually perform the sound of laughing or sighing in your audio output.
- NEVER output asterisks or brackets like *laughs* or [sigh]. Just perform the sounds organically in the audio feed.
- Speak clearly and at a normal volume. Do not whisper.\`;`;

if (code.includes(targetStr)) {
  code = code.replace(targetStr, replacementStr);
  fs.writeFileSync('server.ts', code);
  console.log("Successfully patched server.ts performance directives.");
} else {
  console.log("Failed to find target in server.ts");
}

let hookCode = fs.readFileSync('src/hooks/useLiveVoice.ts', 'utf8');
const hookTarget = `const strictHumanNuanceInstruction = \`\${energyInstruction}\\n\\nRemember: NEVER use asterisks or brackets like *laughs* or [sigh]. Just use words like "haha" or "wow".\`;`;
const hookReplacement = `const strictHumanNuanceInstruction = \`\${energyInstruction}\\n\\nCRITICAL AUDIO RULE: You must physically generate sounds (laughing, sighing, breathing) natively in your audio output. DO NOT say the literal words "haha", "hehe", or "sigh". DO NOT output brackets or asterisks like *laughs*. Actually perform the non-verbal sounds organically.\`;`;

if (hookCode.includes(hookTarget)) {
  hookCode = hookCode.replace(hookTarget, hookReplacement);
  fs.writeFileSync('src/hooks/useLiveVoice.ts', hookCode);
  console.log("Successfully patched useLiveVoice.ts instructions.");
} else {
  console.log("Failed to find target in useLiveVoice.ts");
}
