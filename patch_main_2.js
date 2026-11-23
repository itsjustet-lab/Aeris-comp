import fs from 'fs';
let code = fs.readFileSync('src/main.tsx', 'utf8');

code = code.replace(/createRoot\([\s\S]+/, `
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallbackRender={({ error }) => {
      try {
        fetch('/api/log', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ message: error.message || error.toString(), stack: error.stack, type: 'react' }) });
      } catch(e) {}
      return null;
    }}>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
`);

fs.writeFileSync('src/main.tsx', code);
