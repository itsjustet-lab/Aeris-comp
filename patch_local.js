import fs from 'fs';
let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(/localStorage\.getItem/g, 'safeGetItem');
code = code.replace(/localStorage\.setItem/g, 'safeSetItem');

const safeFns = `
const safeGetItem = (key: string) => {
  try { return localStorage.getItem(key); } catch (e) { return null; }
};
const safeSetItem = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch (e) { console.warn(e); }
};

export default function App() {`;

code = code.replace(/export default function App\(\) \{/, safeFns);

fs.writeFileSync('src/App.tsx', code);
