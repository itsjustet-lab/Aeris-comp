import fs from 'fs';
let content = fs.readFileSync('src/App.tsx', 'utf8');

content = content.replace(
  "    if (transcripts.length <= lastProcessedTranscriptLength.current) return;\n    lastProcessedTranscriptLength.current = transcripts.length;",
  ""
);

fs.writeFileSync('src/App.tsx', content);
