import fs from 'fs';
let code = fs.readFileSync('src/App.tsx', 'utf8');

const replacement = `
        />

        {/* Floating Action Buttons */}
        {uiVisible && triggers.length > 0 && (
          <div className="absolute right-4 top-1/2 -translate-y-1/2 flex flex-col gap-3 z-30 pointer-events-auto">
            {triggers.map(t => (
              <button 
                key={t.id}
                onClick={() => {
                  console.log("Floating button clicked:", t.keyword);
                  setActiveVideoSrc(t.videoDataUrl);
                }}
                className="bg-black/60 hover:bg-zinc-800 text-white backdrop-blur-md px-6 py-4 rounded-xl border border-white/20 shadow-2xl transition-all font-semibold uppercase tracking-wider text-sm flex items-center justify-center min-w-[120px]"
              >
                {t.keyword}
              </button>
            ))}
          </div>
        )}
`;

code = code.replace(
/        \/>\s*\{\/\* Voice Section Overlay \*\/\}/,
replacement + '\n        {/* Voice Section Overlay */}'
);

fs.writeFileSync('src/App.tsx', code);
