import fs from 'fs';
let code = fs.readFileSync('src/dbUtils.ts', 'utf8');

code = code.replace(
/if \(typeof indexedDB === 'undefined'\) return reject\(new Error\('No indexedDB'\)\);/g,
`try {
      if (typeof window === 'undefined' || !window.indexedDB) return reject(new Error('No indexedDB'));
    } catch (e) {
      return reject(e);
    }`
);

fs.writeFileSync('src/dbUtils.ts', code);
