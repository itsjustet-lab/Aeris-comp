const fs = require('fs');
let content = fs.readFileSync('src/App.tsx', 'utf8');

const injection = `
        {/* Memory Vault Sidebar UI */}
        {showMemoryUI && uiVisible && (
          <aside className="relative z-20 w-full lg:w-96 bg-black/80 backdrop-blur-2xl border-t lg:border-t-0 lg:border-l border-white/10 p-6 overflow-y-auto pointer-events-auto shadow-2xl flex flex-col">
            <h2 className="text-lg font-medium text-white mb-4">Memory Vault</h2>
            <p className="text-sm text-zinc-400 mb-6">
              Chronological history of your companion's memory. Sessions are automatically committed when they end.
            </p>
            <div className="flex flex-col gap-4 mb-4">
              {memoryHistory.length === 0 ? (
                <p className="text-sm text-zinc-600 italic">No memories recorded yet.</p>
              ) : (
                memoryHistory.map((m) => (
                  <div key={m.id} className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
                    <p className="text-xs text-purple-400 mb-2 font-medium">{new Date(m.date).toLocaleString()}</p>
                    <p className="text-sm text-zinc-300 whitespace-pre-wrap">{m.summary}</p>
                  </div>
                ))
              )}
            </div>
            {memoryHistory.length > 0 && (
              <button
                onClick={async () => {
                  if (confirm("Are you sure you want to wipe all memories? This is irreversible.")) {
                    await clearMemories();
                    setMemoryHistory([]);
                    setMemory("");
                    safeSetItem("companionMemory", "");
                  }
                }}
                className="mt-auto flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-sm font-medium hover:bg-red-500/20 text-red-400 transition-colors"
              >
                <Trash2 size={16} />
                <span>Wipe Memory Vault</span>
              </button>
            )}
          </aside>
        )}
`;

content = content.replace('      </main>', injection + '\n      </main>');
fs.writeFileSync('src/App.tsx', content);
