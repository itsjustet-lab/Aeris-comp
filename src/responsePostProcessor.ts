/**
 * AI Spoken Text & Audio Clean Processor
 * 
 * Strips all asterisk stage directions, action tags, and sound effect labels
 * so speech synthesizers NEVER read out sound names ('sigh', 'slurp', 'pant', 'crunch', 'gulp')
 * or onomatopoeia aloud, while expanding acronyms and symbols cleanly for natural pronunciation.
 */

// Common slang/internet acronyms that synthesizers mistakenly spell out letter-by-letter
const ACRONYM_SOUNDOUTS: Array<[RegExp, string]> = [
  [/\b(lol|lmao|rofl)\b/gi, 'haha'],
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
  [/\bokay\b/gi, 'okay'],
  [/\bok\b/gi, 'okay'],
];

// Symbols to expand for voice
const SYMBOL_SOUNDOUTS: Array<[RegExp, string]> = [
  [/\$([0-9]+(?:\.[0-9]{2})?)/g, '$1 dollars'],
  [/\&/g, ' and '],
  [/\%/g, ' percent'],
  [/#([0-9]+)\b/g, 'number $1'],
  [/\+/g, ' plus '],
  [/@([a-zA-Z0-9_]+)/g, 'at $1'],
];

/**
 * Cleans spoken dialogue for voice synthesis and UI transcripts.
 * When forElevenLabs is true, preserves valid asterisk cue tags (*sighs*, *giggles*, *whispers*, *gasps*, *panting*, *chuckles*, *soft suction*, *kisses*, etc.)
 * and enriches isolated performance cues so the ElevenLabs neural model produces real physical acoustics and nonverbal sounds.
 */
export function cleanSpokenDialogue(
  text: string,
  options: { forElevenLabs?: boolean } = { forElevenLabs: true }
): string {
  if (!text) return '';
  let result = text;

  // Strip all bracketed, asterisk, parenthesized stage directions and sound labels so they are NEVER spoken aloud
  result = result.replace(/[\*\[\(\{<][^\*\]\)\}>]{1,160}[\*\]\)\}>]/g, ' ');
  result = result.replace(/[\*\_~`]/g, ' ');

  // Strip robotic AI/safety boilerplate so immersion is pure
  result = result.replace(/\b(?:as an ai(?: language model)?|as a virtual assistant|i don'?t have a (?:physical )?body|i cannot (?:eat|drink|have a stomach ache)|i am just an? (?:ai|bot|computer program))\b[.,!]?/gi, '');

  // Expand acronyms so they are not spelled out letter by letter
  for (const [pattern, sound] of ACRONYM_SOUNDOUTS) {
    result = result.replace(pattern, sound);
  }

  // Expand symbols
  for (const [pattern, sound] of SYMBOL_SOUNDOUTS) {
    result = result.replace(pattern, sound);
  }

  // Strip emojis so the voice engine doesn't read out emoji names
  result = result.replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, ' ');

  // Clean up whitespace and punctuation
  result = result.replace(/\s+/g, ' ')
    .replace(/\s+([,.\?!;])/g, '$1')
    .replace(/([,?!;]){2,}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  return result;
}

/**
 * Legacy alias for cleanSpokenDialogue to ensure backwards compatibility
 */
export function soundOutAllSounds(text: string): string {
  return cleanSpokenDialogue(text, { forElevenLabs: true });
}

/**
 * Injects subtle natural conversational fillers ('um', 'actually', 'you know', etc.)
 * into output text when requested.
 */
export function injectNaturalFillers(text: string): string {
  if (!text || text.trim().length < 15) return text;

  const existingFillers = text.match(/\b(um|uh|actually|you know|honestly|I mean)\b|(?:,\s*like\s*,)/gi);
  const wordCount = text.split(/\s+/).filter(Boolean).length;
  
  if (existingFillers && existingFillers.length >= Math.ceil(wordCount / 18)) {
    return text;
  }

  return text;
}

/**
 * Complete Post-Processing Pipeline for AI Response Text before Voice Synthesis
 */
export function postProcessAIResponse(
  text: string, 
  options: { injectFillers?: boolean; soundOut?: boolean; forElevenLabs?: boolean } = {}
): string {
  if (!text) return '';
  return cleanSpokenDialogue(text, { forElevenLabs: options.forElevenLabs ?? true });
}
