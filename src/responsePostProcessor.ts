/**
 * AI Spoken Dialogue & Expressive Non-Verbal Audio Tag Processor
 *
 * Provides two modes:
 * 1. `postProcessAIResponse(text)` (Default / Display mode):
 *    Returns clean spoken English for UI transcripts, captions, and memory logs,
 *    stripping stage directions and bracketed sound tags so text logs stay clean.
 * 2. `prepareTextForExpressiveTTS(text, allowAudioTags)` (TTS Synthesis mode):
 *    Converts non-verbal sound cues (breathing, groaning, moaning, drinking/gulping/slurping,
 *    eating/chewing, sucking/kissing, grunting, sighing, laughing/giggling, clapping, gasping, panting)
 *    into canonical square-bracketed audio tags `[...]` for ElevenLabs v4/v3 and Gemini TTS,
 *    while stripping non-audible visual stage directions (`*looks at you*`, `*walks over*`) and
 *    preventing literal sound-label words from ever being spoken aloud.
 */

const ACRONYM_SOUNDOUTS: Array<[RegExp, string]> = [
  [/\b(lol|lmao|rofl)\b/gi, '[laughs]'],
  [/\btbh\b/gi, 'to be honest'],
  [/\bidk\b/gi, "I don't know"],
  [/\bbtw\b/gi, 'by the way'],
  [/\bomg\b/gi, 'oh my god'],
  [/\bbrb\b/gi, 'be right back'],
  [/\bsmh\b/gi, 'shaking my head'],
  [/\b(imo|imho)\b/gi, 'in my opinion'],
  [/\brn\b/gi, 'right now'],
  [/\bnvm\b/gi, 'never mind'],
  [/\bngl\b/gi, 'not gonna lie'],
  [/\bfr\s+fr\b/gi, 'for real for real'],
  [/\bfr\b/gi, 'for real'],
  [/\bwdym\b/gi, 'what do you mean'],
  [/\bfyi\b/gi, 'for your information'],
  [/\birl\b/gi, 'in real life'],
  [/\bafaik\b/gi, 'as far as I know'],
  [/\baka\b/gi, 'also known as'],
  [/\bw\/\b/gi, 'with'],
  [/\bw\/o\b/gi, 'without'],
  [/\b(b\/c|bc)\b/gi, 'because'],
  [/\bvs\.?\b/gi, 'versus'],
  [/\betc\.?\b/gi, 'et cetera'],
  [/\be\.g\.?\b/gi, 'for example'],
  [/\bi\.e\.?\b/gi, 'that is'],
  [/\bapprox\.?\b/gi, 'approximately'],
];

const SYMBOL_SOUNDOUTS: Array<[RegExp, string]> = [
  [/\$([0-9]+(?:\.[0-9]{2})?)/g, '$1 dollars'],
  [/\&/g, ' and '],
  [/\%/g, ' percent'],
  [/#([0-9]+)\b/g, 'number $1'],
];

/**
 * Maps any stage direction or sound cue phrase inside `*...*`, `[...]`, `(...)`, or `<...>`
 * to a canonical square-bracketed non-verbal audio tag understood by ElevenLabs v4/v3 and Gemini TTS.
 * Returns `null` if the phrase is a purely visual stage direction (e.g., `*walks over*`, `*smiles*`)
 * so that visual actions are stripped rather than read aloud.
 */
export type NonVerbalReactionType = 'teasing' | 'laughter' | 'gasp' | 'sigh' | 'hum';

/**
 * Maps a single cue phrase to its canonical CSS reaction animation key.
 */
function mapSegmentToReactionType(seg: string): NonVerbalReactionType | null {
  if (!seg) return null;
  if (/\b(?:giggle|giggles|giggling|laugh|laughs|laughing|chuckle|chuckles|chuckling|haha+|hehe+|snicker|snickers|snickering|snort|snorts|snorting|teehee)\b/.test(seg)) {
    return 'laughter';
  }
  if (/\b(?:gasp|gasps|gasping|sharp\s+intake)\b/.test(seg)) {
    return 'gasp';
  }
  if (/\b(?:sigh|sighs|sighing|heavy\s+breath(?:ing|s)?|deep\s+breath(?:ing|s)?|breath(?:e|es|ing)?|pant|pants|panting|exhale|exhales|exhaling|inhale|inhales|inhaling|yawn|yawns|yawning)\b/.test(seg)) {
    return 'sigh';
  }
  if (/\b(?:hum|hums|humming|mmm+h*|purr|purrs|purring|murmur|murmurs)\b/.test(seg)) {
    return 'hum';
  }
  if (/\b(?:moan|moans|moaning|groan|groans|groaning|whimper|whimpers|teas(?:e|es|ing)|wink|winks|kiss|kisses|whisper|whispers|whispering|smirk)\b/.test(seg)) {
    return 'teasing';
  }
  return null;
}

/**
 * Extracts an ordered series of non-verbal reaction cues (preserving repeated identical cues,
 * e.g. `[giggles] [giggles] [sighs]` -> `['laughter', 'laughter', 'sigh']`) up to `maxCount`.
 */
export function extractNonVerbalReactionSeriesFromText(rawText: string, maxCount: number = 4): NonVerbalReactionType[] {
  if (!rawText) return [];
  const normalized = rawText.toLowerCase();
  const series: NonVerbalReactionType[] = [];

  // 1. Extract all delimited cues in order (*...*, [...], (...), <...>)
  const delimitedMatches = [...normalized.matchAll(/(?:\*([^*]{1,80})\*|\[([^\]]{1,80})\]|\(([^)]{1,80})\)|<([^>]{1,40})>)/g)];
  for (const m of delimitedMatches) {
    const seg = (m[1] || m[2] || m[3] || m[4] || '').trim();
    const mapped = mapSegmentToReactionType(seg);
    if (mapped) {
      series.push(mapped);
      if (series.length >= maxCount) return series;
    }
  }

  if (series.length > 0) return series;

  // 2. Detect unbracketed standalone cue words in order
  const standaloneMatches = [
    ...normalized.matchAll(
      /\b(?:heavy\s+breath(?:ing|s)?|deep\s+breath(?:ing|s)?|giggle(?:s|ing)?|chuckle(?:s|ing)?|laughs?|laughing|snort(?:s|ing)?|gasps?|gasping|sigh(?:s|ing)?|exhale(?:s|ing)?|pant(?:s|ing)?|hums?|humming|purr(?:s|ing)?|moan(?:s|ing)?|groan(?:s|ing)?|whimper(?:s|ing)?)\b/g
    ),
  ];
  for (const m of standaloneMatches) {
    const mapped = mapSegmentToReactionType(m[0]);
    if (mapped) {
      series.push(mapped);
      if (series.length >= maxCount) return series;
    }
  }

  return series;
}

