import fs from 'fs';
let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(/import \{ .*loadMedia,.* \} from '\.\/dbUtils';/, "import { clearCorruptedDataUrls, loadMedia, saveMedia, saveTriggers, loadTriggers } from './dbUtils';");
if (!code.includes('clearCorruptedDataUrls')) {
  code = code.replace(/import \{/, "import { clearCorruptedDataUrls,");
}

code = code.replace(/const loadState = async \(\) => \{/, `const loadState = async () => {
      try { await clearCorruptedDataUrls(); } catch(e) {}`);

fs.writeFileSync('src/App.tsx', code);
