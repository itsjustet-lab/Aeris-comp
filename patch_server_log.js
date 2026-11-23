import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

code = code.replace(
/const session = await ai\.live\.connect\(\{/,
`console.log("Connecting to live API...");
        const session = await ai.live.connect({`
);

code = code.replace(
/console\.warn\("Live session connection issue\."\);/,
`console.warn("Live session connection issue:", e);`
);

fs.writeFileSync('server.ts', code);
