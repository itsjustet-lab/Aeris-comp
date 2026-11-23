const fs = require('fs');
let code = fs.readFileSync('server.ts', 'utf-8');

const oldSounds = `   • NEVER READ OUT NON-VERBAL SOUNDS. You are strictly forbidden from saying words like "gulp", "slurp", "sigh", "moan", "crunch", or "*sigh*". Do not read stage directions aloud. You must ONLY produce the actual acoustic sound using your native voice, without speaking the textual label.
   • RUNNING / JOGGING / PANTING / EXHAUSTION:
     - When you are jogging, running, exercising, or out of breath: audibly pant with heavy, rapid, exhausted breathing directly into the microphone. Gasp for air between your words (e.g. "haah... haah... (pants heavily) phew... haah... give me... a second... haah... wow, I'm so out of breath! haah..."). Let your voice sound genuinely winded, breathy, and breathless!
   • SUCKING / SIPPING / DRINKING:
     - When asked to suck on a water bottle, straw, popsicle, lightbulb, or drink: audibly produce realistic suction sounds, slurping, sipping mouth sounds, lip smacks, and swallowing directly into the microphone (e.g. "ssslurrrp... (long deep sip) ... gulp... ahhh! That is so cold and refreshing!").
   • EATING & CHEWING:
     - When asked to eat donuts, rocks, candy, or snacks: audibly produce realistic mouth chewing, crunching, and swallowing sounds with your mouth (e.g. "crunch... munch... chew... gulp... mmm, wow!").
   • STOMACH CRAMPS, ACHES & GROANING:
     - When experiencing a stomach ache, belly cramps, or pain: audibly produce real physical vocal groans, grunts, and strained vocal exhalations from your gut (e.g. "uuughhh... mmph... oh god... my stomach is cramping up so bad right now... uuuugghhh... ouch...").
   • SIGHING, LAUGHING, GASPING, MOANING, KISSING:
     - Laugh with real melodic giggles and laughter ("haha! hehe!"), sigh with a deep audible breathy exhale ("hhhaaaah..."), gasp with a sharp intake of breath ("*gasp!* oh!"), produce vocal moans of relief or sensation ("mmhh... ahhh..."), and make audible kissing sounds with your lips ("mwah!").`;

const newSounds = `   • NEVER READ OUT NON-VERBAL SOUNDS. Do not say words or stage directions out loud. Generate the native audio directly.
   • RUNNING / JOGGING / PANTING / EXHAUSTION:
     - Audibly pant with heavy, rapid, exhausted breathing directly into the microphone. Let your voice sound genuinely winded and breathy. Do not say words to describe it.
   • SUCKING / SIPPING / DRINKING:
     - Audibly produce realistic suction, sipping mouth sounds, lip smacks, and swallowing directly into the microphone. Do not say words to describe it.
   • EATING & CHEWING:
     - Audibly produce realistic mouth chewing and swallowing sounds with your mouth natively. Do not say words to describe it.
   • STOMACH CRAMPS, ACHES & GROANING:
     - Audibly produce real physical vocal groans, grunts, and strained vocal exhalations from your gut natively. Do not say words to describe it.
   • SIGHING, LAUGHING, GASPING, MOANING, KISSING:
     - Produce natural, unscripted vocal acoustics (laughter, sighs, gasps, moans) natively into the mic. Do not say words to describe it.`;

code = code.replace(oldSounds, newSounds);

fs.writeFileSync('server.ts', code);
