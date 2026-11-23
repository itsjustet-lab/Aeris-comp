import fs from 'fs';
let code = fs.readFileSync('src/App.tsx', 'utf8');

// Inject some visible UI to see transcripts and triggers state
const injection = `
      {/* Live Transcript Debug Overlay */}
      {uiVisible && (
        <div className="fixed top-24 left-4 z-50 max-w-sm w-full pointer-events-none">
          <div className="bg-black/80 backdrop-blur-md rounded-xl p-4 border border-white/10 text-white text-xs shadow-xl font-mono">
            <h3 className="uppercase text-purple-400 mb-2 font-bold tracking-wider">Debug State</h3>
            <div className="mb-2">
              <strong>Active Video:</strong> {activeVideoSrc ? 'YES' : 'NO'}
            </div>
            <div className="mb-2">
              <strong>Triggers ({triggers.length}):</strong><br/>
              {triggers.map(t => <span key={t.id}>[{t.keyword}] </span>)}
            </div>
            <div>
              <strong>Last 3 Transcripts:</strong><br/>
              {transcripts.slice(-3).map((t, i) => (
                <div key={i} className="mt-1 truncate opacity-70">
                  [{t.role}]: {t.text}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
`;

code = code.replace("{/* Live Transcript Debug Overlay */}", injection);
fs.writeFileSync('src/App.tsx', code);
