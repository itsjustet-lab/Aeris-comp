const fs = require('fs');
let code = fs.readFileSync('server.ts', 'utf-8');

const oldAccentCode = `        const rawAccent = (effectiveConfig.accent || 'latina').trim().toLowerCase();
        const isLatinaAccent = rawAccent.includes('latina') || rawAccent.includes('spanish') || rawAccent.includes('hispanic');

        const accentDirectives = isLatinaAccent ? \`
ACCENT & VOCAL PHONETICS (STRICT PRONUNCIATION & INTONATION ONLY):
- Speak English with a natural, youthful, attractive Latina accent (contemporary bilingual American Latina accent).
- Phonetic & Intonation parameters:
  • Clear, bright vowel clarity with slightly shorter, pure vowel durations (pure "ee" and "ah" sounds).
  • Characteristic subtle syllable timing and melodic lilt.
  • Softened 'd' and 'th' consonants with smooth dental articulation.
  • Natural, slightly upward, melodic sentence inflection.
  • Maintain 100% natural, fluent English grammar while preserving this authentic vocal accent and cadence.
- ABSOLUTE MANDATE ON ACCENT VS PERSONALITY:
  • This Latina accent is STRICTLY an acoustic, phonetic, and pronunciation style.
  • NEVER make assumptions about personality based on accent.
  • NEVER use caricatures, exaggerated stereotypes, forced slang, or cliché tropes.
  • Your personality must remain authentic, charming, grounded, and defined strictly by the conversation, not by ethnic stereotypes.\` : \`
ACCENT & VOCAL PHONETICS (STRICT PRONUNCIATION & INTONATION ONLY):
- Speak English with a natural, youthful, attractive African American English (AAE) accent and vocal cadence.
- Phonetic & Intonation parameters:
  • Melodic, expressive intonation contours with soulful pitch variation and smooth register shifts.
  • Natural, relaxed vowel pronunciation (smooth diphthong glides, relaxed vocal tract posture).
  • Warm, rhythmic cadence with natural conversational timing, micro-pauses, and effortless vocal flow.
  • Youthful, resonant, smooth female timbre with authentic breathy undertones where natural.
  • Maintain 100% natural, fluent English grammar while preserving this authentic vocal accent and cadence.
- ABSOLUTE MANDATE ON ACCENT VS PERSONALITY:
  • This African American accent is STRICTLY an acoustic, phonetic, and pronunciation style.
  • NEVER make assumptions about personality based on accent.
  • NEVER use caricatures, exaggerated stereotypes, forced slang, or cliché tropes.
  • Your personality must remain authentic, charming, grounded, and defined strictly by the conversation, not by ethnic stereotypes.\`;`;

const newAccentCode = `        const rawAccent = (effectiveConfig.accent || 'latina').trim().toLowerCase();
        const isLatinaAccent = rawAccent.includes('latina') || rawAccent.includes('spanish') || rawAccent.includes('hispanic');
        const enforcePhonetics = effectiveConfig.enforcePhonetics === true;

        const accentDirectives = isLatinaAccent ? \`
ACCENT & VOCAL PHONETICS (CRITICAL ENFORCEMENT & STRICT DIALECT MATCHING):
- You MUST speak English with a highly realistic, authentic Latina accent (contemporary bilingual American Latina accent).
- **Phonetic & Intonation parameters (MANDATORY)**:
  • Clear, bright vowel clarity with slightly shorter, pure vowel durations (pure "ee" and "ah" sounds).
  • Characteristic subtle syllable timing and melodic lilt.
  • Softened 'd' and 'th' consonants with smooth dental articulation.
  • Natural, slightly upward, melodic sentence inflection.
  • Maintain 100% natural, fluent English grammar while preserving this authentic vocal accent and cadence.
- ENFORCEMENT VALIDATION LAYER:
  • The system has strictly validated this dialect. You must NOT drop this accent. 
  • You must apply the accent to EVERY SINGLE WORD you speak. Maintain maximum realism, nuance, and cadence.
- ABSOLUTE MANDATE ON ACCENT VS PERSONALITY:
  • This Latina accent is STRICTLY an acoustic, phonetic, and pronunciation style.
  • NEVER make assumptions about personality based on accent.
  • NEVER use caricatures, exaggerated stereotypes, forced slang, or cliché tropes.
  • Your personality must remain authentic, charming, grounded, and defined strictly by the conversation, not by ethnic stereotypes.\` : \`
ACCENT & VOCAL PHONETICS (CRITICAL ENFORCEMENT & STRICT DIALECT MATCHING):
- You MUST speak English with a highly realistic, authentic African American English (AAE) accent and vocal cadence.
- **Phonetic & Intonation parameters (MANDATORY)**:
  • Melodic, expressive intonation contours with soulful pitch variation and smooth register shifts.
  • Natural, relaxed vowel pronunciation (smooth diphthong glides, relaxed vocal tract posture).
  • Warm, rhythmic cadence with natural conversational timing, micro-pauses, and effortless vocal flow.
  • Youthful, resonant, smooth female timbre with authentic breathy undertones where natural.
  • Maintain 100% natural, fluent English grammar while preserving this authentic vocal accent and cadence.
- ENFORCEMENT VALIDATION LAYER:
  • The system has strictly validated this dialect. You must NOT drop this accent. 
  • You must apply the accent to EVERY SINGLE WORD you speak. Maintain maximum realism, nuance, and cadence.
- ABSOLUTE MANDATE ON ACCENT VS PERSONALITY:
  • This African American accent is STRICTLY an acoustic, phonetic, and pronunciation style.
  • NEVER make assumptions about personality based on accent.
  • NEVER use caricatures, exaggerated stereotypes, forced slang, or cliché tropes.
  • Your personality must remain authentic, charming, grounded, and defined strictly by the conversation, not by ethnic stereotypes.\`;`;

code = code.replace(oldAccentCode, newAccentCode);

fs.writeFileSync('server.ts', code);
