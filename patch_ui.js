import fs from 'fs';
let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(/Reaction Triggers/g, 'Action Buttons');
code = code.replace(/Video Reaction Triggers/g, 'Action Buttons');
code = code.replace(/Upload videos that trigger when the companion says specific keywords \(e\.g\. "\*gasp\*", "wow", "\*laughs\*"\)\./g, 'Upload videos that you can manually trigger with action buttons.');
code = code.replace(/<p className="text-xs text-zinc-500 font-medium uppercase tracking-wider mb-1">Trigger Word<\/p>/g, '<p className="text-xs text-zinc-500 font-medium uppercase tracking-wider mb-1">Button Label</p>');
code = code.replace(/Add New Trigger/g, 'Add New Action');
code = code.replace(/Enter keyword \(e\.g\. \*gasp\*\)/g, 'Enter button label (e.g. Gasp, Laugh, Wow)');
code = code.replace(/<strong>Triggers \(/g, '<strong>Action Buttons \(');

fs.writeFileSync('src/App.tsx', code);