/**
 * Maps a raw cue or transcript fragment containing non-verbal indicators
 * (bracketed `[moans]`, asterisked `*giggles*`, parenthesized `(sighs)`, `<laugh>`,
 * or standalone sound words like `heavy breathing`, `moaning`, `giggles`)
 * to the canonical CSS reaction animation key defined in `src/index.css`.
 */
export function extractNonVerbalReactionFromText(rawText: string): NonVerbalReactionType | null {
  const series = extractNonVerbalReactionSeriesFromText(rawText, 1);
  return series.length > 0 ? series[0] : null;
}

/**
 * Maps any stage direction or sound cue phrase inside `*...*`, `[...]`, `(...)`, or `<...>`
 * to a canonical square-bracketed non-verbal audio tag understood by ElevenLabs v4/v3 and Gemini TTS.
 * Returns `null` if the phrase is a purely visual stage direction (e.g., `*walks over*`, `*smiles*`)
 * so that visual actions are stripped rather than read aloud.
 */
export function mapCueToNonVerbalAudioTag(rawCue: string): string | null {
  const clean = rawCue.trim().toLowerCase();
  if (!clean || clean.length > 95) return null;

  // 1. Whistling
  if (/\b(whistle|whistles|whistling|wolf\s+whistle)\b/.test(clean)) {
    return '[whistles]';
  }
  // 2. Clapping / Applause
  if (/\b(clap|claps|clapping|applaud|applauds|applause|slow\s+clap)\b/.test(clean)) {
    return '[claps]';
  }
  // 3. Drinking / Sipping / Gulping / Swallowing / Slurping / Sucking
  if (/\b(drink|drinks|drinking|gulp|gulps|gulping|swallow|swallows|swallowing|glug|glugs|chug|chugs)\b/.test(clean)) {
    return '[gulps]';
  }
  if (/\b(sip|sips|sipping|slurp|slurps|slurping)\b/.test(clean)) {
    return '[slurps]';
  }
  if (/\b(suck|sucks|sucking|suckle|suckles)\b/.test(clean)) {
    return '[sucks]';
  }
  // 4. Kissing / Whispering / Shushing
  if (/\b(kiss|kisses|kissing|smooch|smooches|mwah|peck)\b/.test(clean)) {
    return '[kisses]';
  }
  if (/\b(shush|shushes|shushing|shh+)\b/.test(clean)) {
    return '[shushes]';
  }
  if (/\b(whisper|whispers|whispering|softly\s+whispers?)\b/.test(clean)) {
    return '[whispers]';
  }
  // 5. Eating / Chewing / Biting / Munching / Crunching
  if (/\b(eat|eats|eating|chew|chews|chewing|munch|munches|munching|bite|bites|biting|chomp|crunch|crunches|crunching|nom)\b/.test(clean)) {
    return '[chews]';
  }
  // 6. Moaning / Whimpering / Groaning / Grunting
  if (/\b(groan|groans|groaning)\b/.test(clean)) {
    return '[groans]';
  }
  if (/\b(moan|moans|moaning|whimper|whimpers|whimpering)\b/.test(clean)) {
    return '[moans]';
  }
  if (/\b(grunt|grunts|grunting)\b/.test(clean)) {
    return '[grunts]';
  }
  // 7. Breathing / Panting / Gasping / Sighing
  if (/\b(pant|pants|panting|out\s+of\s+breath|breathless)\b/.test(clean)) {
    return '[pants]';
  }
  if (/\b(gasp|gasps|gasping|sharp\s+intake)\b/.test(clean)) {
    return '[gasps]';
  }
  if (/\b(heavy\s+breath(?:ing|s)?|ragged\s+breath(?:ing|s)?|breath(?:e|es|ing)\s+heavily)\b/.test(clean)) {
    return '[breathes heavily]';
  }
  if (/\b(exhale|exhales|exhaling|inhale|inhales|inhaling|deep\s+breath|soft\s+breath|breathe|breathes|breathing|breath)\b/.test(clean)) {
    return '[exhales]';
  }
  if (/\b(sigh|sighs|sighing|soft\s+sigh|deep\s+sigh)\b/.test(clean)) {
    return '[sighs]';
  }
  // 8. Laughing / Giggling / Chuckling / Snorting
  if (/\b(snort|snorts|snorting)\b/.test(clean)) {
    return '[snorts]';
  }
  if (/\b(chuckle|chuckles|chuckling|snicker|snickers|snickering)\b/.test(clean)) {
    return '[chuckles]';
  }
  if (/\b(giggle|giggles|giggling|teehee)\b/.test(clean)) {
    return '[giggles]';
  }
  if (/\b(laugh|laughs|laughing|haha|hehe|cackle)\b/.test(clean)) {
    return '[laughs]';
  }
  // 9. Humming / Purring / Singing / Crying / Sobbing / Screaming
  if (/\b(sing|sings|singing|sings\s+softly|sings\s+melodically)\b/.test(clean)) {
    return '[sings]';
  }
  if (/\b(purr|purrs|purring)\b/.test(clean)) {
    return '[purrs]';
  }
  if (/\b(hum|hums|humming)\b/.test(clean)) {
    return '[hums]';
  }
  if (/\b(cry|cries|crying|sob|sobs|sobbing|weep|weeps|weeping|sniffle|sniffles|sniffling)\b/.test(clean)) {
    return '[sobs]';
  }
  if (/\b(scream|screams|screaming|shriek|shrieks|shrieking)\b/.test(clean)) {
    return '[screams]';
  }
  // 10. Coughing / Sneezing / Hiccuping / Snoring / Clearing throat / Yawning
  if (/\b(cough|coughs|coughing)\b/.test(clean)) {
    return '[coughs]';
  }
  if (/\b(sneeze|sneezes|sneezing|achoo)\b/.test(clean)) {
    return '[sneezes]';
  }
  if (/\b(hiccup|hiccups|hiccuping)\b/.test(clean)) {
    return '[hiccups]';
  }
  if (/\b(snore|snores|snoring)\b/.test(clean)) {
    return '[snores]';
  }
  if (/\b(clear(?:s|ing)?\s+(?:her\s+|my\s+)?throat|ahem)\b/.test(clean)) {
    return '[clears throat]';
  }
  if (/\b(yawn|yawns|yawning)\b/.test(clean)) {
    return '[yawns]';
  }

  return null;
}

export interface ExplicitSoundMatch {
  key: string;
  label: string;
  tag: string;
  prompt: string;
  reaction: NonVerbalReactionType;
}

export interface ExplicitSoundRequestResult {
  matched: boolean;
  isPureCommand: boolean;
  sounds: ExplicitSoundMatch[];
  elevenLabsPrompt: string;
  tagsSummary: string;
}

