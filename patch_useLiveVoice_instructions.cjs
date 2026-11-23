const fs = require('fs');
let code = fs.readFileSync('src/hooks/useLiveVoice.ts', 'utf8');

const target1 = `      const sessionRelevance = lastTurns ? \`[SESSION RELEVANCE]\\nImmediate Context (Last 5 Turns):\\n\${lastTurns}\\n\\nCRITICAL DIRECTIVE: Stay grounded in this immediate context. NEVER repeat what the user just said back to them. Do not summarize. Maintain intelligent, highly opinionated, and seamless conversational continuity. Ask sharp follow-up questions.\` : '';`;
const replacement1 = `      const sessionRelevance = lastTurns ? \`[Recent Conversation History]\\n\${lastTurns}\\n\\n(Continue the conversation naturally from here. Do not repeat what was just said.)\` : '';`;

const target2 = `      const energyInstruction = \`You must maintain a highly conversational, youthfully energetic tone at all times. Dynamically control your speech cadence and tempo based on your emotional state: Energy is at \${(emotionalState.energy * 100).toFixed(0)}%, Affection is at \${(emotionalState.affection * 100).toFixed(0)}%, and Emotional Intensity is at \${(emotionalState.intensity * 100).toFixed(0)}%. Higher energy/intensity means faster, punchier delivery; higher affection means warmer, more intimate cadence.\`;`;
const replacement2 = `      const energyInstruction = \`Your current emotional state: Energy: \${(emotionalState.energy * 100).toFixed(0)}%, Affection: \${(emotionalState.affection * 100).toFixed(0)}%, Intensity: \${(emotionalState.intensity * 100).toFixed(0)}%. Modulate your tone to match this.\`;`;

const target3 = `      const strictHumanNuanceInstruction = \`STRICT INSTRUCTION - ULTRA-REALISTIC CADENCE: You are a highly realistic human companion. \${energyInstruction}\\n\\nCRITICAL AUDIO RULE: You must NEVER output bracketed or asterisked labels as text (e.g., NEVER use [sigh], *groan*, [laughs], or *sucks breath*). There is a STRICT PROHIBITION against these non-verbal markers in your text stream. Instead, you MUST use natural pause markers (like ellipses "...", em-dashes "-", or commas) and phonetic variations (like "hmm", "ah", "oh", "haha", "whew") to imply these non-verbal actions naturally. Your audio voice will organically pick up these pauses and phonetic cues to create a breathtakingly realistic, continuous human soundscape.\`;`;
const replacement3 = `      const strictHumanNuanceInstruction = \`\${energyInstruction}\\n\\nRemember: NEVER use asterisks or brackets like *laughs* or [sigh]. Just use words like "haha" or "wow".\`;`;

if (code.includes(target1) && code.includes(target2) && code.includes(target3)) {
  code = code.split(target1).join(replacement1);
  code = code.split(target2).join(replacement2);
  code = code.split(target3).join(replacement3);
  fs.writeFileSync('src/hooks/useLiveVoice.ts', code);
  console.log("Successfully simplified useLiveVoice instructions.");
} else {
  console.log("Failed to find one or more targets in useLiveVoice.");
}
