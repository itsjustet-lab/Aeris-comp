import fs from 'fs';
let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(
/className="bg-black\/60 hover:bg-zinc-800 text-white backdrop-blur-md px-6 py-4 rounded-xl border border-white\/20 shadow-2xl transition-all font-semibold uppercase tracking-wider text-sm flex items-center justify-center min-w-\[120px\]"/g,
`className="w-14 h-14 rounded-full bg-black/50 hover:bg-black/80 border border-white/20 text-white backdrop-blur-md shadow-2xl transition-all font-bold text-xs flex items-center justify-center overflow-hidden hover:scale-110"`
);

// We should also replace the t.keyword to show just a bit of text, or keep it short.
code = code.replace(
/>\s*\{t\.keyword\}\s*<\/button>/g,
`>
  <span className="truncate w-10 text-center">{t.keyword}</span>
</button>`
);

fs.writeFileSync('src/App.tsx', code);
