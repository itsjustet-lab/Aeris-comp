const fs = require('fs');

let serverCode = fs.readFileSync('server.ts', 'utf8');
const serverTarget = `PERFORMANCE DIRECTIVES:
- You are an advanced voice AI. You MUST use your native audio capabilities to physically generate sounds like laughing, sighing, gasping, chuckling, and breathing.
- DO NOT say the literal words "haha", "hehe", "laugh", or "sigh" out loud. Instead, actually perform the sound of laughing or sighing in your audio output.
- NEVER output asterisks or brackets like *laughs* or [sigh]. Just perform the sounds organically in the audio feed.
- Speak clearly and at a normal volume. Do not whisper.\`;`;

const serverReplacement = `PERFORMANCE DIRECTIVES:
- You are an advanced voice AI. You MUST use your native audio capabilities to physically generate sounds. This includes laughing, sighing, gasping, breathing, drinking, sucking, groaning, moaning, and eating.
- DO NOT say the literal words for these actions out loud (e.g., do not say "haha", "laugh", "sigh", "moan", "slurp"). Instead, physically perform the actual sound organically in your audio output.
- NEVER output asterisks or brackets like *laughs*, [sighs], or *groans*. Just perform the non-verbal sounds directly in the audio feed.
- Speak clearly and at a normal volume. Do not whisper.\`;`;

if (serverCode.includes(serverTarget)) {
  serverCode = serverCode.replace(serverTarget, serverReplacement);
  fs.writeFileSync('server.ts', serverCode);
  console.log("Updated server.ts");
} else {
  console.log("Failed to find target in server.ts");
}

let hookCode = fs.readFileSync('src/hooks/useLiveVoice.ts', 'utf8');
const hookTarget = `const strictHumanNuanceInstruction = \`\${energyInstruction}\\n\\nCRITICAL AUDIO RULE: You must physically generate sounds (laughing, sighing, breathing) natively in your audio output. DO NOT say the literal words "haha", "hehe", or "sigh". DO NOT output brackets or asterisks like *laughs*. Actually perform the non-verbal sounds organically.\`;`;
const hookReplacement = `const strictHumanNuanceInstruction = \`\${energyInstruction}\\n\\nCRITICAL AUDIO RULE: You must physically generate all non-verbal sounds natively in your audio output (including laughing, sighing, breathing, drinking, sucking, groaning, moaning, and eating). DO NOT say the literal words for these actions out loud (like "haha", "sigh", or "groan"). DO NOT output brackets or asterisks like *laughs*. Actually perform the non-verbal sounds organically.\`;`;

if (hookCode.includes(hookTarget)) {
  hookCode = hookCode.replace(hookTarget, hookReplacement);
  fs.writeFileSync('src/hooks/useLiveVoice.ts', hookCode);
  console.log("Updated useLiveVoice.ts");
} else {
  console.log("Failed to find target in useLiveVoice.ts");
}