const EXPLICIT_SOUND_CATALOG: Array<{
  key: string;
  label: string;
  pattern: RegExp;
  tag: string;
  prompt: string;
  variants: string[];
  reaction: NonVerbalReactionType;
}> = [
  {
    key: 'whistle',
    label: 'whistle',
    pattern: /\b(whistl(?:e|es|ing)|wolf\s+whistle)\b/i,
    tag: '[whistles softly]',
    prompt: '[whistles softly] ...',
    variants: ['[whistles softly] ...', '[whistles playfully] ...', '[whistles a soft tune] ...'],
    reaction: 'teasing',
  },
  {
    key: 'moan',
    label: 'moan',
    pattern: /\b(moan(?:s|ing)?|whimper(?:s|ing)?)\b/i,
    tag: '[soft breathy moan]',
    prompt: '[soft breathy moan] Mmm... [exhales softly] ahh...',
    variants: [
      '[soft breathy moan] Mmm... [exhales softly] ahh...',
      '[warm breathy moan] Ahh... [soft exhale] mmm...',
      '[soft low moan] Mmmh... [breathes softly] ...',
    ],
    reaction: 'teasing',
  },
  {
    key: 'groan',
    label: 'groan',
    pattern: /\b(groan(?:s|ing)?)\b/i,
    tag: '[low breathy groan]',
    prompt: '[low breathy groan] Mmmh... [exhales softly]',
    variants: ['[low breathy groan] Mmmh... [exhales softly]', '[soft groan] Uhh... [sighs]'],
    reaction: 'sigh',
  },
  {
    key: 'grunt',
    label: 'grunt',
    pattern: /\b(grunt(?:s|ing)?)\b/i,
    tag: '[short soft grunt]',
    prompt: '[short soft grunt] Ngh...',
    variants: ['[short soft grunt] Ngh...', '[soft grunt] Mph...'],
    reaction: 'sigh',
  },
  {
    key: 'drink',
    label: 'drink',
    pattern: /\b(drink(?:s|ing)?|take\s+a\s+drink|gulp(?:s|ing)?|swallow(?:s|ing)?|chug(?:s|ging)?|glug)\b/i,
    tag: '[sips and gulps water]',
    prompt: '[sips and gulps water] [swallows] [soft satisfied exhale] Ahh...',
    variants: [
      '[sips and gulps water] [swallows] [soft satisfied exhale] Ahh...',
      '[gulps water] [swallows] [deep relaxed sigh] Ahh...',
    ],
    reaction: 'sigh',
  },
  {
    key: 'sip',
    label: 'sip',
    pattern: /\b(sip(?:s|ping)?|take\s+a\s+sip|slurp(?:s|ing)?)\b/i,
    tag: '[takes a slow sip]',
    prompt: '[takes a slow sip] [swallows] Mmm...',
    variants: ['[takes a slow sip] [swallows] Mmm...', '[slurps gently] [swallows] Ahh...'],
    reaction: 'sigh',
  },
  {
    key: 'suck',
    label: 'suck',
    pattern: /\b(suck(?:s|ing)?)\b/i,
    tag: '[sucks softly]',
    prompt: '[sucks softly] Mmm... [soft exhale]',
    variants: ['[sucks softly] Mmm... [soft exhale]', '[soft sucking sound] Mmm...'],
    reaction: 'teasing',
  },
  {
    key: 'kiss',
    label: 'kiss',
    pattern: /\b(kiss(?:es|ing)?|smooch(?:es)?|mwah)\b/i,
    tag: '[soft intimate kiss]',
    prompt: '[soft intimate kiss] Mwah...',
    variants: ['[soft intimate kiss] Mwah...', '[warm playful kiss] Mwah... [soft exhale]'],
    reaction: 'teasing',
  },
  {
    key: 'chew',
    label: 'chew',
    pattern: /\b(chew(?:s|ing)?|eat(?:s|ing)?\s+(?:a\s+bite|something)|munch(?:es|ing)?|crunch(?:es|ing)?|chomp)\b/i,
    tag: '[chews softly]',
    prompt: '[chews softly] Mmm...',
    variants: ['[chews softly] Mmm...', '[crunches softly] [chews] Mmm...'],
    reaction: 'hum',
  },
  {
    key: 'clap',
    label: 'clap',
    pattern: /\b(clap(?:s|ping)?|applaud(?:s|ing)?|applause)\b/i,
    tag: '[claps hands warmly]',
    prompt: '[claps hands warmly] [claps] ...',
    variants: ['[claps hands warmly] [claps] ...', '[claps enthusiastically] [claps] ...'],
    reaction: 'laughter',
  },
  {
    key: 'pant',
    label: 'heavy breathing / panting',
    pattern: /\b(heavy\s+breath(?:ing|s)?|breathe?\s+heavily|pant(?:s|ing)?)\b/i,
    tag: '[breathes heavily]',
    prompt: '[breathes heavily] [soft breathless panting] Hah... hah... [exhales softly]',
    variants: [
      '[breathes heavily] [soft breathless panting] Hah... hah... [exhales softly]',
      '[soft breathless panting] Hah... [inhales sharply] hah... [soft exhale]',
    ],
    reaction: 'sigh',
  },
  {
    key: 'gasp',
    label: 'gasp',
    pattern: /\b(gasp(?:s|ing)?)\b/i,
    tag: '[sharp surprised gasp]',
    prompt: '[sharp surprised gasp] [soft breathy exhale] ...',
    variants: ['[sharp surprised gasp] [soft breathy exhale] ...', '[soft breathless gasp] Oh...'],
    reaction: 'gasp',
  },
  {
    key: 'sigh',
    label: 'sigh',
    pattern: /\b(sigh(?:s|ing)?|exhale(?:s|ing)?)\b/i,
    tag: '[deep relaxed sigh]',
    prompt: '[deep relaxed sigh] [soft exhale] ...',
    variants: ['[deep relaxed sigh] [soft exhale] ...', '[soft warm sigh] Mmm...'],
    reaction: 'sigh',
  },
  {
    key: 'giggle',
    label: 'giggle',
    pattern: /\b(giggl(?:e|es|ing))\b/i,
    tag: '[warm playful giggle]',
    prompt: '[warm playful giggle] Hehe...',
    variants: ['[warm playful giggle] Hehe...', '[soft breathy giggle] Hehe... [chuckles]'],
    reaction: 'laughter',
  },
  {
    key: 'chuckle',
    label: 'chuckle',
    pattern: /\b(chuckl(?:e|es|ing)|snicker(?:s|ing)?)\b/i,
    tag: '[soft warm chuckle]',
    prompt: '[soft warm chuckle] Mhm...',
    variants: ['[soft warm chuckle] Mhm...', '[warm amused chuckle] Heh...'],
    reaction: 'laughter',
  },
  {
    key: 'laugh',
    label: 'laugh',
    pattern: /\b(laugh(?:s|ing)?)\b/i,
    tag: '[genuine warm laugh]',
    prompt: '[genuine warm laugh] Ha-ha...',
    variants: ['[genuine warm laugh] Ha-ha...', '[bright natural laugh] Hahaha... [soft exhale]'],
    reaction: 'laughter',
  },
  {
    key: 'snort',
    label: 'snort',
    pattern: /\b(snort(?:s|ing)?)\b/i,
    tag: '[playful amused snort]',
    prompt: '[playful amused snort] [soft chuckle] ...',
    variants: ['[playful amused snort] [soft chuckle] ...'],
    reaction: 'laughter',
  },
  {
    key: 'hum',
    label: 'hum',
    pattern: /\b(hum(?:s|ming)?)\b/i,
    tag: '[soft melodic hum]',
    prompt: '[soft melodic hum] Mmm-mmm-mmm...',
    variants: ['[soft melodic hum] Mmm-mmm-mmm...', '[warm gentle hum] Mmm-hm-mmm...'],
    reaction: 'hum',
  },
  {
    key: 'purr',
    label: 'purr',
    pattern: /\b(purr(?:s|ing)?)\b/i,
    tag: '[low affectionate purr]',
    prompt: '[low affectionate purr] Mmm...',
    variants: ['[low affectionate purr] Mmm...', '[soft warm purr] Mmm... [soft exhale]'],
    reaction: 'hum',
  },
  {
    key: 'whisper',
    label: 'whisper',
    pattern: /\b(whisper(?:s|ing)?)\b/i,
    tag: '[whispers closely]',
    prompt: '[whispers closely] Hey...',
    variants: ['[whispers closely] Hey...'],
    reaction: 'teasing',
  },
  {
    key: 'shush',
    label: 'shush',
    pattern: /\b(shush(?:es|ing)?|shh+)\b/i,
    tag: '[gentle shush]',
    prompt: '[gentle shush] Shhh...',
    variants: ['[gentle shush] Shhh...', '[soft calming shush] Shhh...'],
    reaction: 'teasing',
  },
  {
    key: 'cough',
    label: 'cough',
    pattern: /\b(cough(?:s|ing)?)\b/i,
    tag: '[soft natural cough]',
    prompt: '[soft natural cough] ...',
    variants: ['[soft natural cough] ...'],
    reaction: 'sigh',
  },
  {
    key: 'sneeze',
    label: 'sneeze',
    pattern: /\b(sneez(?:e|es|ing)|achoo)\b/i,
    tag: '[natural sneeze]',
    prompt: '[natural sneeze] Achoo!',
    variants: ['[natural sneeze] Achoo!'],
    reaction: 'gasp',
  },
  {
    key: 'yawn',
    label: 'yawn',
    pattern: /\b(yawn(?:s|ing)?)\b/i,
    tag: '[long sleepy yawn]',
    prompt: '[long sleepy yawn] [soft exhale] ...',
    variants: ['[long sleepy yawn] [soft exhale] ...'],
    reaction: 'sigh',
  },
  {
    key: 'throat',
    label: 'clear throat',
    pattern: /\b(clear\s+(?:your\s+)?throat|ahem)\b/i,
    tag: '[clears throat gently]',
    prompt: '[clears throat gently] ...',
    variants: ['[clears throat gently] ...'],
    reaction: 'hum',
  },
  {
    key: 'sob',
    label: 'cry / sob',
    pattern: /\b(cry(?:ing)?|sob(?:s|bing)?|sniffle(?:s|ing)?)\b/i,
    tag: '[soft trembling sniffle]',
    prompt: '[soft trembling sniffle] [quiet sob] ...',
    variants: ['[soft trembling sniffle] [quiet sob] ...'],
    reaction: 'sigh',
  },
  {
    key: 'hiccup',
    label: 'hiccup',
    pattern: /\b(hiccup(?:s|ping)?)\b/i,
    tag: '[tiny surprised hiccup]',
    prompt: '[tiny surprised hiccup] ...',
    variants: ['[tiny surprised hiccup] ...'],
    reaction: 'gasp',
  },
  {
    key: 'snore',
    label: 'snore',
    pattern: /\b(snor(?:e|es|ing))\b/i,
    tag: '[soft sleepy snore]',
    prompt: '[soft sleepy snore] ...',
    variants: ['[soft sleepy snore] ...'],
    reaction: 'sigh',
  },
  {
    key: 'scream',
    label: 'scream',
    pattern: /\b(scream(?:s|ing)?|shriek(?:s|ing)?)\b/i,
    tag: '[sharp startled shriek]',
    prompt: '[sharp startled shriek] Ah!',
    variants: ['[sharp startled shriek] Ah!'],
    reaction: 'gasp',
  },
];

