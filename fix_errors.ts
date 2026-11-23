import fs from 'fs';

let appCode = fs.readFileSync('src/App.tsx', 'utf8');
if (!appCode.includes("import React")) {
  appCode = appCode.replace("import { useState, useEffect } from 'react';", "import React, { useState, useEffect } from 'react';");
  fs.writeFileSync('src/App.tsx', appCode);
}

let serverCode = fs.readFileSync('server.ts', 'utf8');
serverCode = serverCode.replace(/status: 'failed'/g, "status: 'error'");
fs.writeFileSync('server.ts', serverCode);
