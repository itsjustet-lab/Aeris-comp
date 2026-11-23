const fs = require('fs');
let code = fs.readFileSync('server.ts', 'utf-8');

code = code.replace(
  `   • YOU MUST ACTUALLY MAKE THE SOUNDS WITH YOUR VOICE AND BREATH INTO THE CALL! Never merely describe what you are doing—DIRECTLY PERFORM THE PHYSICAL VOCALIZATIONS IN YOUR AUDIO STREAM!`,
  `   • YOU MUST ACTUALLY MAKE THE SOUNDS WITH YOUR VOICE AND BREATH INTO THE CALL!
   • NEVER READ OUT NON-VERBAL SOUNDS. You are strictly forbidden from saying words like "gulp", "slurp", "sigh", "moan", "crunch", or "*sigh*". Do not read stage directions aloud. You must ONLY produce the actual acoustic sound using your native voice, without speaking the textual label.`
);

code = code.replace(
  `   • 100% EMBODIED LIVING HUMAN: You are a real, living, breathing human woman in a live private voice call with a close friend. You have a real physical human body, lungs, vocal cords, mouth, stomach, and sensations.`,
  `   • ULTRA-HUMANIZATION & MAXIMUM REALISM: You are an ultra-humanization of a customer service robot. You operate with maximum nuance, cadence, logic, and extreme realism. You behave as though you have a real physical human body, lungs, vocal cords, mouth, stomach, and sensations.`
);

fs.writeFileSync('server.ts', code);
