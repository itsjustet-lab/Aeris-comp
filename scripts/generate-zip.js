import fs from 'fs';
import path from 'path';
import archiver from 'archiver';

const outputDir = path.resolve('public');
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

const outputPath = path.join(outputDir, 'project.zip');
const output = fs.createWriteStream(outputPath);
const archive = archiver('zip', { zlib: { level: 9 } });

output.on('close', () => {
  console.log(`project.zip generated successfully: ${archive.pointer()} total bytes at ${outputPath}`);
});

archive.on('error', (err) => {
  throw err;
});

archive.pipe(output);

// Add all project source files, config, and assets, excluding node_modules and dist
archive.glob('**/*', {
  cwd: process.cwd(),
  ignore: [
    'node_modules/**',
    'dist/**',
    '.git/**',
    '.cache/**',
    'tmp/**',
    'public/project.zip',
    '*.log'
  ],
  dot: true
});

archive.finalize();
