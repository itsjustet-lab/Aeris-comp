import fs from 'fs';
let code = fs.readFileSync('src/components/CompanionAvatar.tsx', 'utf8');

const replacement1 = `
  const idleVideoRef = useRef<HTMLVideoElement>(null);
  const talkingVideoRef = useRef<HTMLVideoElement>(null);
  const unlocked = useRef(false);

  useEffect(() => {
    const handleUnlock = () => {
      if (!unlocked.current) {
        unlocked.current = true;
        if (activeVideoRef.current) {
           activeVideoRef.current.play().catch(() => {});
           activeVideoRef.current.pause();
        }
      }
    };
    window.addEventListener('click', handleUnlock);
    window.addEventListener('touchstart', handleUnlock);
    return () => {
      window.removeEventListener('click', handleUnlock);
      window.removeEventListener('touchstart', handleUnlock);
    };
  }, []);
`;
code = code.replace(
`  const idleVideoRef = useRef<HTMLVideoElement>(null);
  const talkingVideoRef = useRef<HTMLVideoElement>(null);`,
replacement1
);

const replacement2 = `
        {/* Layer 3: Active Video (e.g. Action triggers) */}
        <video 
          ref={activeVideoRef}
          src={activeVideoSrc || undefined} 
          className={\`absolute inset-0 w-full h-full object-cover transition-opacity duration-150 \${showActive ? 'opacity-100' : 'opacity-0 pointer-events-none'}\`}
          autoPlay 
          playsInline 
          onEnded={onActiveVideoEnd}
        />
`;

code = code.replace(
/\{\/\* Layer 3: Active Video \(e\.g\. Action triggers\) \*\/\}\s*\{activeVideoSrc && \(\s*<video[\s\S]*?\/>\s*\)\}/,
replacement2
);

fs.writeFileSync('src/components/CompanionAvatar.tsx', code);
