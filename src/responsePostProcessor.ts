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

export type SoundSynthesisEngine = 'vocal' | 'sfx';

export interface ExplicitSoundMatch {
  key: string;
  label: string;
  tag: string;
  prompt: string;
  sfxPrompt?: string;
  durationSeconds?: number;
  engine: SoundSynthesisEngine;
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
  engine: SoundSynthesisEngine;
  sfxPrompt?: string;
  sfxVariants?: string[];
  durationSeconds?: number;
  reaction: NonVerbalReactionType;
}> = [
  {
    key: 'whistle',
    label: 'whistle',
    pattern: /\b(whistl(?:e|es|ing)|wolf\s+whistle)\b/i,
    tag: '[whistles softly]',
    prompt: '[whistles softly] ...',
    variants: ['[whistles softly] ...', '[whistles playfully] ...', '[whistles a soft tune] ...'],
    engine: 'vocal',
    reaction: 'teasing',
  },
  {
    key: 'moan',
    label: 'moan',
    pattern: /\b(moan(?:s|ing)?|whimper(?:s|ing)?)\b/i,
    tag: '[sfx: sensual female moan]',
    prompt: '[moans softly] ...',
    variants: ['[moans softly] ...', '[soft breathy moan] ...'],
    engine: 'sfx',
    sfxPrompt: 'Intimate close-mic recording of a young woman letting out a soft breathy trembling vocal moan of ecstasy, delicate feminine pitch, quiet room',
    sfxVariants: [
      'Intimate close-mic recording of a young woman letting out a soft breathy trembling vocal moan of ecstasy, delicate feminine pitch, quiet room',
      'Close-mic recording of a young woman making a gentle sensual trembling female pleasure moan, warm delicate feminine pitch, quiet bedroom',
      'Intimate close-mic soft breathless feminine moan of intense pleasure from a young woman, delicate airy female voice, quiet room',
    ],
    durationSeconds: 2.0,
    reaction: 'teasing',
  },
  {
    key: 'groan',
    label: 'groan',
    pattern: /\b(groan(?:s|ing)?)\b/i,
    tag: '[soft feminine groan]',
    prompt: '[soft feminine groan] Mmh...',
    variants: ['[soft feminine groan] Mmh...', '[soft tired feminine groan] ...'],
    engine: 'vocal',
    reaction: 'sigh',
  },
  {
    key: 'grunt',
    label: 'grunt',
    pattern: /\b(grunt(?:s|ing)?)\b/i,
    tag: '[soft feminine groan of effort]',
    prompt: '[soft feminine groan of effort] Mmh...',
    variants: [
      '[soft feminine groan of effort] Mmh...',
      '[light feminine effort groan] Mmh...',
    ],
    engine: 'vocal',
    reaction: 'sigh',
  },
  {
    key: 'drink',
    label: 'drink',
    pattern: /\b(drink(?:s|ing)?|take\s+a\s+drink|gulp(?:s|ing)?|swallow(?:s|ing)?|chug(?:s|ging)?|glug)\b/i,
    tag: '[sfx: woman drinking water]',
    prompt: '[sips and gulps water] [swallows] ...',
    variants: ['[sips and gulps water] [swallows] ...'],
    engine: 'sfx',
    sfxPrompt: 'Close-mic realistic sound of a young woman taking a refreshing gulp of cold water from a glass, two natural throat swallows and a soft feminine breath out, quiet room',
    sfxVariants: [
      'Close-mic realistic sound of a young woman taking a refreshing gulp of cold water from a glass, two natural throat swallows and a soft feminine breath out, quiet room',
      'Close-mic realistic sound of a young woman drinking cold water from a glass with soft natural swallows, quiet room',
    ],
    durationSeconds: 2.4,
    reaction: 'sigh',
  },
  {
    key: 'sip',
    label: 'sip',
    pattern: /\b(sip(?:s|ping)?|take\s+a\s+sip|slurp(?:s|ing)?)\b/i,
    tag: '[sfx: gentle warm sip]',
    prompt: '[takes a slow sip] [swallows] ...',
    variants: ['[takes a slow sip] [swallows] ...'],
    engine: 'sfx',
    sfxPrompt: 'Close-mic realistic sound of a young woman taking a slow gentle sip from a warm mug and swallowing softly, quiet room',
    sfxVariants: [
      'Close-mic realistic sound of a young woman taking a slow gentle sip from a warm mug and swallowing softly, quiet room',
      'Close-mic soft delicate sip and gentle swallow of a warm drink in a quiet room',
    ],
    durationSeconds: 1.9,
    reaction: 'sigh',
  },
  {
    key: 'suck',
    label: 'suck',
    pattern: /\b(suck(?:s|ing)?)\b/i,
    tag: '[sfx: wet mouth suction]',
    prompt: '[sucks softly] ...',
    variants: ['[sucks softly] ...'],
    engine: 'sfx',
    sfxPrompt: 'Close-mic realistic wet mouth slurping and soft juicy suction on a popsicle, gentle wet saliva pop, quiet room',
    sfxVariants: [
      'Close-mic realistic wet mouth slurping and soft juicy suction on a popsicle, gentle wet saliva pop, quiet room',
      'Close-up wet lip kiss and gentle wet mouth suction sound, moist delicate smooch and soft wet lip pop, quiet room',
    ],
    durationSeconds: 1.8,
    reaction: 'teasing',
  },
  {
    key: 'kiss',
    label: 'kiss',
    pattern: /\b(kiss(?:es|ing)?|smooch(?:es)?|mwah)\b/i,
    tag: '[sfx: wet lip kiss]',
    prompt: '[soft intimate kiss] ...',
    variants: ['[soft intimate kiss] ...'],
    engine: 'sfx',
    sfxPrompt: 'Close-up wet lip kiss and gentle affectionate smooch from a young woman, moist delicate lip pop, quiet room',
    sfxVariants: [
      'Close-up wet lip kiss and gentle affectionate smooch from a young woman, moist delicate lip pop, quiet room',
      'Close-up soft tender kiss sound from a young woman with gentle lip smooch, quiet room',
    ],
    durationSeconds: 1.4,
    reaction: 'teasing',
  },
  {
    key: 'chew',
    label: 'chew',
    pattern: /\b(chew(?:s|ing)?|eat(?:s|ing)?\s+(?:a\s+bite|something)|munch(?:es|ing)?|crunch(?:es|ing)?|chomp)\b/i,
    tag: '[sfx: crisp crunchy bite]',
    prompt: '[chews softly] ...',
    variants: ['[chews softly] ...'],
    engine: 'sfx',
    sfxPrompt: 'Close-mic realistic sound of taking a crisp bite and chewing a crunchy snack naturally in a quiet room',
    sfxVariants: [
      'Close-mic realistic sound of taking a crisp bite and chewing a crunchy snack naturally in a quiet room',
      'Close-mic gentle munching and crunching on a crispy snack in a quiet room',
    ],
    durationSeconds: 2.0,
    reaction: 'hum',
  },
  {
    key: 'clap',
    label: 'clap',
    pattern: /\b(clap(?:s|ping)?|applaud(?:s|ing)?|applause)\b/i,
    tag: '[sfx: warm hand clapping]',
    prompt: '[claps hands warmly] ...',
    variants: ['[claps hands warmly] ...'],
    engine: 'sfx',
    sfxPrompt: 'Close-mic realistic sound of one person clapping their hands warmly four times in a natural quiet room, crisp organic hand claps',
    sfxVariants: [
      'Close-mic realistic sound of one person clapping their hands warmly four times in a natural quiet room, crisp organic hand claps',
      'Close-mic enthusiastic rhythmic hand clapping by one person in a cozy quiet room',
    ],
    durationSeconds: 2.0,
    reaction: 'laughter',
  },
  {
    key: 'pant',
    label: 'heavy breathing / panting',
    pattern: /\b(heavy\s+breath(?:ing|s)?|breathe?\s+heavily|pant(?:s|ing)?)\b/i,
    tag: '[breathes heavily]',
    prompt: '[breathes heavily] [soft breathless panting] ...',
    variants: [
      '[breathes heavily] [soft breathless panting] ...',
      '[soft breathless panting] [exhales softly] ...',
    ],
    engine: 'vocal',
    reaction: 'sigh',
  },
  {
    key: 'gasp',
    label: 'gasp',
    pattern: /\b(gasp(?:s|ing)?)\b/i,
    tag: '[sharp surprised gasp]',
    prompt: '[sharp surprised gasp] ...',
    variants: ['[sharp surprised gasp] ...', '[soft breathless gasp] ...'],
    engine: 'vocal',
    reaction: 'gasp',
  },
  {
    key: 'sigh',
    label: 'sigh',
    pattern: /\b(sigh(?:s|ing)?|exhale(?:s|ing)?)\b/i,
    tag: '[deep relaxed sigh]',
    prompt: '[deep relaxed sigh] [soft exhale] ...',
    variants: ['[deep relaxed sigh] [soft exhale] ...', '[soft warm sigh] ...'],
    engine: 'vocal',
    reaction: 'sigh',
  },
  {
    key: 'giggle',
    label: 'giggle',
    pattern: /\b(giggl(?:e|es|ing))\b/i,
    tag: '[giggles softly]',
    prompt: '[giggles softly] ...',
    variants: ['[giggles softly] ...', '[laughs happily] ...', '[warm playful giggle] ...'],
    engine: 'vocal',
    reaction: 'laughter',
  },
  {
    key: 'chuckle',
    label: 'chuckle',
    pattern: /\b(chuckl(?:e|es|ing)|snicker(?:s|ing)?)\b/i,
    tag: '[chuckles warmly]',
    prompt: '[chuckles warmly] ...',
    variants: ['[chuckles warmly] ...', '[soft amused chuckle] ...'],
    engine: 'vocal',
    reaction: 'laughter',
  },
  {
    key: 'laugh',
    label: 'laugh',
    pattern: /\b(laugh(?:s|ing)?)\b/i,
    tag: '[laughs happily]',
    prompt: '[laughs happily] ...',
    variants: [
      '[laughs happily] ...',
      '[laughs warmly] [giggles] ...',
      '[laughs naturally] ...',
    ],
    engine: 'vocal',
    reaction: 'laughter',
  },
  {
    key: 'snort',
    label: 'snort',
    pattern: /\b(snort(?:s|ing)?)\b/i,
    tag: '[playful amused snort]',
    prompt: '[playful amused snort] [giggles softly] ...',
    variants: ['[playful amused snort] [giggles softly] ...'],
    engine: 'vocal',
    reaction: 'laughter',
  },
  {
    key: 'hum',
    label: 'hum',
    pattern: /\b(hum(?:s|ming)?)\b/i,
    tag: '[hums softly]',
    prompt: '[hums softly] ...',
    variants: ['[hums softly] ...', '[warm gentle hum] ...'],
    engine: 'vocal',
    reaction: 'hum',
  },
  {
    key: 'purr',
    label: 'purr',
    pattern: /\b(purr(?:s|ing)?)\b/i,
    tag: '[soft affectionate feminine purr]',
    prompt: '[soft affectionate feminine purr] ...',
    variants: ['[soft affectionate feminine purr] ...', '[soft warm purr] [exhales softly] ...'],
    engine: 'vocal',
    reaction: 'hum',
  },
  {
    key: 'whisper',
    label: 'whisper',
    pattern: /\b(whisper(?:s|ing)?)\b/i,
    tag: '[whispers closely]',
    prompt: '[whispers closely] Hey...',
    variants: ['[whispers closely] Hey...'],
    engine: 'vocal',
    reaction: 'teasing',
  },
  {
    key: 'shush',
    label: 'shush',
    pattern: /\b(shush(?:es|ing)?|shh+)\b/i,
    tag: '[gentle shush]',
    prompt: '[gentle shush] Shhh...',
    variants: ['[gentle shush] Shhh...', '[soft calming shush] Shhh...'],
    engine: 'vocal',
    reaction: 'teasing',
  },
  {
    key: 'cough',
    label: 'cough',
    pattern: /\b(cough(?:s|ing)?)\b/i,
    tag: '[soft feminine cough]',
    prompt: '[soft feminine cough] ...',
    variants: ['[soft feminine cough] ...'],
    engine: 'vocal',
    reaction: 'sigh',
  },
  {
    key: 'sneeze',
    label: 'sneeze',
    pattern: /\b(sneez(?:e|es|ing)|achoo)\b/i,
    tag: '[cute feminine sneeze]',
    prompt: '[cute feminine sneeze] ...',
    variants: ['[cute feminine sneeze] ...'],
    engine: 'vocal',
    reaction: 'gasp',
  },
  {
    key: 'yawn',
    label: 'yawn',
    pattern: /\b(yawn(?:s|ing)?)\b/i,
    tag: '[soft sleepy yawn]',
    prompt: '[soft sleepy yawn] [soft exhale] ...',
    variants: ['[soft sleepy yawn] [soft exhale] ...'],
    engine: 'vocal',
    reaction: 'sigh',
  },
  {
    key: 'throat',
    label: 'clear throat',
    pattern: /\b(clear\s+(?:your\s+)?throat|ahem)\b/i,
    tag: '[clears throat gently]',
    prompt: '[clears throat gently] ...',
    variants: ['[clears throat gently] ...'],
    engine: 'vocal',
    reaction: 'hum',
  },
  {
    key: 'sob',
    label: 'cry / sob',
    pattern: /\b(cry(?:ing)?|sob(?:s|bing)?|sniffle(?:s|ing)?)\b/i,
    tag: '[soft trembling sniffle]',
    prompt: '[soft trembling sniffle] [quiet sob] ...',
    variants: ['[soft trembling sniffle] [quiet sob] ...'],
    engine: 'vocal',
    reaction: 'sigh',
  },
  {
    key: 'hiccup',
    label: 'hiccup',
    pattern: /\b(hiccup(?:s|ping)?)\b/i,
    tag: '[tiny surprised hiccup]',
    prompt: '[tiny surprised hiccup] ...',
    variants: ['[tiny surprised hiccup] ...'],
    engine: 'vocal',
    reaction: 'gasp',
  },
  {
    key: 'snore',
    label: 'snore',
    pattern: /\b(snor(?:e|es|ing))\b/i,
    tag: '[soft sleepy snore]',
    prompt: '[soft sleepy snore] ...',
    variants: ['[soft sleepy snore] ...'],
    engine: 'vocal',
    reaction: 'sigh',
  },
  {
    key: 'scream',
    label: 'scream',
    pattern: /\b(scream(?:s|ing)?|shriek(?:s|ing)?)\b/i,
    tag: '[sharp startled feminine shriek]',
    prompt: '[sharp startled feminine shriek] ...',
    variants: ['[sharp startled feminine shriek] ...'],
    engine: 'vocal',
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

  // Explicit continuous / don't-stop-until-interrupted intent (works for ANY sound too, e.g. "keep snapping", "keep knocking")
  const isContinuous =
    /\b(keep\s+(?:singing|talking|reading|going|telling|speaking|chatting|humming|whistling|moaning|panting|breathing|laughing|giggling|purring|counting|rambling|rapping|playing|whispering|storytelling|narrating|snapping|clapping|knocking|tapping|pouring|crunching|clicking|shivering|beatboxing|meowing|howling|drinking|sipping|kissing|sighing|groaning|on\s+going)|don'?t\s+stop|do\s+not\s+stop|never\s+stop|until\s+i\s+(?:stop|interrupt|tell\s+you|say\s+stop|fall\s+asleep)|non[\s-]?stop|on\s+and\s+on|all\s+night|for\s+a\s+long\s+time|as\s+long\s+as\s+you\s+can|go\s+on\s+a\s+(?:long\s+)?(?:run|rant|tangent|roll|tear)|read\s+(?:me\s+)?a\s+long\s+story|tell\s+(?:me\s+)?a\s+long\s+story|long\s+bedtime\s+story|read\s+until|sing\s+until|talk\s+until|keep\s+it\s+going|just\s+keep\s+going)\b/i.test(lower);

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
 * Picks a fresh organic variant for a given explicit sound match (vocal OR sfx) for continuous/repeated playback.
 */
export function getVariedSoundPromptForKey(key: string, turnIndex: number = 0, fallbackPrompt?: string): string {
  const entry = EXPLICIT_SOUND_CATALOG.find(e => e.key === key);
  if (!entry) return fallbackPrompt || '[sighs] ...';
  if (entry.engine === 'sfx' && entry.sfxVariants && entry.sfxVariants.length > 0) {
    return entry.sfxVariants[turnIndex % entry.sfxVariants.length];
  }
  if (entry.variants.length === 0) return entry.prompt;
  return entry.variants[turnIndex % entry.variants.length];
}

// Classifies whether an arbitrary open-ended sound request is best performed in HER voice (eleven_v4)
// vs. ultra-realistic studio foley physics (ElevenLabs Sound Effects v2)
const OPEN_ENDED_VOCAL_PATTERN = /\b(click(?:s|ing)?\s+(?:your\s+)?tongue|tongue\s+click|pop(?:s|ping)?\s+(?:your\s+)?lips|lip\s+pop|smack(?:s|ing)?\s+(?:your\s+)?lips|shiver(?:s|ing)?|chatter(?:s|ing)?\s+(?:your\s+)?teeth|meow(?:s|ing)?|purr(?:s|ing)?|howl(?:s|ing)?|growl(?:s|ing)?|hiss(?:es|ing)?|gargl(?:e|es|ing)|beatbox(?:es|ing)?|raspberry|blow(?:s|ing)?\s+a\s+raspberry|burp(?:s|ing)?|belch(?:es|ing)?|cackl(?:e|es|ing)|whin(?:e|es|ing)|coo(?:s|ing)?|stutter(?:s|ing)?|mumbl(?:e|es|ing)|babbl(?:e|es|ing)|yodel(?:s|ing)?|trill(?:s|ing)?|ululat(?:e|es|ing)|gag(?:s|ging)?|retching|sniff(?:s|ing)?|inhale(?:s|ing)?|breathe|breath)\b/i;

const OPEN_ENDED_DIRECT_ACTION_PATTERN = /\b(snap(?:s|ping)?\s+(?:your\s+)?fingers|finger\s+snap|click(?:s|ing)?\s+(?:your\s+)?tongue|tongue\s+click|pop(?:s|ping)?\s+(?:your\s+)?lips|smack(?:s|ing)?\s+(?:your\s+)?lips|blow(?:s|ing)?\s+a\s+raspberry|crack(?:s|ing)?\s+(?:your\s+)?knuckles|knock(?:s|ing)?(?:\s+on\s+(?:the\s+)?(?:door|table|wood|desk|wall))?|pour(?:s|ing)?\s+(?:a\s+|some\s+)?(?:water|coffee|tea|wine|drink|glass)|crunch(?:es|ing)?\s+(?:on\s+)?(?:ice|chips|apple|food)|clink(?:s|ing)?\s+glasses|tap(?:s|ping)?\s+(?:your\s+)?(?:fingers|foot|feet|table|desk)|stomp(?:s|ing)?\s+(?:your\s+)?(?:foot|feet)|slap(?:s|ping)?|spank(?:s|ing)?|beatbox(?:es|ing)?|gargl(?:e|es|ing)|burp(?:s|ing)?|belch(?:es|ing)?|fart(?:s|ing)?|shiver(?:s|ing)?|meow(?:s|ing)?|bark(?:s|ing)?|woof(?:s|ing)?|howl(?:s|ing)?|growl(?:s|ing)?|hiss(?:es|ing)?|roar(?:s|ing)?|moo(?:s|ing)?|chirp(?:s|ing)?|quack(?:s|ing)?|oink(?:s|ing)?|cluck(?:s|ing)?|neigh(?:s|ing)?|sizzl(?:e|es|ing)|drumroll|heartbeat|rain(?:ing|fall)?|thunder(?:storm)?|ocean\s+waves|fire\s+crackling|door\s+creak(?:ing)?|door\s+slam(?:ming)?|footsteps|zipper|camera\s+shutter|clock\s+ticking|keys\s+jingling|glass\s+breaking|pop(?:s|ping)?\s+(?:a\s+)?(?:cork|bubble|champagne))\b/i;

function buildOpenEndedSoundMatch(rawPhrase: string, repeatCount: number): ExplicitSoundMatch {
  const cleanPhrase = rawPhrase
    .replace(/\b(please|right\s+now|for\s+me|baby|babe|mi\s+amor|real\s+quick|into\s+the\s+mic|until\s+i\s+stop(?:\s+you)?|keep)\b/gi, ' ')
    .replace(/[?!.,;:'"()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const label = cleanPhrase.slice(0, 64) || 'sound';
  const isVocal = OPEN_ENDED_VOCAL_PATTERN.test(cleanPhrase);

  if (isVocal) {
    const tagPhrase = label
      .replace(/^your\s+/i, '')
      .replace(/\byour\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
    // Always keep vocal tags purely descriptive + '...' (ZERO fake spelled syllables!) and anchor feminine gender
    const femininePrefix = /\b(female|feminine|woman|soft)\b/i.test(tagPhrase) ? '' : 'soft feminine ';
    const safeTag = `[${femininePrefix}${tagPhrase.slice(0, 40)}]`;
    return {
      key: `open_vocal_${tagPhrase.replace(/\s+/g, '_').slice(0, 24)}`,
      label,
      tag: safeTag,
      prompt: `${safeTag} ...`,
      engine: 'vocal',
      reaction: 'teasing',
    };
  }

  const countHint = repeatCount === 3 ? ' three times' : repeatCount === 2 ? ' twice' : '';
  const isAmbient = /\b(rain|thunder|ocean|waves|wind|fire|crackling|heartbeat|footsteps|clock\s+ticking|pouring|shower|waterfall|forest|birds|typing|keyboard)\b/i.test(label);
  const isHumanMouthOrVocal = /\b(mouth|lip|tongue|kiss|suck|slurp|gulp|swallow|drink|sip|chew|bite|eat|spit|lick|blow|pant|breath|sigh|moan|groan|grunt|laugh|giggle|chuckle|scream|shriek|yawn|cough|sneeze|sob|cry|hum|whistle|purr|burp|gargle|snore)\b/i.test(label);
  const sfxPrompt = isHumanMouthOrVocal
    ? `Close-mic realistic sound of a young woman performing ${label}${countHint}, natural delicate feminine acoustics, quiet room`
    : `Close-mic realistic studio foley sound of ${label}${countHint}, crisp natural acoustics, quiet room`;
  return {
    key: `open_sfx_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 28)}`,
    label,
    tag: `[sfx: ${label}${countHint}]`,
    prompt: `[${label}] ...`,
    sfxPrompt,
    durationSeconds: isAmbient ? 3.2 : repeatCount > 1 ? 2.6 : 1.9,
    engine: 'sfx',
    reaction: 'hum',
  };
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

  // Find all matched known catalog sound entries in order of appearance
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
          sfxPrompt: entry.sfxPrompt,
          durationSeconds: entry.durationSeconds,
          engine: entry.engine,
          reaction: entry.reaction,
        },
      });
    }
  }

  const words = clean.replace(/[^a-zA-Z0-9\s']/g, ' ').trim().split(/\s+/).filter(Boolean);
  const repeatCount =
    /\b(three\s+times|3\s+times|thrice)\b/i.test(clean) ? 3
    : /\b(twice|two\s+times|2\s+times|couple\s+times|again\s+and\s+again)\b/i.test(clean) ? 2
    : 1;

  // OPEN-ENDED ARBITRARY SOUND DETECTION (unlimited — NOT restricted to the 29-item catalog!)
  // Catches "make a <anything> sound", "sound of <anything>", "sound like a <anything>",
  // "snap your fingers", "knock on the door", "pour some water", "click your tongue", "meow", "shiver", "thunder", etc.
  if (foundWithIndex.length === 0) {
    let openSoundDesc = '';
    let isExplicitOpenPure = false;

    const patternSoundOf = clean.match(
      /(?:make|do|give\s+me|play|let\s+me\s+hear|perform|can\s+you\s+(?:make|do|play))\s+(?:the\s+|a\s+|an\s+)?(?:sound|noise)\s+of\s+(.+)/i
    );
    const patternXSound = clean.match(
      /(?:make|do|give\s+me|play|let\s+me\s+hear|perform|can\s+you\s+(?:make|do|play))\s+(?:a\s+|an\s+|the\s+|some\s+)?(.+?)\s+(?:sound|noise|effect)s?\b/i
    );
    const patternSoundLike = clean.match(
      /(?:sound\s+like|imitate|do\s+an\s+impression\s+of)\s+(?:a\s+|an\s+|the\s+)?(.+)/i
    );
    const directActionMatch = clean.match(OPEN_ENDED_DIRECT_ACTION_PATTERN);

    if (patternSoundOf?.[1]) {
      openSoundDesc = patternSoundOf[1].trim();
      isExplicitOpenPure = !/\b(and\s+(?:say|tell|talk|ask|read|sing)|while\s+(?:you|talking|telling|reading|singing))\b/i.test(clean) && words.length <= 14;
    } else if (patternXSound?.[1]) {
      openSoundDesc = patternXSound[1].trim();
      isExplicitOpenPure = !/\b(and\s+(?:say|tell|talk|ask|read|sing)|while\s+(?:you|talking|telling|reading|singing))\b/i.test(clean) && words.length <= 14;
    } else if (patternSoundLike?.[1]) {
      openSoundDesc = patternSoundLike[1].trim();
      isExplicitOpenPure = !/\b(and\s+(?:say|tell|talk|ask|read|sing)|while\s+(?:you|talking|telling|reading|singing))\b/i.test(clean) && words.length <= 12;
    } else if (directActionMatch) {
      const startsWithAction = (directActionMatch.index ?? -1) === 0;
      const hasCommandFraming =
        words.length <= 5 ||
        startsWithAction ||
        /\b(can\s+you|could\s+you|will\s+you|would\s+you|please|just|go\s+ahead|do|make|give\s+me|let\s+me\s+hear|keep|now|for\s+me|and\s+(?:say|tell|ask|whisper))\b/i.test(clean);
      const isCasualTalk = /\b(i\s+(?:heard|like|love|hate|want|need|just|was)|it'?s\s+raining|going\s+to\s+rain|did\s+you\s+hear|someone\s+knocked)\b/i.test(clean);
      if (hasCommandFraming && !isCasualTalk) {
        openSoundDesc = directActionMatch[0].trim();
        const hasDialogueTask = /\b(and\s+(?:say|tell|talk|ask|read|sing|explain|whisper)|while\s+(?:you|talking|telling|reading|singing))\b/i.test(clean);
        isExplicitOpenPure = !hasDialogueTask && words.length <= 10;
      }
    }

    if (!openSoundDesc) {
      return { matched: false, isPureCommand: false, sounds: [], elevenLabsPrompt: '', tagsSummary: '' };
    }

    const openMatch = buildOpenEndedSoundMatch(openSoundDesc, repeatCount);
    return {
      matched: true,
      isPureCommand: isExplicitOpenPure,
      sounds: [openMatch],
      elevenLabsPrompt: openMatch.prompt,
      tagsSummary: openMatch.tag,
    };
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

// Purely visual silent stage actions that should NEVER be passed as audio tags
const SILENT_VISUAL_STAGE_REGEX = /\b(smiles?|smiling|grins?|grinning|smirks?|smirking|winks?|winking|blushes?|blushing|looks?|looking|stares?|staring|gazes?|gazing|watches?|watching|tilts?|tilting|nods?|nodding|shakes?\s+head|leans?|leaning|walks?|walking|steps?|stepping|sits?|sitting|stands?|standing|raises?\s+eyebrow|rolls?\s+eyes|shrugs?|shrugging|reaches?|reaching|brushes?\s+hair|tucks?\s+hair|bites?\s+lip|crosses?\s+arms)\b/i;

/**
 * Preserves ANY authentic ElevenLabs v4 inline vocal tag (unlimited — no longer restricted to a 29-word whitelist!)
 * while normalizing bare gerunds so TTS performs them instead of speaking them aloud.
 */
function resolveRichElevenLabsVocalTag(rawCue: string, canonicalTag: string | null): string {
  const trimmed = rawCue.trim();
  // Preserve explicit inline SFX tags `[sfx: ...]` verbatim for our ElevenLabs Sound Effects v2 engine!
  if (/^sfx:\s*/i.test(trimmed)) {
    const desc = trimmed.replace(/^sfx:\s*/i, '').replace(/[\[\]]/g, '').trim();
    return desc.length >= 2 ? `[sfx: ${desc.slice(0, 140)}]` : '';
  }

  const clean = trimmed.toLowerCase().replace(/[^a-z\s-]/g, '').replace(/\s+/g, ' ').trim();
  const words = clean ? clean.split(' ') : [];

  if (
    words.length >= 1 &&
    words.length <= 7 &&
    !/\b(she|he|her|his|my|your)\b/.test(clean) &&
    !SILENT_VISUAL_STAGE_REGEX.test(clean)
  ) {
    if (/^(?:heavy|ragged)\s+breath(?:ing|s)?$/.test(clean)) return '[breathes heavily]';
    if (/^moaning$/.test(clean)) return '[soft intimate breathy moan]';
    if (/^whistling$/.test(clean)) return '[whistles softly]';
    if (/^gulping$|^drinking$/.test(clean)) return '[sips and gulps water]';
    if (/^panting$/.test(clean)) return '[soft breathless panting]';
    if (/^giggling$/.test(clean)) return '[warm playful giggle]';
    if (/^laughing$/.test(clean)) return '[genuine warm laugh]';
    if (/^sighing$/.test(clean)) return '[deep relaxed sigh]';
    if (/^gasping$/.test(clean)) return '[sharp surprised gasp]';
    return `[${clean}]`;
  }

  return canonicalTag ? convertBracketTagForSyntax(canonicalTag, 'elevenlabs') : '';
}

function convertBracketTagForSyntax(bracketTag: string, syntax: ExpressiveTagSyntax): string {
  const clean = bracketTag.toLowerCase();
  if (syntax === 'elevenlabs') {
    if (/^\[sfx:\s*.+\]$/i.test(bracketTag)) return bracketTag;
    if (clean === '[heavy breathing]') return '[breathes heavily]';
    if (clean === '[panting]') return '[pants]';
    if (clean === '[sucking]') return '[sucks]';
    if (clean === '[chewing]') return '[chews]';
    if (clean === '[clapping]') return '[claps]';
    if (/^\[[a-z][a-z\s-]{1,60}\]$/.test(clean)) return clean;
    return '';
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

  // Protect resolved audio/sfx tags with opaque placeholders so downstream narrator regexes
  // NEVER inject nested brackets into `[sfx: ...]` or leak tag internals into spoken TTS!
  const protectedTags: string[] = [];
  const stashTag = (tag: string): string => {
    if (!tag) return ' ';
    const idx = protectedTags.length;
    protectedTags.push(tag);
    return ` \uE000TAG${idx}\uE001 `;
  };

  // 1a. Square-bracket tags `[...]` — handle ANY length up to 400 chars cleanly (never leave long `[sfx: ...]` unmatched!)
  result = result.replace(/\[([^\]]{1,400})\]/g, (_match, inner) => {
    const trimmedInner = inner.trim();
    if (!allowBracketTags) return ' ';
    if (/^sfx:\s*/i.test(trimmedInner)) {
      if (syntax !== 'elevenlabs') return ' ';
      const desc = trimmedInner.replace(/^sfx:\s*/i, '').replace(/[\[\]]/g, '').trim();
      return desc.length >= 2 ? stashTag(`[sfx: ${desc.slice(0, 200)}]`) : ' ';
    }
    const mapped = mapCueToNonVerbalAudioTag(trimmedInner);
    if (mapped) {
      const out = syntax === 'elevenlabs'
        ? resolveRichElevenLabsVocalTag(trimmedInner, mapped)
        : convertBracketTagForSyntax(mapped, syntax);
      return out ? stashTag(out) : ' ';
    }
    if (SILENT_VISUAL_STAGE_REGEX.test(trimmedInner) || isStageDirection(trimmedInner)) {
      return ' ';
    }
    // Open-ended vocal tag support: preserve ANY concise 1-7 word bracketed vocal direction for flagship ElevenLabs v4!
    if (syntax === 'elevenlabs') {
      const out = resolveRichElevenLabsVocalTag(trimmedInner, null);
      if (out) return stashTag(out);
    }
    return ' ';
  });

  // 1b. Other delimited cues `{...}`, `<...>`, `(...)` — map known audible cues or strip visual stage directions
  result = result.replace(/[\{<\(]([^\}\>\)]{1,140})[\}\>\)]/g, (_match, inner) => {
    if (/^sfx:\s*/i.test(inner.trim())) return ' ';
    const mapped = mapCueToNonVerbalAudioTag(inner);
    if (mapped) {
      if (!allowBracketTags) return ' ';
      const out = syntax === 'elevenlabs'
        ? resolveRichElevenLabsVocalTag(inner, mapped)
        : convertBracketTagForSyntax(mapped, syntax);
      return out ? stashTag(out) : ' ';
    }
    if (isStageDirection(inner)) {
      return ' ';
    }
    return ` ${inner.trim()} `;
  });

  // 2. Convert *...* stage directions into exact tag if it's a sound, or strip if it's a visual action
  result = result.replace(/\*([^*]{1,220})\*/g, (_match, inner) => {
    if (/^sfx:\s*/i.test(inner.trim())) return ' ';
    const mapped = mapCueToNonVerbalAudioTag(inner);
    if (mapped) {
      if (!allowBracketTags) return ' ';
      const out = syntax === 'elevenlabs'
        ? resolveRichElevenLabsVocalTag(inner, mapped)
        : convertBracketTagForSyntax(mapped, syntax);
      return out ? stashTag(out) : ' ';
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
      return converted ? `${lead}${stashTag(converted)}` : lead;
    });
  }

  // 4. Strip stray markdown characters and any leftover raw/unclosed brackets
  result = result.replace(/[\*\_~`]/g, '');
  result = result.replace(/\[[^\]]*\]|\[[^\]]*$|[^\[]*\]|<[^>]*>/g, ' ');

  // 4b. Ironclad guard: NEVER allow internal SFX acoustic prompt fragments to leak into spoken text!
  result = result.replace(/\b(?:delicate\s+feminine\s+pitch|feminine\s+delicate\s+pitch|close[\s-]?mic\s+recording|quiet\s+room|quiet\s+bedroom|studio\s+foley|sfx\s*:)\b[,.\s]*/gi, ' ');

  // 5. Strip AI self-reference boilerplate
  result = result.replace(
    /\b(?:as an ai(?: language model| assistant| companion)?|as a (?:virtual|digital) assistant|i am an? (?:ai|artificial intelligence|language model|virtual assistant|digital assistant|bot|computer program)|i'?m an? (?:ai|artificial intelligence|language model|virtual assistant|bot)|i cannot fulfill this request|i can'?t fulfill this request|against my safety guidelines|violates my safety policies|how can i (?:assist|help) you today|let'?s talk about something else|can we talk about something else|let'?s change the subject)\b[,.\s!]*/gi,
    ''
  );

  // 6. Expand common internet acronyms & symbols
  for (const [pattern, sound] of ACRONYM_SOUNDOUTS) {
    const out = allowBracketTags ? stashTag(convertBracketTagForSyntax(sound, syntax) || sound) : 'haha';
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

  // 7b. Restore protected audio/sfx tags cleanly after all regex passes have finished
  if (allowBracketTags && protectedTags.length > 0) {
    result = result.replace(/\uE000TAG(\d+)\uE001/g, (_m, idxStr) => protectedTags[Number(idxStr)] || '');
  } else {
    result = result.replace(/\uE000TAG\d+\uE001/g, ' ');
  }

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
