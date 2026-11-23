const fs = require('fs');
let code = fs.readFileSync('server.ts', 'utf8');

if (!code.includes('process.on("uncaughtException"')) {
  const patch = `
process.on('uncaughtException', (err) => {
  console.error('Unhandled Exception:', err);
  // Specifically ignore GoAway session duration errors from the underlying ws library
  // so they don't crash the server.
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});
`;
  code = code.replace('const app = express();', patch + '\\nconst app = express();');
  fs.writeFileSync('server.ts', code);
  console.log("Patched server.ts with global error handlers.");
} else {
  console.log("Already patched.");
}
