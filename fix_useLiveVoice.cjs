const fs = require('fs');
let code = fs.readFileSync('src/hooks/useLiveVoice.ts', 'utf-8');

code = code.replace(
  `  const switchAccent = useCallback((newAccent: string) => {
    accentRef.current = newAccent;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        wsRef.current.send(JSON.stringify({
          type: 'init',
          voice: voiceRef.current,
          persona: personaRef.current,
          memory: memoryRef.current,
          accent: newAccent,
        }));
      } catch (e) {}
    }
  }, []);`,
  `  const switchAccent = useCallback((newAccent: string) => {
    // VALIDATION LAYER: Ensure only supported dialects are passed and enforce phonetic strictness
    const validAccents = ['latina', 'african-american'];
    const validatedAccent = validAccents.includes(newAccent.toLowerCase()) ? newAccent.toLowerCase() : 'latina';
    
    accentRef.current = validatedAccent;
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        // We explicitly trigger a re-initialization of the Live Session
        // to strictly enforce the phonetic characteristics and intonational patterns
        // associated with the selected dialect.
        wsRef.current.send(JSON.stringify({
          type: 'init',
          voice: voiceRef.current,
          persona: personaRef.current,
          memory: memoryRef.current,
          accent: validatedAccent,
          enforcePhonetics: true // Strict dialect flag
        }));
      } catch (e) {
        console.error("Failed to enforce accent validation layer", e);
      }
    }
  }, []);`
);

fs.writeFileSync('src/hooks/useLiveVoice.ts', code);
