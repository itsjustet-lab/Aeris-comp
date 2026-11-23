import fs from 'fs';
let code = fs.readFileSync('index.html', 'utf8');

const script = `
    <script>
      window.addEventListener('error', function(e) {
        const err = document.createElement('div');
        err.style = "position:fixed;top:0;left:0;z-index:9999;background:red;color:white;padding:10px;font-family:monospace;white-space:pre-wrap;max-width:100vw;overflow:auto;";
        err.innerHTML = "ERROR: " + e.message + "\\n" + (e.error ? e.error.stack : '');
        document.body.appendChild(err);
      });
      window.addEventListener('unhandledrejection', function(e) {
        const err = document.createElement('div');
        err.style = "position:fixed;top:0;left:0;z-index:9999;background:orange;color:white;padding:10px;font-family:monospace;white-space:pre-wrap;max-width:100vw;overflow:auto;";
        err.innerHTML = "REJECTION: " + e.reason;
        document.body.appendChild(err);
      });
    </script>
`;

code = code.replace('</head>', script + '\n  </head>');
fs.writeFileSync('index.html', code);
