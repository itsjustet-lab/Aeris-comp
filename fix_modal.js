const fs = require('fs');
let code = fs.readFileSync('src/components/VoiceSelectorModal.tsx', 'utf-8');

code = code.replace(
  `        {/* Filters */}
        <div className="px-6 py-3 border-b border-white/5 flex flex-wrap items-center justify-between gap-2 bg-zinc-900/50">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFilter('female')}
              className={\`px-3 py-1 rounded-lg text-xs font-medium transition-all \${
                filter === 'female'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-white/5 text-zinc-400 hover:text-white'
              }\`}
            >
              Female Voices ({GEMINI_VOICES.filter((v) => v.gender === 'female').length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={\`px-3 py-1 rounded-lg text-xs font-medium transition-all \${
                filter === 'all'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-white/5 text-zinc-400 hover:text-white'
              }\`}
            >
              All Voices ({GEMINI_VOICES.length})
            </button>
          </div>
          <div className="flex items-center gap-1 overflow-x-auto text-[11px]">
            {['all', 'Warm', 'Breezy', 'Airy', 'Crisp', 'Expressive', 'Confident', 'Velvety'].map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter(tag)}
                className={\`px-2 py-0.5 rounded-md transition-all \${
                  tagFilter === tag
                    ? 'bg-white/20 text-white font-medium'
                    : 'text-zinc-400 hover:text-zinc-200'
                }\`}
              >
                {tag === 'all' ? 'All Styles' : tag}
              </button>
            ))}
          </div>
        </div>`,
  ``
);

fs.writeFileSync('src/components/VoiceSelectorModal.tsx', code);
