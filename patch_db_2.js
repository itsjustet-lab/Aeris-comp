import fs from 'fs';
let code = fs.readFileSync('src/dbUtils.ts', 'utf8');

code = code.replace(
/if \(typeof all\[i\] === 'string' && all\[i\]\.startsWith\('data:'\) && all\[i\]\.length > 1000000\) \{/g,
`if (typeof all[i] === 'string' && all[i].startsWith('data:video/')) {`
);

fs.writeFileSync('src/dbUtils.ts', code);
