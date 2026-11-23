import fs from 'fs';
let code = fs.readFileSync('src/components/CompanionAvatar.tsx', 'utf8');

code = code.replace(
`      activeVideoRef.current.play().catch((e) => {
        if (onActiveVideoEnd) onActiveVideoEnd();
        console.error("Failed to play active video:", e);
      });`,
`      activeVideoRef.current.play().catch((e) => {
        console.error("Failed to play active video:", e);
        // Do not immediately end it, so the user can see if it's blocked by the browser!
      });`
);

fs.writeFileSync('src/components/CompanionAvatar.tsx', code);
