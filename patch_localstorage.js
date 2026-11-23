import fs from 'fs';
let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(
/const parsed: \{id: string, keyword: string\}\[\] = JSON\.parse\(savedTriggersJson\);([\s\S]*?)const finalTriggers = fullTriggers.filter/m,
`const parsed = JSON.parse(savedTriggersJson);
          let fullTriggers = [];
          if (Array.isArray(parsed)) {
            fullTriggers = await Promise.all(parsed.map(async (pt) => {
              const dataUrl = await loadMedia(\`trigger_\${pt.id}\`);
              return { ...pt, videoDataUrl: dataUrl || '' } as VideoTrigger;
            }));
          }
          const finalTriggers = fullTriggers.filter`
);

fs.writeFileSync('src/App.tsx', code);
