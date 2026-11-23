const fs = require('fs');
let code = fs.readFileSync('server.ts', 'utf-8');

const oldGreeting = `                  parts: [{ text: \`[Call connected. Answer naturally and warmly as \${activeName} picking up a phone call with your friend, e.g. "Hey! It's so good to hear your voice. What's going on?"]\` }]`;

const newGreeting = `                  parts: [{ text: \`[Call connected. You just picked up the phone. Provide a completely unique, natural, and highly realistic casual greeting. Do NOT use a generic scripted response or sound like a robot. Reflect your active dialect seamlessly. Say hello organically as a real person would.]\` }]`;

code = code.replace(oldGreeting, newGreeting);
fs.writeFileSync('server.ts', code);
