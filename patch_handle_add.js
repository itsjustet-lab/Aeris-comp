import fs from 'fs';
let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(
`  const handleAddTrigger = async (e: React.ChangeEvent<HTMLInputElement>, keyword: string) => {`,
`  const handleAddTrigger = async (e: React.ChangeEvent<HTMLInputElement>, keyword: string) => {
    if (triggers.length >= 3) {
      alert("You can only have up to 3 action buttons.");
      e.target.value = '';
      return;
    }`
);

fs.writeFileSync('src/App.tsx', code);
