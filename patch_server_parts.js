import fs from 'fs';
let code = fs.readFileSync('server.ts', 'utf8');

const replacement = `
              const audioPart = message.serverContent?.modelTurn?.parts?.find(p => p.inlineData);
              const audio = audioPart?.inlineData?.data;
              if (clientWs.readyState === WebSocket.OPEN) {
                if (audio) { 
                   clientWs.send(JSON.stringify({ audio }));
                }
                if (message.serverContent?.interrupted) { 
                   clientWs.send(JSON.stringify({ interrupted: true }));
                }
                const textPart = message.serverContent?.modelTurn?.parts?.find(p => p.text);
                const modelText = textPart?.text;
                if (modelText) { 
                   clientWs.send(JSON.stringify({ type: 'transcript', role: 'model', text: modelText, isChunk: true }));
                }
              }
`;

code = code.replace(
/const audio = message\.serverContent\?\.modelTurn\?\.parts\?\.\[0\]\?\.inlineData\?\.data;[\s\S]*?if \(modelText\) \{[\s\S]*?clientWs\.send\(JSON\.stringify\(\{ type: 'transcript', role: 'model', text: modelText, isChunk: true \}\)\);[\s\S]*?\}[\s\S]*?\}/m,
replacement
);

fs.writeFileSync('server.ts', code);
