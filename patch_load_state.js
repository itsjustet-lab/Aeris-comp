import fs from 'fs';
let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(
/const loadState = async \(\) => \{[\s\S]+?clearCorruptedDataUrls\(\); \} catch\(e\) \{\}/,
`const loadState = async () => {
      try { 
        console.log("Clearing corrupted data urls...");
        await clearCorruptedDataUrls(); 
        console.log("Done clearing!");
      } catch(e) {
        console.error("Failed clearing DB", e);
      }`
);

fs.writeFileSync('src/App.tsx', code);
