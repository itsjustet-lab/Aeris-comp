import fs from 'fs';

// Fix CompanionAvatar
let avatarCode = fs.readFileSync('src/components/CompanionAvatar.tsx', 'utf8');
avatarCode = avatarCode.replace(/object-cover/g, 'object-contain');
fs.writeFileSync('src/components/CompanionAvatar.tsx', avatarCode);

// Fix Server Prompt
let serverCode = fs.readFileSync('server.ts', 'utf8');
serverCode = serverCode.replace(
  /Your conversational style should be sharp, articulate, deeply alluring, and witty./g,
  `Your conversational style should be sharp, articulate, deeply alluring, and witty. You must be highly intelligent, relevant, and sharply perceptive. Ensure every response directly addresses the user's intent with nuance and deep understanding. Do not output generic or irrelevant statements. Read between the lines.`
);
fs.writeFileSync('server.ts', serverCode);

