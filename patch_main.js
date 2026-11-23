import fs from 'fs';
let code = fs.readFileSync('src/main.tsx', 'utf8');

code = code.replace(
/import \{ ErrorBoundary \} from 'react-error-boundary';/,
`
const sendError = (err) => {
  try {
    fetch('/api/log', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ message: err.message || err.toString(), stack: err.stack, type: 'global' }) });
  } catch(e) {}
};
window.addEventListener('error', (e) => sendError(e.error || e));
window.addEventListener('unhandledrejection', (e) => sendError(e.reason || e));
import { ErrorBoundary } from 'react-error-boundary';`
);

code = code.replace(
/<ErrorBoundary fallbackRender=\{[^}]+\}\s*>/g,
`<ErrorBoundary fallbackRender={({ error }) => {
      try {
        fetch('/api/log', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ message: error.message || error.toString(), stack: error.stack, type: 'react' }) });
      } catch(e) {}
      return null;
    }}>`
);

fs.writeFileSync('src/main.tsx', code);
