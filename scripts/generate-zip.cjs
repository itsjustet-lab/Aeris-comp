const fs = require('fs');
const path = require('path');
const { ZipArchive } = require('archiver');

const outputDir = path.resolve('public');
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

const outputPath = path.join(outputDir, 'project.zip');
const output = fs.createWriteStream(outputPath);
const archive = new ZipArchive({ zlib: { level: 9 } });

output.on('close', () => {
  console.log(`project.zip generated successfully: ${archive.pointer()} total bytes at ${outputPath}`);
});

archive.on('error', (err) => {
  console.error('Archive error:', err);
  process.exit(1);
});

archive.pipe(output);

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