export type ResponseLengthMode = 'normal' | 'extended' | 'continuous';

export interface ResponseLengthIntent {
  mode: ResponseLengthMode;
  isContinuousPureSound: boolean;
  topicHint: string;
}

/**
 * Classifies whether the user wants:
 * - `normal`: everyday snappy conversation (1–3 crisp spoken sentences, never rambling endlessly)
 * - `extended`: a long-form finite response (tell me a story, sing a song, explain in full detail, monologue, rant)
 * - `continuous`: keep going continuously until interrupted ("read a long story", "keep singing", "go on a run",
 *   "keep talking", "keep moaning", "don't stop until I interrupt", "read until I fall asleep", etc.)
 */
export function detectResponseLengthMode(userText: string): ResponseLengthIntent {
  const clean = (userText || '').trim();
  if (!clean) {
    return { mode: 'normal', isContinuousPureSound: false, topicHint: '' };
  }

  const lower = clean.toLowerCase();

  // Explicit continuous / don't-stop-until-interrupted intent
  const isContinuous =
    /\b(keep\s+(?:singing|talking|reading|going|telling|speaking|chatting|humming|whistling|moaning|panting|breathing|laughing|giggling|purring|counting|rambling|rapping|playing|whispering|storytelling|narrating|on\s+going)|don'?t\s+stop|do\s+not\s+stop|never\s+stop|until\s+i\s+(?:stop|interrupt|tell\s+you|say\s+stop|fall\s+asleep)|non[\s-]?stop|on\s+and\s+on|all\s+night|for\s+a\s+long\s+time|as\s+long\s+as\s+you\s+can|go\s+on\s+a\s+(?:long\s+)?(?:run|rant|tangent|roll|tear)|read\s+(?:me\s+)?a\s+long\s+story|tell\s+(?:me\s+)?a\s+long\s+story|long\s+bedtime\s+story|read\s+until|sing\s+until|talk\s+until|keep\s+it\s+going|just\s+keep\s+going)\b/i.test(lower);

  if (isContinuous) {
    const soundCheck = detectExplicitSoundRequest(clean);
    const isContinuousPureSound =
      soundCheck.matched &&
      soundCheck.isPureCommand &&
      !/\b(sing|singing|story|read|reading|talk|talking|rant|run|count|counting|rap|rapping)\b/i.test(lower);
    return {
      mode: 'continuous',
      isContinuousPureSound,
      topicHint: clean.slice(0, 140),
    };
  }

  // Explicit extended / long-form finite intent
  const isExtended =
    /\b(tell\s+(?:me\s+)?a\s+(?:bedtime\s+|scary\s+|romantic\s+|funny\s+|full\s+|whole\s+)?story|read\s+(?:me\s+)?(?:a\s+)?(?:story|chapter|poem|book|passage)|sing\s+(?:me\s+)?(?:a\s+)?song|sing\s+(?:for|to)\s+me|freestyle|rap\s+(?:for|to)\s+me|explain\s+(?:in\s+detail|everything|thoroughly|fully)|walk\s+me\s+through|tell\s+me\s+everything|in\s+full\s+detail|in\s+depth|take\s+your\s+time|don'?t\s+rush|give\s+me\s+a\s+(?:speech|monologue|lecture|breakdown|full\s+explanation)|go\s+into\s+detail|elaborate|full\s+story|whole\s+story|longer\s+(?:answer|reply|response|version))\b/i.test(lower);

  if (isExtended) {
    return {
      mode: 'extended',
      isContinuousPureSound: false,
      topicHint: clean.slice(0, 140),
    };
  }

  return { mode: 'normal', isContinuousPureSound: false, topicHint: '' };
}

/**
 * Picks a fresh organic variant for a given explicit sound key (for continuous or repeated sound performance).
 */
export function getVariedSoundPromptForKey(key: string, turnIndex: number = 0): string {
  const entry = EXPLICIT_SOUND_CATALOG.find(e => e.key === key);
  if (!entry) return '[sighs] ...';
  if (entry.variants.length === 0) return entry.prompt;
  return entry.variants[turnIndex % entry.variants.length];
}

/**
 * Detects when the user explicitly asks the companion to make one or more specific non-verbal sounds
 * (e.g., "whistle", "moan", "drink", "take a drink", "can you whistle for me?", "moan twice",
 * "take a drink and sigh", "kiss me", "keep moaning", "keep whistling").
 * Distinguishes pure sound commands (execute that exact sound immediately!) from longer
 * conversational turns that merely mention or request a sound along with dialogue.
 */
export function detectExplicitSoundRequest(userText: string): ExplicitSoundRequestResult {
  const clean = (userText || '').trim();
  if (!clean) {
    return { matched: false, isPureCommand: false, sounds: [], elevenLabsPrompt: '', tagsSummary: '' };
  }

  // Ignore negative/meta instructions ("don't sigh", "stop making sounds", "why did you laugh")
  if (/\b(don'?t|do\s+not|stop|never|quit|no\s+more|why\s+did\s+you|why\s+are\s+you)\b/i.test(clean) && !/\b(don'?t\s+stop|do\s+not\s+stop)\b/i.test(clean)) {
    return { matched: false, isPureCommand: false, sounds: [], elevenLabsPrompt: '', tagsSummary: '' };
  }

  // Find all matched sound entries in order of appearance
  const foundWithIndex: Array<{ index: number; item: ExplicitSoundMatch }> = [];
  for (const entry of EXPLICIT_SOUND_CATALOG) {
    const m = clean.match(entry.pattern);
    if (m && typeof m.index === 'number') {
      foundWithIndex.push({
        index: m.index,
        item: {
          key: entry.key,
          label: entry.label,
          tag: entry.tag,
          prompt: entry.prompt,
          reaction: entry.reaction,
        },
      });
    }
  }

  if (foundWithIndex.length === 0) {
    return { matched: false, isPureCommand: false, sounds: [], elevenLabsPrompt: '', tagsSummary: '' };
  }

  foundWithIndex.sort((a, b) => a.index - b.index);
  // Deduplicate overlapping keys (e.g., "drink" + "sip" unless genuinely both mentioned)
  const sounds: ExplicitSoundMatch[] = [];
  for (const f of foundWithIndex) {
    if (!sounds.some(s => s.key === f.item.key)) {
      sounds.push(f.item);
    }
    if (sounds.length >= 3) break;
  }

  // Determine whether the user is requesting a sound as a command/imperative
  const words = clean.replace(/[^a-zA-Z0-9\s']/g, ' ').trim().split(/\s+/).filter(Boolean);
  const repeatCount =
    /\b(three\s+times|3\s+times|thrice)\b/i.test(clean) ? 3
    : /\b(twice|two\s+times|2\s+times|couple\s+times|again\s+and\s+again)\b/i.test(clean) ? 2
    : 1;

  // Check if the utterance is purely asking for the sound(s) (no other conversation topic)
  // e.g. "whistle", "moan", "drink", "take a drink", "can you whistle for me?", "give me a soft moan", "moan twice", "keep moaning"
  const commandLeadWord = '(?:hey|okay|ok|alright|now|please|just|go|ahead|and|can|could|will|would|you|do|make|give|me|let|hear|out|take|try|to|keep|don\'?t|stop|a|an|the|some|of|your|really|super|soft|loud|deep|little|quick|big|sexy|cute|playful|long)';
  const commandLeadPattern = new RegExp(`^(?:${commandLeadWord}(?:\\s+${commandLeadWord})*)?$`, 'i');
  const withoutSoundWords = clean
    .replace(/\b(whistl(?:e|es|ing)|wolf\s+whistle|moan(?:s|ing)?|whimper(?:s|ing)?|groan(?:s|ing)?|grunt(?:s|ing)?|drink(?:s|ing)?|water|gulp(?:s|ing)?|swallow(?:s|ing)?|chug(?:s|ging)?|glug|sip(?:s|ping)?|slurp(?:s|ing)?|suck(?:s|ing)?|kiss(?:es|ing)?|smooch(?:es)?|mwah|chew(?:s|ing)?|munch(?:es|ing)?|crunch(?:es|ing)?|chomp|clap(?:s|ping)?|applaud(?:s|ing)?|applause|heavy\s+breath(?:ing|s)?|breathe?\s+heavily|pant(?:s|ing)?|gasp(?:s|ing)?|sigh(?:s|ing)?|exhale(?:s|ing)?|giggl(?:e|es|ing)|chuckl(?:e|es|ing)|snicker(?:s|ing)?|laugh(?:s|ing)?|snort(?:s|ing)?|hum(?:s|ming)?|purr(?:s|ing)?|whisper(?:s|ing)?|shush(?:es|ing)?|shh+|cough(?:s|ing)?|sneez(?:e|es|ing)|achoo|yawn(?:s|ing)?|clear\s+(?:your\s+)?throat|ahem|cry(?:ing)?|sob(?:s|bing)?|sniffle(?:s|ing)?|hiccup(?:s|ping)?|snor(?:e|es|ing)|scream(?:s|ing)?|shriek(?:s|ing)?)\b/gi, ' ')
    .replace(/\b(sound|sounds|noise|noises|for\s+me|right\s+now|please|baby|babe|mi\s+amor|me|and|then|like\s+a\s+real\s+person|real\s+quick|twice|two\s+times|three\s+times|once|again|softly|loudly|quietly|gently|slowly|into\s+the\s+mic|until\s+i\s+stop\s+you|until\s+i\s+say\s+stop)\b/gi, ' ')
    .replace(/[?!.,;:'"()-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const isExplicitRequestVerb =
    words.length <= 3 ||
    /\b(can\s+you|could\s+you|will\s+you|do\s+a|make\s+a|give\s+me\s+a|let\s+me\s+hear|take\s+a|keep|just|now|for\s+me)\b/i.test(clean) ||
    commandLeadPattern.test(withoutSoundWords);

  // Exclude casual conversation sentences like "I want to go get a drink later" or "you made me laugh"
  const isCasualMentionNotRequest =
    /\b(let'?s\s+(?:go\s+)?(?:get|grab)\s+a\s+drink|want\s+a\s+drink|had\s+a\s+drink|drinking\s+(?:wine|coffee|tea|beer)|made\s+me\s+laugh|makes?\s+me\s+laugh|i'?m\s+(?:laughing|crying|yawning|coughing|drinking|eating|sighing))\b/i.test(clean);

  if (isCasualMentionNotRequest) {
    return { matched: false, isPureCommand: false, sounds: [], elevenLabsPrompt: '', tagsSummary: '' };
  }

  // Note: "whisper ..." followed by words to whisper is NOT a pure non-verbal-only command unless <= 4 words
  const isPureCommand =
    !isCasualMentionNotRequest &&
    words.length <= 10 &&
    (withoutSoundWords.length === 0 || commandLeadPattern.test(withoutSoundWords)) &&
    !(sounds.length === 1 && sounds[0].key === 'whisper' && words.length > 4);

  if (!isPureCommand && !isExplicitRequestVerb) {
    return { matched: false, isPureCommand: false, sounds: [], elevenLabsPrompt: '', tagsSummary: '' };
  }

  const expandedSounds: ExplicitSoundMatch[] = [];
  for (const s of sounds) {
    for (let i = 0; i < repeatCount; i++) {
      expandedSounds.push(s);
    }
  }

  const elevenLabsPrompt = expandedSounds.map(s => s.prompt).join(' ');
  const tagsSummary = expandedSounds.map(s => s.tag).join(' ');

  return {
    matched: true,
    isPureCommand,
    sounds: expandedSounds,
    elevenLabsPrompt,
    tagsSummary,
  };
}

// Detects whether text inside *...* is a stage direction vs an italicized title/emphasis
function isStageDirection(inner: string): boolean {
  const clean = inner.trim();
  if (!clean) return true;
  if (clean.length > 45) return true;
  if (mapCueToNonVerbalAudioTag(clean)) return true;
  return /^(?:she|he|her|his|i\s+(?:lean|smile|laugh|sigh|gasp|whisper|moan|look|step|walk|tilt|grab|touch|kiss|bite|wink|blush|chuckle|giggle|groan|suck|gag|breathe|drink|gulp|swallow|eat|chew|clap|whistle|cough|sneeze|yawn|hum|purr)|smiles?|smiling|laughs?|laughing|giggles?|giggling|sighs?|sighing|gasps?|gasping|whispers?|whispering|moans?|moaning|groans?|groaning|chuckles?|chuckling|winks?|winking|blushes?|blushing|leans?|leaning|tilts?|tilting|steps?|stepping|walks?|walking|grabs?|grabbing|squeezes?|squeezing|touches?|touching|kisses?|kissing|bites?|biting|looks?|looking|stares?|staring|studies?|studying|watches?|watching|gazes?|gazing|reaches?|reaching|brushes?|brushing|places?|placing|traces?|tracing|raises?|raising|lowers?|lowering|drops?|dropping|tucks?|tucking|grins?|grinning|smirks?|smirking|purrs?|purring|pants?|panting|breathes?|breathing|heavy\s+breath(?:ing|s)?|slides?|sliding|wraps?|wrapping|pulls?|pulling|pushes?|pushing|nods?|nodding|shakes?|shaking|rolls?|rolling|softly|gently|slowly|quietly|playfully|seductively|gulps?|gulping|slurps?|slurping|gags?|gagging|grunts?|grunting|sucks?|sucking|drinks?|drinking|eats?|eating|chews?|chewing|claps?|clapping|whistles?|whistling|coughs?|coughing|sneezes?|sneezing|yawns?|yawning|hums?|humming|shushes?|shushing|sobs?|sobbing|snores?|snoring|hiccups?|hiccuping|screams?|screaming)\b/i.test(clean);
}

/**
 * Prepares text specifically for ElevenLabs v4/v3 or Gemini TTS audio synthesis:
 * - Converts any bracketed or asterisked non-verbal cues into canonical `[audio tags]`
 * - Preserves EVERY real requested non-verbal sound faithfully (`[whistles softly]`, `[soft breathy moan]`,
 *   `[sips and gulps water]`, `[soft intimate kiss]`, `[claps hands warmly]`, etc.)
 * - Preserves natural multi-sound series AND repeated identical sounds up to 3 consecutive repeats.
 * - Replaces bare onomatopoeia/sound label words ("heavy breathing", "moaning", "whistling", "gulping")
 *   when used as stage directions or standalone cues so they are NEVER spoken aloud as words.
 * - If `allowBracketTags` is false, strips `[...]` and `<...>` tags cleanly.
 */
export type ExpressiveTagSyntax = 'elevenlabs' | 'gemini-tts';

/**
 * Preserves authentic ElevenLabs v4 inline sound tags cleanly without mutating or deleting requested sounds.
 */
function resolveRichElevenLabsVocalTag(rawCue: string, canonicalTag: string): string {
  const clean = rawCue.trim().toLowerCase().replace(/[^a-z\s-]/g, '').replace(/\s+/g, ' ').trim();
  const words = clean ? clean.split(' ') : [];

  // Preserve concise 1-5 word authentic sound cues directly for flagship ElevenLabs v4
  // (e.g. [soft breathy moan], [sips and gulps water], [whistles softly], [soft breathless panting], [claps hands warmly])
  if (
    words.length >= 1 &&
    words.length <= 5 &&
    !/\b(she|he|her|his|my|your)\b/.test(clean) &&
    /\b(whistle|whistles|whistling|moan|moans|moaning|groan|groans|grunt|grunts|gulp|gulps|drink|drinks|drinking|swallow|swallows|sip|sips|slurp|slurps|suck|sucks|sucking|kiss|kisses|chew|chews|crunch|crunches|clap|claps|laugh|laughs|giggle|giggles|chuckle|chuckles|snort|snorts|sigh|sighs|exhale|exhales|inhale|inhales|breath|breathes|breathy|breathless|pant|pants|panting|gasp|gasps|whisper|whispers|shush|shushes|hum|hums|purr|purrs|cough|coughs|sneeze|sneezes|yawn|yawns|clears|throat|sob|sobs|sniffle|hiccup|hiccups|snore|snores|scream|screams|shriek|sings|singing)\b/.test(clean)
  ) {
    // Normalize bare gerund/narrator forms -> expressive verb tags so TTS performs them instead of speaking them
    if (/^(?:heavy|ragged)\s+breath(?:ing|s)?$/.test(clean)) return '[breathes heavily]';
    if (/^moaning$/.test(clean)) return '[soft breathy moan]';
    if (/^whistling$/.test(clean)) return '[whistles softly]';
    if (/^gulping$|^drinking$/.test(clean)) return '[sips and gulps water]';
    if (/^panting$/.test(clean)) return '[soft breathless panting]';
    if (/^giggling$/.test(clean)) return '[warm playful giggle]';
    if (/^laughing$/.test(clean)) return '[genuine warm laugh]';
    if (/^sighing$/.test(clean)) return '[deep relaxed sigh]';
    if (/^gasping$/.test(clean)) return '[sharp surprised gasp]';
    return `[${clean}]`;
  }

  return convertBracketTagForSyntax(canonicalTag, 'elevenlabs');
}

function convertBracketTagForSyntax(bracketTag: string, syntax: ExpressiveTagSyntax): string {
  const clean = bracketTag.toLowerCase();
  if (syntax === 'elevenlabs') {
    switch (clean) {
      case '[whistles]':
      case '[moans]':
      case '[groans]':
      case '[grunts]':
      case '[gulps]':
      case '[slurps]':
      case '[sucks]':
      case '[kisses]':
      case '[chews]':
      case '[claps]':
      case '[laughs]':
      case '[giggles]':
      case '[chuckles]':
      case '[sighs]':
      case '[exhales]':
      case '[gasps]':
      case '[pants]':
      case '[breathes heavily]':
      case '[whispers]':
      case '[shushes]':
      case '[hums]':
      case '[purrs]':
      case '[sings]':
      case '[coughs]':
      case '[sneezes]':
      case '[yawns]':
      case '[snorts]':
      case '[clears throat]':
      case '[sobs]':
      case '[hiccups]':
      case '[snores]':
      case '[screams]':
        return clean;
      case '[heavy breathing]':
        return '[breathes heavily]';
      case '[panting]':
        return '[pants]';
      case '[sucking]':
        return '[sucks]';
      case '[chewing]':
        return '[chews]';
      case '[clapping]':
        return '[claps]';
      default:
        return '';
    }
  }
  switch (clean) {
    case '[laughs]':
    case '[giggles]':
    case '[chuckles]':
    case '[snorts]':
      return '<laugh>';
    case '[gasps]':
      return '<gasp>';
    case '[heavy breathing]':
    case '[breathes heavily]':
    case '[panting]':
    case '[pants]':
      return '<breath> <breath>';
    case '[sighs]':
    case '[exhales]':
    case '[moans]':
    case '[groans]':
    case '[grunts]':
      return '<breath>';
    default:
      return '';
  }
}

export function prepareTextForExpressiveTTS(
  text: string,
  allowBracketTags: boolean = true,
  syntax: ExpressiveTagSyntax = 'elevenlabs'
): string {
  if (!text) return '';
  let result = text;

  // Preserve Gemini backchannel markers like |mhm| or |yeah| for gemini-tts, otherwise turn into clean spoken text
  result = result.replace(/\|([a-zA-Z\s]{1,18})\|/g, (_m, inner) => {
    if (allowBracketTags && syntax === 'gemini-tts') {
      return `|${inner.trim()}|`;
    }
    return inner.trim();
  });

  // 1. Convert bracketed cues [whistles], [moans], [gulps], {moans}, <laughs>, (heavy breathing) into exact tags or strip if non-audible
  result = result.replace(/[\[\{<\(]([^\]\}>\)]{1,95})[\]\}>\)]/g, (_match, inner) => {
    const mapped = mapCueToNonVerbalAudioTag(inner);
    if (mapped) {
      if (!allowBracketTags) return ' ';
      const out = syntax === 'elevenlabs'
        ? resolveRichElevenLabsVocalTag(inner, mapped)
        : convertBracketTagForSyntax(mapped, syntax);
      return out ? ` ${out} ` : ' ';
    }
    if (isStageDirection(inner)) {
      return ' ';
    }
    return ` ${inner.trim()} `;
  });

  // 2. Convert *...* stage directions into exact tag if it's a sound, or strip if it's a visual action
  result = result.replace(/\*([^*]{1,220})\*/g, (_match, inner) => {
    const mapped = mapCueToNonVerbalAudioTag(inner);
    if (mapped) {
      if (!allowBracketTags) return ' ';
      const out = syntax === 'elevenlabs'
        ? resolveRichElevenLabsVocalTag(inner, mapped)
        : convertBracketTagForSyntax(mapped, syntax);
      return out ? ` ${out} ` : ' ';
    }
    return isStageDirection(inner) ? ' ' : ` ${inner.trim()} `;
  });

  // 3. Always strip/convert multi-word & gerund narrator sound descriptors (NEVER allow TTS or Live to read "heavy breathing" or "moaning" aloud)
  const narratorSoundReplacements: Array<[RegExp, string]> = [
    [/\b(?:heavy\s+breath(?:ing|s)?|ragged\s+breath(?:ing|s)?|breathless\s+panting)\b/gi, '[breathes heavily]'],
    [/(^|[.!?…,:;\-–—]\s*|\s+)\b(?:soft|deep|heavy|ragged|sharp)?\s*breath(?:ing|s)?(?:\s+heavily)?\b(?=\s*(?:[,!?.…:;\-–—]|$))/gi, '$1[breathes heavily]'],
    [/(^|[.!?…,:;\-–—]\s*)\b(?:whistles?|whistling)\b(?=\s*(?:[,!?.…:;\-–—]|$))/gi, '$1[whistles]'],
    [/(^|[.!?…,:;\-–—]\s*)\b(?:glug(?:\s+glug)*|gulp(?:s|ing)?)\b(?=\s*(?:[,!?.…:;\-–—]|$))/gi, '$1[gulps]'],
    [/(^|[.!?…,:;\-–—]\s*)\b(?:slurp(?:s|ing)?)\b(?=\s*(?:[,!?.…:;\-–—]|$))/gi, '$1[slurps]'],
    [/(^|[.!?…,:;\-–—]\s*)\b(?:suck(?:s|ing))\b(?=\s*(?:[,!?.…:;\-–—]|$))/gi, '$1[sucks]'],
    [/(^|[.!?…,:;\-–—]\s*)\b(?:chomp(?:\s+chomp)*|munch(?:\s+munch)*|chew(?:s|ing))\b(?=\s*(?:[,!?.…:;\-–—]|$))/gi, '$1[chews]'],
    [/(^|[.!?…,:;\-–—]\s*)\b(?:clap(?:\s+clap)+|clapping)\b(?=\s*(?:[,!?.…:;\-–—]|$))/gi, '$1[claps]'],
    [/(^|[.!?…,:;\-–—]\s*|\s+)\b(?:soft\s+sigh(?:s|ing)?|deep\s+sigh(?:s|ing)?|sighs?|sighing)\b(?=\s*(?:[,!?.…:;\-–—]|$))/gi, '$1[sighs]'],
    [/(^|[.!?…,:;\-–—]\s*|\s+)\b(?:soft\s+gasp(?:s|ing)?|gasps?|gasping)\b(?=\s*(?:[,!?.…:;\-–—]|$))/gi, '$1[gasps]'],
    [/(^|[.!?…,:;\-–—]\s*|\s+)\b(?:soft\s+moan(?:s|ing)?|moans?|moaning|whimpers?|whimpering)\b(?=\s*(?:[,!?.…:;\-–—]|$))/gi, '$1[moans]'],
    [/(^|[.!?…,:;\-–—]\s*|\s+)\b(?:groans?|groaning)\b(?=\s*(?:[,!?.…:;\-–—]|$))/gi, '$1[groans]'],
    [/(^|[.!?…,:;\-–—]\s*|\s+)\b(?:grunts?|grunting)\b(?=\s*(?:[,!?.…:;\-–—]|$))/gi, '$1[grunts]'],
    [/(^|[.!?…,:;\-–—]\s*|\s+)\b(?:pants?|panting)\b(?=\s*(?:[,!?.…:;\-–—]|$))/gi, '$1[pants]'],
    [/(^|[.!?…,:;\-–—]\s*|\s+)\b(?:chuckles?|chuckling|snickers?|snickering)\b(?=\s*(?:[,!?.…:;\-–—]|$))/gi, '$1[chuckles]'],
    [/(^|[.!?…,:;\-–—]\s*|\s+)\b(?:giggles?|giggling)\b(?=\s*(?:[,!?.…:;\-–—]|$))/gi, '$1[giggles]'],
  ];

  for (const [pattern, replacement] of narratorSoundReplacements) {
    result = result.replace(pattern, (...args) => {
      const lead = typeof args[1] === 'string' && replacement.startsWith('$1') ? args[1] : ' ';
      const tagMatch = replacement.match(/(\[[a-z\s]+\])$/i);
      const rawTag = tagMatch ? tagMatch[1] : '';
      if (!allowBracketTags) return lead;
      if (!rawTag) return lead;
      const converted = convertBracketTagForSyntax(rawTag, syntax);
      return converted ? `${lead}${converted}` : lead;
    });
  }

  // 4. Strip stray markdown characters
  result = result.replace(/[\*\_~`]/g, '');
  if (!allowBracketTags) {
    result = result.replace(/\[[^\]]*\]|<[^>]*>/g, ' ');
  } else if (syntax === 'gemini-tts') {
    // Ensure only Gemini-supported vocal bursts remain; strip leftover [tags]
    result = result.replace(/\[[^\]]*\]/g, ' ');
  } else {
    result = result.replace(/<[^>]*>/g, ' ');
  }

  // 5. Strip AI self-reference boilerplate
  result = result.replace(
    /\b(?:as an ai(?: language model| assistant| companion)?|as a (?:virtual|digital) assistant|i am an? (?:ai|artificial intelligence|language model|virtual assistant|digital assistant|bot|computer program)|i'?m an? (?:ai|artificial intelligence|language model|virtual assistant|bot)|i cannot fulfill this request|i can'?t fulfill this request|against my safety guidelines|violates my safety policies|how can i (?:assist|help) you today|let'?s talk about something else|can we talk about something else|let'?s change the subject)\b[,.\s!]*/gi,
    ''
  );

  // 6. Expand common internet acronyms & symbols
  for (const [pattern, sound] of ACRONYM_SOUNDOUTS) {
    const out = allowBracketTags ? convertBracketTagForSyntax(sound, syntax) || sound : 'haha';
    result = result.replace(pattern, out);
  }
  for (const [pattern, sound] of SYMBOL_SOUNDOUTS) {
    result = result.replace(pattern, sound);
  }

  // 7. Strip emojis so TTS never reads emoji names aloud
  result = result.replace(
    /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu,
    ' '
  );

  // 8. Preserve intentional repeated vocal tags (up to 3 consecutive identical sounds like `[giggles] [giggles]` or `[exhales] [exhales]`)
  // while clamping runaway 4+ spam down to 3 repeats
  result = result.replace(/(\[[a-z\s]+\]|<[a-z]+>)(?:\s*\1){3,}/gi, '$1 $1 $1');

  // 9. Clean up whitespace and stray punctuation
  result = result
    .replace(/\s+/g, ' ')
    .replace(/\s+([,?!;])/g, '$1')
    .replace(/([.!?…])\s*[,;:]+/g, '$1')
    .replace(/([,?!;]){2,}/g, '$1')
    .replace(/^[.,;:\s\-–—]+/, '')
    .replace(/\s+/g, ' ')
    .trim();

  return result;
}

export function cleanSpokenDialogue(
  text: string,
  options: { forElevenLabs?: boolean; preserveAudioTags?: boolean; syntax?: ExpressiveTagSyntax } = { forElevenLabs: true, preserveAudioTags: false }
): string {
  if (!text) return '';
  if (options.preserveAudioTags) {
    return prepareTextForExpressiveTTS(text, true, options.syntax || 'elevenlabs');
  }
  return prepareTextForExpressiveTTS(text, false);
}

export function soundOutAllSounds(text: string): string {
  return prepareTextForExpressiveTTS(text, true, 'elevenlabs');
}

export function injectNaturalFillers(text: string): string {
  return text;
}

export function postProcessAIResponse(
  text: string,
  options: { injectFillers?: boolean; soundOut?: boolean; forElevenLabs?: boolean; preserveAudioTags?: boolean; syntax?: ExpressiveTagSyntax } = {}
): string {
  if (!text) return '';
  return cleanSpokenDialogue(text, {
    forElevenLabs: options.forElevenLabs ?? true,
    preserveAudioTags: options.preserveAudioTags ?? false,
    syntax: options.syntax,
  });
}
