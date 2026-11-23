import fs from 'fs';
let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(
/<video src=\{t\.videoDataUrl\} className="w-16 h-16 rounded-lg object-cover bg-black" muted \/>/g,
`<div className="w-16 h-16 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center flex-shrink-0">
  <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">Video</span>
</div>`
);

fs.writeFileSync('src/App.tsx', code);
