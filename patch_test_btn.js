import fs from 'fs';
let code = fs.readFileSync('src/App.tsx', 'utf8');

const replacement = `
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={() => {
                        console.log("Manual test trigger:", t.keyword);
                        setActiveVideoSrc(t.videoDataUrl);
                      }}
                      className="text-zinc-400 hover:text-green-400 p-2 text-xs uppercase tracking-wide font-bold"
                    >
                      Test
                    </button>
                    <button onClick={() => handleRemoveTrigger(t.id)} className="text-zinc-500 hover:text-red-400 p-2">
                      <Trash2 size={18} />
                    </button>
                  </div>
`;

code = code.replace(
/                  <button onClick=\{\(\) => handleRemoveTrigger\(t\.id\)\} className="text-zinc-500 hover:text-red-400 p-2">\s*<Trash2 size=\{18\} \/>\s*<\/button>/,
replacement
);

fs.writeFileSync('src/App.tsx', code);
