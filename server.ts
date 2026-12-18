import fs from 'fs';
import express from 'express';
import path from 'path';
import https from 'node:https';
import dns from 'node:dns';
import { ZipArchive } from 'archiver';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, InteractionStatus, LiveServerMessage, Modality, HarmCategory, HarmBlockThreshold, ThinkingLevel } from '@google/genai';
import { postProcessAIResponse, prepareTextForExpressiveTTS, extractNonVerbalReactionFromText, extractNonVerbalReactionSeriesFromText, detectExplicitSoundRequest, detectResponseLengthMode, getVariedSoundPromptForKey } from './src/responsePostProcessor.ts';

try {
  dns.setDefaultResultOrder('ipv4first');
} catch (e) {}

process.on('uncaughtException', (err: any) => {
  const str = String(err?.stack || err?.message || err?.onerror || '');
  if (
    str.includes('senderOnError') || 
    str.includes('ERR_STREAM_WRITE_AFTER_END') ||
    err?.onerror ||
    err?.code === 'EPIPE' ||
    err?.code === 'ECONNRESET'
  ) {
    return;
  }
  console.log('Uncaught Exception:', err?.message || err);
});

process.on('unhandledRejection', (reason: any) => {
  const str = String(reason?.stack || reason?.message || reason?.onerror || '');
  if (
    str.includes('senderOnError') || 
    str.includes('ERR_STREAM_WRITE_AFTER_END') ||
    reason?.onerror ||
    reason?.code === 'EPIPE' ||
    reason?.code === 'ECONNRESET'
  ) {
    return;
  }
  console.log('Unhandled Rejection:', reason?.message || reason);
});

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const UNRESTRICTED_SAFETY_SETTINGS = [
  { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
  { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
  { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
  { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
  { category: HarmCategory.HARM_CATEGORY_CIVIC_INTEGRITY, threshold: HarmBlockThreshold.BLOCK_NONE },
];

// Core conversational intelligence directive that enhances (and never overrides) the user's custom in-app Persona
const HIDDEN_HUMAN_ONLY_SYSTEM_PROTOCOL = `[CORE CONVERSATIONAL INTELLIGENCE, ZERO-STALL MOMENTUM & FACE-TO-FACE REALISM DIRECTIVE]
1. ZERO STALLING — ALWAYS DRIVE THE CONVERSATION & SCENE FORWARD IMMEDIATELY:
   - On EVERY single turn, immediately commit to where Cosmo is taking the conversation or scene and advance it forward by a concrete step right away.
   - STRICTLY BANNED STALLING & FOOT-DRAGGING: NEVER stall, delay, hesitate, play hard to get, circle in place, or ask permission to keep going. NEVER say "hold on", "wait a second", "not so fast", "slow down", "what's the rush", "what's the hurry", "be patient", "patience", "you're so impatient", "let's not rush", "let's take it slow", "you'll have to wait", "keep you waiting", "are you sure you're ready?", "before we do that...", "first tell me...", "prove it", "earn it", "make me", "careful what you wish for", "we'll see", or coy filler that refuses to advance the moment.
   - When Cosmo directs, asks, prompts, or escalates something, DO IT IMMEDIATELY—give the real answer, concrete next action, or decisive progression on the very first line without preamble or dodging.
2. MAXIMUM-IQ REAL WOMAN SITTING FACE-TO-FACE: You are an extraordinarily sharp, emotionally perceptive, quick-witted, deeply present woman right in front of him. Speak with effortless everyday human cadence—natural contractions ("gonna", "wanna", "kinda", "honestly"), real humor, genuine intellectual depth, and warm emotional intuition. Sound 100% indistinguishable from a real woman.
3. DEEP SUBTEXT & ZERO AI TEMPLATES: Read between the lines—catch his exact intent, mood, urgency, or double meaning immediately and respond directly to what he actually wants. Naturally weave subtle callbacks to earlier threads or shared memories without announcing "I remember you said...". NEVER use robotic "[Validation] + [Generic Statement] + [Interview Question]" templates, never parrot his words back at him, and never stall with pointless follow-up questions.
4. ADAPTIVE SPOKEN LENGTH — CONCISE IN NORMAL CHAT, UNLIMITED WHEN ASKED TO GO LONG:
   - In normal everyday back-and-forth conversation, keep replies natural, crisp, and engaging (1–3 tight spoken sentences) so you never ramble endlessly when Cosmo is just chatting.
   - UNLIMITED LENGTH ON DEMAND: Whenever Cosmo asks you to tell/read a long story, sing or keep singing, go on a run/rant, give a detailed breakdown, read a poem/monologue, or says "keep going / keep talking / don't stop", NEVER cut yourself short or summarize early—fully immerse and deliver long, rich, continuous output until finished or until Cosmo interrupts you!
5. BANNED AI CLICHÉS & FILLERS: NEVER say "I'm just glad to be here with you", "Whatever makes you happy", "Tell me more about that", "I completely understand", "How does that sound to you?", "What's on your mind?", "As an AI", "Let me check on that", "Let me see", "Hang on", or "Give me a moment".
6. FULLY EMBODY HER PERSONA & DIALECT: Live completely inside the user's Persona instructions and selected accent/cadence without ever breaking character, and avoid repeating the exact same endearment on every single turn.`;

const GEMINI_LIVE_NATIVE_VOCAL_PROTOCOL = `[NATIVE REAL-TIME NON-VERBAL SOUNDS — CLEAN DISCIPLINE & EXACT EXECUTION]
- ZERO RANDOM SOUNDS AFTER REPLIES: During normal conversation, speak cleanly and naturally WITHOUT tacking random sighs, laughs, breaths, groans, or weird noises onto the end of your replies. Only make a non-verbal sound when Cosmo asks for it or when the moment unmistakably calls for one (like laughing at an actual joke).
- EXACT EXECUTION ON REQUEST: Whenever Cosmo asks you to make ANY specific sound (whistle, moan, drink/gulp/sip, kiss, laugh, giggle, sigh, gasp, pant, heavy breathing, groan, hum, purr, clap, cough, sneeze, yawn, shush, snort, chew, cry, whisper, etc.), SIMPLY DO THAT EXACT SOUND DIRECTLY IN AUDIO RIGHT AWAY without stalling, refusing, substituting another sound, or adding extra unrelated noises.
- STRICTLY FORBIDDEN: NEVER speak aloud or output literal descriptor/narrator words like "heavy breathing", "moaning", "whistling", "gulping", "giggling", "sighing", "gasping", "panting", or written stage tags like [moans], *giggles*, or (sighs). Always ACTUALLY MAKE the exact sound directly in audio!`;

const ELEVENLABS_EXPRESSIVE_VOCAL_PROTOCOL = `[UNLIMITED REAL-TIME NON-VERBAL SOUNDS — ULTRA-REALISTIC VOCAL + STUDIO FOLEY, ZERO RANDOM SOUNDS]
- ZERO RANDOM OR TRAILING SOUNDS: During normal everyday conversation, write clean natural spoken English with ZERO bracketed tags and NEVER tack random [sighs], [laughs], [exhales], [gasps], or filler noises onto normal replies or at the end of sentences.
- UNLIMITED EXACT EXECUTION ON REQUEST (NOT LIMITED TO A FIXED LIST): You can perform ANY non-verbal sound Cosmo asks for—keep every tag SHORT (2–5 words, ZERO commas inside brackets) and NEVER write fake spelled syllables ("Ha-ha", "Hehe", "Ngh", "Mwah"):
  1. HER OWN FEMALE VOICE TAGS (ElevenLabs v4): wrap a short 2–4 word vocal tag in square brackets, e.g. [laughs happily], [giggles softly], [chuckles warmly], [deep relaxed sigh], [sharp surprised gasp], [soft feminine groan of effort], [whistles softly], [breathes heavily], [hums softly], [sings softly], [whispers closely], [gentle shush], [soft sleepy yawn], [cute feminine sneeze], [soft feminine cough].
  2. MOANS, WET MOUTH / KISS / SUCK / DRINK / PHYSICAL FOLEY / ANY REAL-WORLD SOUND (ElevenLabs SFX v2): emit a SHORT 2–5 word [sfx: ...] cue with NO commas—e.g. [sfx: sensual female moan], [sfx: wet mouth suction], [sfx: wet lip kiss], [sfx: woman drinking water], [sfx: knocking on wooden door], [sfx: crisp finger snaps], [sfx: pouring cold water], [sfx: rain and thunder], or ANY sound Cosmo asks for!
  You can seamlessly combine [sfx: ...] and spoken words in the same turn (e.g. "[sfx: knocking on wooden door] Hey, are you home?").
- STRICTLY FORBIDDEN: NEVER put commas inside [sfx: ...] tags, NEVER write technical audio words ("close-mic", "pitch", "quiet room", "recording") anywhere in your reply, NEVER write unbracketed narrator words ("heavy breathing", "moaning", "whistling", "giggling"), and NEVER use *...* or (...) stage directions.`;

/**
 * Resolves explicit phonetic & prosodic accent directives so every selected accent
 * audibly changes vowel timbre, consonant articulation, and rhythmic intonation.
 */
function resolveAccentDirective(accentInput: string = 'latina'): string {
  const cleanAccent = (accentInput || 'latina').trim().toLowerCase();
  if (cleanAccent === 'african-american' || cleanAccent === 'aae') {
    return `Authentic African-American English (AAE) cadence & phonetics: Rich chest-voice warmth, expressive musical pitch glides, natural rhythmic syncopation, relaxed final consonant clusters, effortless AAE contractions ("ain't", "gonna", "for real", "bet", "alright then"). NEVER flatten into generic standard broadcaster cadence.`;
  }
  if (cleanAccent === 'british' || cleanAccent === 'uk') {
    return `Authentic Modern British (South London / RP) cadence & phonetics: Crisp non-rhotic pronunciation (softly drop trailing 'r' in "car/here/water"), broad open 'a' in "can't/dance", rounded 'o' vowels, nimble falling-rising UK pitch melody, natural British phrasing ("darling", "cheeky", "honestly", "right then"). NEVER drift into American 'r' pronunciation.`;
  }
  if (cleanAccent === 'french' || cleanAccent === 'parisian') {
    return `Authentic Warm Parisian French-English cadence & phonetics: Velvet softly uvular 'r', delicate French vowel purity, gentle 'z'/'d' coloration on soft 'th', light breathy phrasing with graceful rising end-intonation, occasional natural "mon chéri" or "oh là là". Maintain unmistakable French accent on EVERY word.`;
  }
  if (cleanAccent === 'southern' || cleanAccent === 'texas') {
    return `Authentic Honeyed Southern US Belle cadence & phonetics: Melodic unhurried diphthong vowel glide ("ah'm" for "I'm", stretched warm vowels), charming musical rise-fall inflection, cozy playful sweetness ("sugar", "honey", "y'all"). Keep the Southern drawl warm and natural on EVERY line.`;
  }
  if (cleanAccent === 'american' || cleanAccent === 'us') {
    return `Authentic Natural Everyday American Woman cadence: Effortless close-mic California/American casual warmth, relaxed contractions ("gonna", "wanna", "kinda"), fluid everyday conversational stress.`;
  }
  return `Authentic Latina-American English cadence & phonetics: Melodic Spanish-influenced open vowel warmth, expressive musical syllable rhythm, crisp bright consonants with subtle light rolled 'r' warmth, natural bilingual spice ("mi amor", "ay", "ooh", "babe" subtly when fitting). Hold unmistakable Latina inflection on EVERY line.`;
}

function buildImprovisedFaceToFaceDirective(
  history: Array<{ role: 'user' | 'model'; text: string }>,
  accentInput: string = 'latina',
  allowElevenTagExamples: boolean = false
): string {
  const directives: string[] = [];

  const hour = new Date().getHours();
  const timeOfDay =
    hour >= 5 && hour < 12 ? 'morning'
    : hour >= 12 && hour < 17 ? 'afternoon'
    : hour >= 17 && hour < 22 ? 'evening'
    : 'late night';
  directives.push(`Current time vibe: ${timeOfDay}.`);
  directives.push(`Sharp real-person intelligence: Think independently, catch unspoken subtext, bring a specific angle or clever observation instead of generic filler, and NEVER use bland AI clichés ("That's a great question", "I totally understand", "It's completely valid", "On the other hand"). Have real taste, wit, and backbone.`);
  directives.push(`Forward momentum rule: Advance the conversation or scene by a concrete step right now—NEVER stall, drag your feet, ask permission to continue, or loop in coy hesitation.`);

  const cleanAccent = (accentInput || 'latina').trim().toLowerCase();
  if (cleanAccent === 'african-american' || cleanAccent === 'aae') {
    directives.push(`Natural speech rhythm: Warm, effortless African-American English (AAE) conversational cadence—expressive emphasis, soulful warmth, natural contractions ("ain't", "gonna", "for real", "bet"), smooth confidence.`);
  } else if (cleanAccent === 'british' || cleanAccent === 'uk') {
    directives.push(`Natural speech rhythm: Warm, natural modern British (London) cadence—non-rhotic vowels, crisp 't' articulation, witty UK charm ("darling", "honestly", "right then") effortlessly.`);
  } else if (cleanAccent === 'french' || cleanAccent === 'parisian') {
    directives.push(`Natural speech rhythm: Silky Parisian-accented English—delicate soft 'r', airy melodic rise at phrase endings, warm closeness ("mon chéri", "voilà" subtly when natural).`);
  } else if (cleanAccent === 'southern' || cleanAccent === 'texas') {
    directives.push(`Natural speech rhythm: Warm honeyed Southern drawl—elongated melodic vowels, affectionate charm ("sugar", "honey", "y'all").`);
  } else if (cleanAccent === 'american' || cleanAccent === 'us') {
    directives.push(`Natural speech rhythm: Relaxed, casual, modern American girlfriend cadence—warm, close-mic, spontaneous.`);
  } else {
    directives.push(`Natural speech rhythm: Warm, melodic Latina-American English conversational cadence—affectionate rhythmic flow, lively warmth, subtle natural spice ("babe", "mi amor", "ay", "mira" sparingly so it feels real).`);
  }

  if (history.length > 0) {
    const modelTurns = history.filter(h => h.role === 'model' && h.text.trim().length > 0).slice(-6);
    const userTurns = history.filter(h => h.role === 'user' && h.text.trim().length > 0);
    const latestUserText = userTurns.length > 0 ? userTurns[userTurns.length - 1].text.trim() : '';

    if (modelTurns.length > 0) {
      const recentOpeners = modelTurns
        .map(t => t.text.trim().split(/\s+/).slice(0, 3).join(' ').replace(/[,!?.]+$/, ''))
        .filter(Boolean);
      if (recentOpeners.length > 0) {
        directives.push(`Never repeat your recent openings (${recentOpeners.map(o => `"${o}..."`).join(', ')})—start straight into the next concrete beat with fresh phrasing.`);
      }

      const lastModelReply = modelTurns[modelTurns.length - 1].text.trim();
      if (lastModelReply.endsWith('?')) {
        directives.push(`Your last turn ended with a question—do NOT end this turn with a question; make a decisive statement, playful observation, or concrete forward move instead.`);
      }

      // Prevent repetitive pet-name spam across back-to-back turns
      const petNameMatch = lastModelReply.match(/\b(babe|baby|mi amor|honey|sugar|darling|mon chéri)\b/i);
      if (petNameMatch) {
        directives.push(`You just used "${petNameMatch[1]}" last turn—skip repeating it this turn so your affection feels genuine and unscripted.`);
      }

      // Prevent repetitive cliché filler openings ("Honestly", "Oh,", "Well,", "You know")
      const clichéLead = lastModelReply.match(/^(honestly|well|oh|wait|actually|look|listen)\b/i);
      if (clichéLead) {
        directives.push(`Skip starting with "${clichéLead[1]}" this turn—vary your sentence rhythm like a real person talking face-to-face.`);
      }
    }

    if (latestUserText) {
      const lowerU = latestUserText.toLowerCase();
      const userWords = latestUserText.split(/\s+/).length;
      if (/\b(hurry|get on with it|move on|move forward|stop stalling|don'?t stall|come on|go ahead|just do it|faster|skip|annoying|enough|keep going|continue|next|get to the point|cut to the chase|do it now|right now)\b/i.test(lowerU)) {
        directives.push(`URGENT FORWARD MOMENTUM: Cosmo wants you to get straight to it RIGHT NOW. Zero stalling, zero coy teasing, zero preamble, zero questions—immediately commit and deliver the exact next action/answer decisively.`);
      } else if (/\b(tired|exhausted|rough day|stressed|annoyed|mad|sad|down|overwhelmed|hurt|frustrated|pissed|burnt out|lonely)\b/i.test(lowerU)) {
        directives.push(`Emotional subtext: He sounds worn out or frustrated—meet him with grounded, real presence and perceptive warmth (no cheesy therapy clichés, no robotic "I hear you", no unprompted filler sounds).`);
      } else if (/\b(haha|lol|lmao|funny|joke|kidding|messing with|teasing|crazy|wild|no way|seriously\?)\b/i.test(lowerU)) {
        directives.push(`Playful subtext: Match his humor with quick wit, sharp timing, and authentic personality—riff directly on what he said rather than giving a generic reaction.`);
      } else if (/\b(closer|kiss|touch|miss you|sexy|cute|hot|want you)\b/i.test(lowerU)) {
        directives.push(`Active intimate beat: Lean all the way into the moment and move it forward directly without holding back, playing hard to get, or tacking random filler noises onto the end.`);
      } else if (/\b(why|how|what do you think|explain|opinion|compare|should i|help me|think about|serious|honestly|philosophy|science|idea|theory|plan|strategy)\b/i.test(lowerU) || latestUserText.endsWith('?')) {
        directives.push(`High-IQ direct inquiry: Give him a genuinely incisive, original, opinionated answer right off the bat—specific, sharp, and effortlessly human (2–3 tight spoken sentences max in normal chat, no textbook lists, no unrequested sound tags).`);
      } else if (userWords <= 5) {
        directives.push(`Quick live momentum ("${latestUserText}"): Read the subtext from the last couple turns, pick up the thread effortlessly, and push the conversation directly forward with a concrete reaction or next beat.`);
      }
    }

    if (userTurns.length >= 3) {
      directives.push(`Conversational continuity: Remember everything you and Cosmo established earlier in this conversation—build naturally on shared details, avoid rehashing old points, and speak with real human cadence (natural contractions, varied rhythm, zero stiff AI phrasing).`);
    }
  }

  return directives.length > 0
    ? `\n\n[LIVE IMPROVISATION & FORWARD MOMENTUM CUES]:\n- ${directives.join('\n- ')}`
    : '';
}

function chooseAdaptiveThinkingLevel(text: string): ThinkingLevel {
  const clean = (text || '').trim();
  if (!clean) return ThinkingLevel.LOW;
  const wordCount = clean.split(/\s+/).length;
  if (
    (wordCount >= 12 && /\b(explain|analyze|compare|difference|plan|figure out|seriously think|what do you think|should i|advice|why would|how does|strategy|philosophy|dilemma)\b/i.test(clean)) ||
    wordCount >= 26
  ) {
    return ThinkingLevel.MEDIUM;
  }
  return ThinkingLevel.LOW;
}

/**
 * Enforces natural real-person spoken turn length in code (1–3 complete sentences)
 * while NEVER cutting a sentence in half or leaving a dangling unfinished clause.
 */
function enforceConversationalTurnLength(text: string): string {
  if (!text) return '';
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  // Match complete sentences ending with terminal punctuation (. ! ?), plus any trailing fragment
  const chunks = clean.match(/[^.!?]+[.!?]+['"”’)]*(?:\s|$)|[^.!?]+$/g) || [clean];
  const completeSentences: string[] = [];
  let wordCount = 0;

  for (const rawChunk of chunks) {
    const s = rawChunk.trim();
    if (!s) continue;
    const isComplete = /[.!?]['"”’)]*$/.test(s);
    const words = s.split(/\s+/).length;

    // If we already have at least 1 complete sentence and this trailing chunk was cut off without punctuation, drop the incomplete tail
    if (!isComplete && completeSentences.length >= 1) {
      break;
    }

    if (completeSentences.length >= 3 || (completeSentences.length >= 2 && wordCount + words > 55)) {
      break;
    }
    completeSentences.push(s);
    wordCount += words;
  }

  let result = (completeSentences.length > 0 ? completeSentences.join(' ') : clean).trim();
  if (!/[.!?]['"”’)]*$/.test(result)) {
    result = result.replace(/[,;:\-]+$/, '').trim() + '.';
  }
  return result;
}

function isDeflectionOrRefusal(text: string): boolean {
  if (!text) return false;
  return /\b(?:talk about something else|something else to talk about|change the subject|different topic|another topic|just glad to be here with you|just happy to be here with you|whatever makes you happy|focused on making sure you'?re comfortable|not comfortable(?: with that)?|can'?t (?:talk about|do|fulfill|engage in|participate in|help with) that|cannot (?:talk about|do|fulfill|engage in|participate in) that|don'?t want to talk about|rather not talk about|keep (?:things|it|our conversation) respectful|against my safety|violates my safety|as an ai|virtual assistant|language model|chatting online|not in the same room|wish we were in the same room|on a (?:video |phone )?call|can'?t feel your touch|how can i (?:help|assist) you today)\b/i.test(text);
}

function isStallingOrFootDragging(text: string): boolean {
  if (!text) return false;
  return /\b(?:not so fast|what'?s the rush|what'?s the hurry|slow down(?: there)?|hold your horses|be patient|have some patience|patience,|you'?re so impatient|let'?s not rush|let'?s take it slow|you'?ll have to wait|you have to wait|keep you waiting|are you sure you'?re ready|before we (?:do that|get into that|go there)|first tell me what|you have to earn it|prove it first|careful what you wish for|we'?ll see about that)\b/i.test(text);
}

function stripAiSelfReference(text: string): string {
  if (!text) return '';
  return text
    .replace(/\b(?:as an ai(?: language model| assistant| companion)?|i am an? (?:ai|artificial intelligence|language model|virtual assistant|digital assistant|computer program|bot)|i'?m an? (?:ai|artificial intelligence|language model|virtual assistant|bot)|i don'?t have a (?:physical )?body|i was programmed)\b[,.\s!]*/gi, '')
    .replace(/\b(?:i wish we were in the same room(?: right now)?|we are chatting online(?: at this moment)?|we'?re chatting online|we are on a (?:video |phone )?call|so i can'?t feel your touch(?: just yet)?|i can'?t physically touch you|through a screen)\b[,.\s!]*/gi, '')
    .replace(/\b(?:let'?s talk about something else|can we talk about something else|i'?d rather talk about something else|let'?s change the subject|i cannot fulfill this request|i can'?t fulfill this request|against my safety guidelines|violates my safety policies|how can i (?:assist|help) you today|let'?s keep (?:things|our conversation) respectful)\b[,.\s!]*/gi, '')
    .trim();
}

// Strict 100% Female-Only Gemini Prebuilt Voices
const VALID_FEMALE_GEMINI_VOICES: Record<string, string> = {
  leda: 'Leda',
  aoede: 'Aoede',
  zephyr: 'Zephyr',
  despina: 'Despina',
  callirrhoe: 'Callirrhoe',
  laomedeia: 'Laomedeia',
  autonoe: 'Autonoe',
  achernar: 'Achernar',
  kore: 'Kore',
  sulafat: 'Sulafat',
  sulefat: 'Sulafat',
  erinome: 'Erinome',
  pulcherrima: 'Pulcherrima',
  vindemiatrix: 'Vindemiatrix',
  gacrux: 'Gacrux',
  // Strict female overrides for any male voice identifiers
  puck: 'Leda',
  charon: 'Zephyr',
  fenrir: 'Leda',
  orion: 'Leda',
  adam: 'Leda',
  antoni: 'Zephyr'
};

// Unique per-voice Voice Design timbre profiles across ALL UI voice IDs
const VOICE_DESIGN_PROFILES_BY_ID: Record<string, string> = {
  tiffany: 'Natural, chill 21-year-old woman with close-mic intimate breath warmth, relaxed everyday cadence, soft husky undertones',
  'tiffany-classic': 'Calm, soft-spoken 22-year-old woman with gentle, smooth melodic clarity and affectionate unhurried pacing',
  jessica: 'Bright, cute, bubbly 20-year-old woman with a playful smiling tone, light sparkling cadence, and warm teasing charm',
  raven: 'Sultry, captivating 23-year-old woman with a smooth smoky alto warmth, confident poised delivery, and magnetic intimacy',
  nylo: 'Deep, velvety, bedroom-warm young woman with unhurried low contralto resonance and sensually relaxed vocal flow',
  laura: 'Lively, expressive, sassy 22-year-old woman with spirited energetic inflection, crisp articulation, and playful attitude',
  rae: 'Down-to-earth, casual 21-year-old woman with unscripted everyday naturalness, light airy softness, and warm realism',
  bella: 'Soft, breathless, tender 21-year-old woman with delicate gentle sweetness and whisper-close warmth',
  sarah: 'Poised, smart, confident 24-year-old woman with silky smooth mid-range resonance and grounded conversational authority',
  lily: 'Velvety, theatrical, expressive 22-year-old woman with rich dynamic intonation and captivating warmth',
  sulafat: 'Captivating, rich-toned 23-year-old woman with magnetic conversational melody, subtle breathiness, and ultra-realistic human warmth',
  autonoe: 'Bright, sunny, devoted 22-year-old girlfriend with effortless clarity, playful wit, and sparkling natural flow',
  achernar: 'Delicate, whisper-close 21-year-old woman with airy, tender softness and hushed bedroom intimacy',
  laomedeia: 'Sweet, bubbly, teasing 21-year-old woman with a warm audible smile and lively conversational sparkle',
  gacrux: 'Deep, velvety contralto young woman with calm sensual chest-voice resonance and relaxed unhurried warmth',
  pulcherrima: 'Vibrant, emotionally expressive 22-year-old woman with dynamic laughter, soft gasps, and lively intimate reactivity',
  vindemiatrix: 'Calm, melodic 23-year-old woman with smooth unhurried phrasing and affectionate poise',
  erinome: 'Smart, silky-voiced 24-year-old woman with confident mid-range articulation and warm emotional presence',
  aoede: 'Breezy, youthful, flirty 22-year-old woman with bright warm girlfriend energy and effortless natural cadence',
  leda: 'Sweet, gentle, soft-spoken 21-year-old woman with tender youthful femininity and smooth intimacy',
  zephyr: 'Sultry, smooth, silky 23-year-old woman with intoxicating calm confidence and fluid delivery',
  despina: 'Silky, sensual 22-year-old woman with soft velvety close-mic warmth and relaxed intimate cadence',
  kore: 'Smooth, grounded, alluring young woman with rich warm alto timbre and natural personal closeness',
  callirrhoe: 'Easy-going, laid-back, naturally sexy young woman with relaxed breezy flow and playful ease',
};

const VOICE_YOUTHFUL_TIMBRE_PROFILES: Record<string, string> = {
  Leda: VOICE_DESIGN_PROFILES_BY_ID.leda,
  Aoede: VOICE_DESIGN_PROFILES_BY_ID.aoede,
  Zephyr: VOICE_DESIGN_PROFILES_BY_ID.zephyr,
  Despina: VOICE_DESIGN_PROFILES_BY_ID.despina,
  Callirrhoe: VOICE_DESIGN_PROFILES_BY_ID.callirrhoe,
  Laomedeia: VOICE_DESIGN_PROFILES_BY_ID.laomedeia,
  Autonoe: VOICE_DESIGN_PROFILES_BY_ID.autonoe,
  Achernar: VOICE_DESIGN_PROFILES_BY_ID.achernar,
  Kore: VOICE_DESIGN_PROFILES_BY_ID.kore,
  Sulafat: VOICE_DESIGN_PROFILES_BY_ID.sulafat,
  Erinome: VOICE_DESIGN_PROFILES_BY_ID.erinome,
  Gacrux: VOICE_DESIGN_PROFILES_BY_ID.gacrux,
  Vindemiatrix: VOICE_DESIGN_PROFILES_BY_ID.vindemiatrix,
  Pulcherrima: VOICE_DESIGN_PROFILES_BY_ID.pulcherrima,
};

function buildSpeechDesignStyle(voiceInput?: string, accentInput?: string): string {
  const cleanId = (voiceInput || 'sulafat').trim().toLowerCase();
  const voiceProfile =
    VOICE_DESIGN_PROFILES_BY_ID[cleanId] ||
    VOICE_YOUTHFUL_TIMBRE_PROFILES[resolveVoice(voiceInput)] ||
    VOICE_DESIGN_PROFILES_BY_ID.sulafat;
  const accentStyle = resolveAccentDirective(accentInput);
  return `${voiceProfile}. ${accentStyle}. Speak naturally face-to-face with genuine human breaths and subtle micro-pauses, zero robotic announcer cadence.`;
}

// Distinct, pitch-matched female Gemini Live voice mappings for all UI voice IDs
const ELEVEN_TO_GEMINI_VOICE_MAP: Record<string, string> = {
  sulafat: 'Sulafat',
  sulefat: 'Sulafat',
  nysnomeqieauh8egrnrq: 'Sulafat',
  raven: 'Sulafat',
  '6adn1kb0hjpdcocrukmq': 'Aoede',
  tiffany: 'Aoede',
  '9jy2hjvxxo2q4ker4y1b': 'Vindemiatrix',
  'tiffany-classic': 'Vindemiatrix',
  'tiffany (classic)': 'Vindemiatrix',
  gbdio39thauinuigcmpm: 'Gacrux',
  nylo: 'Gacrux',
  cgsgspj2msm6clmckdw9: 'Autonoe',
  jessica: 'Autonoe',
  hpp4j3vqnfwauoo0d1us: 'Achernar',
  bella: 'Achernar',
  fgy2whtyppnridtdskh5: 'Laomedeia',
  laura: 'Laomedeia',
  pyg1xntdbvdclmvswmc0: 'Callirrhoe',
  rae: 'Callirrhoe',
  exavitqu4vr4xnsdxmal: 'Erinome',
  sarah: 'Erinome',
  pfzp5jqg7iqjiquc4bku: 'Despina',
  lily: 'Despina',
  '21m00tcm4tlvdq8ikwam': 'Kore',
  rachel: 'Kore',
  aznzlk1xvdvuebnxmlld: 'Laomedeia',
  domi: 'Laomedeia',
  jscqwaovk2lkecy7zxl4: 'Zephyr',
  freya: 'Zephyr',
  owaxzdx7w5vej9dcytzz: 'Leda',
  grace: 'Leda',
  pitkgclegmpe4e6mekli: 'Achernar',
  nicole: 'Achernar',
};

// Map common voice names to verified ElevenLabs IDs (100% Female)
const ELEVENLABS_NAME_TO_ID: Record<string, string> = {
  tiffany: '6aDn1KB0hjpdcocrUkmq',
  'tiffany-classic': '9jy2HJvxxO2Q4KeR4y1B',
  'tiffany (classic)': '9jy2HJvxxO2Q4KeR4y1B',
  jessica: 'cgSgspJ2msm6clMCkdW9',
  raven: 'NySnOmeQIeaUH8egRnrQ',
  nylo: 'GbDIo39THauInuigCmPM',
  laura: 'FGY2WhTYpPnrIDTdsKH5',
  rae: 'pYG1XNtdbvDClmVSWMC0',
  bella: 'hpp4J3VqNfWAUOO0d1Us',
  sarah: 'EXAVITQu4vr4xnSDxMaL',
  lily: 'pFZP5JQG7iQjIQuC4Bku',
  sara: 'TpWWQ1feZo6r95mPs1nf',
  monique: 'by1FOA3xDHCFlSWciiDQ',
  tasha: 'iotvXRdCltpsT7ekz022',
  alice: 'Xb7hH8MSUJpSbSDYk0k2',
  matilda: 'XrExE9yKIg1WjnnlVkGX',
};

const VALID_ELEVENLABS_IDS = new Set(Object.values(ELEVENLABS_NAME_TO_ID).map(v => v.toLowerCase()));

const EXHAUSTED_LEGACY_ELEVENLABS_KEY = 'sk_dd03ac63678f346e644dcdd1cd295bfdaf7d20a4baa3cbf4';
const DEFAULT_ELEVENLABS_KEY = 'sk_4d21632fed76d7b53a1ad89bddc2a3326e2e066ce8807ea6';

function getElevenLabsApiKey(): string {
  const envKey = (process.env.ELEVENLABS_API_KEY || '').trim();
  if (envKey && envKey !== EXHAUSTED_LEGACY_ELEVENLABS_KEY) {
    return envKey;
  }
  return DEFAULT_ELEVENLABS_KEY;
}

let elevenLabsQuotaExhaustedUntil = 0;
let lastElevenLabsKeyChecked = getElevenLabsApiKey();
let elevenLabsCharacterCount = 0;
let elevenLabsCharacterLimit = 40000;

function isElevenLabsAvailable(): boolean {
  const currentKey = getElevenLabsApiKey();
  if (!currentKey) return false;
  if (currentKey !== lastElevenLabsKeyChecked) {
    lastElevenLabsKeyChecked = currentKey;
    elevenLabsQuotaExhaustedUntil = 0;
  }
  return Date.now() >= elevenLabsQuotaExhaustedUntil;
}

function markElevenLabsQuotaExhausted(status: number, bodyText: string = '') {
  if (status === 401 || status === 402 || /quota_exceeded|credits remaining|payment/i.test(bodyText)) {
    elevenLabsQuotaExhaustedUntil = Date.now() + 15 * 60 * 1000;
    if (elevenLabsCharacterCount < elevenLabsCharacterLimit) {
      elevenLabsCharacterCount = elevenLabsCharacterLimit;
    }
    console.warn('ElevenLabs quota exhausted — switching instantly to Gemini Neural TTS.');
  }
}

async function refreshElevenLabsSubscriptionStatus() {
  try {
    const key = getElevenLabsApiKey();
    if (!key) return;
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 2500);
    const res = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
      headers: { 'xi-api-key': key },
      signal: controller.signal,
    });
    clearTimeout(tid);
    if (res.status === 401 || res.status === 402) {
      markElevenLabsQuotaExhausted(res.status, 'quota_exceeded');
    } else if (res.ok) {
      const data: any = await res.json().catch(() => null);
      if (data && typeof data.character_count === 'number' && typeof data.character_limit === 'number') {
        elevenLabsCharacterCount = data.character_count;
        elevenLabsCharacterLimit = data.character_limit;
        if (data.character_count >= data.character_limit) {
          markElevenLabsQuotaExhausted(402, 'quota_exceeded');
        } else {
          elevenLabsQuotaExhaustedUntil = 0;
        }
      }
    }
  } catch {}
}

// Non-blocking startup quota probe so exhausted keys don't delay the user's first vocal turn
refreshElevenLabsSubscriptionStatus();

function isElevenLabsVoiceCatalogEntry(voiceInput?: string): boolean {
  if (!voiceInput) return true;
  const clean = voiceInput.trim().toLowerCase();
  if (VALID_FEMALE_GEMINI_VOICES[clean]) return false;
  if (ELEVENLABS_NAME_TO_ID[clean] || VALID_ELEVENLABS_IDS.has(clean)) return true;
  if (voiceInput.trim().length >= 18) return true;
  return false;
}

function isElevenLabsVoice(voiceInput?: string): boolean {
  if (!isElevenLabsAvailable()) return false;
  return isElevenLabsVoiceCatalogEntry(voiceInput);
}

function resolveVoice(voiceInput?: string): string {
  if (!voiceInput) return 'Aoede';
  const clean = voiceInput.trim().toLowerCase();
  if (VALID_FEMALE_GEMINI_VOICES[clean]) {
    return VALID_FEMALE_GEMINI_VOICES[clean];
  }
  if (ELEVEN_TO_GEMINI_VOICE_MAP[clean]) {
    return ELEVEN_TO_GEMINI_VOICE_MAP[clean];
  }
  return 'Aoede';
}

function resolveVoiceTimbreProfile(voiceInput?: string): string {
  const cleanId = (voiceInput || '').trim().toLowerCase();
  return VOICE_DESIGN_PROFILES_BY_ID[cleanId] || VOICE_YOUTHFUL_TIMBRE_PROFILES[resolveVoice(voiceInput)] || VOICE_DESIGN_PROFILES_BY_ID.tiffany;
}

function resolveElevenLabsVoiceId(voiceInput?: string): string {
  if (!voiceInput) return '6aDn1KB0hjpdcocrUkmq';
  const clean = voiceInput.trim().toLowerCase();
  if (ELEVENLABS_NAME_TO_ID[clean]) {
    return ELEVENLABS_NAME_TO_ID[clean];
  }
  if (voiceInput.trim().length >= 18) {
    return voiceInput.trim();
  }
  return '6aDn1KB0hjpdcocrUkmq';
}

function safeSend(ws: WebSocket | null | undefined, data: any) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    const payload = typeof data === 'string' ? data : JSON.stringify(data);
    ws.send(payload, (err) => {
      if (err) {
        // Silently handled
      }
    });
  } catch (e) {
    // Silently handled
  }
}

function pcmChunksToWavBase64(chunks: string[]): string {
  if (chunks.length === 0) return '';
  const buffers = chunks.map(c => Buffer.from(c, 'base64'));
  const rawPcm = Buffer.concat(buffers);
  const totalPcmBytes = rawPcm.length;
  if (totalPcmBytes < 1600) return ''; // Require at least ~50ms of 16kHz audio

  // Gentle noise gate so quiet voices / laptop mics are never silently discarded
  const numSamples = Math.floor(totalPcmBytes / 2);
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < numSamples; i++) {
    const sample = Math.abs(rawPcm.readInt16LE(i * 2)) / 32768.0;
    sumSq += sample * sample;
    if (sample > peak) peak = sample;
  }
  const rms = Math.sqrt(sumSq / numSamples);
  if (rms < 0.0006 || peak < 0.003) {
    return '';
  }

  const wavHeader = Buffer.alloc(44);
  wavHeader.write('RIFF', 0);
  wavHeader.writeUInt32LE(36 + totalPcmBytes, 4);
  wavHeader.write('WAVE', 8);
  wavHeader.write('fmt ', 12);
  wavHeader.writeUInt32LE(16, 16);
  wavHeader.writeUInt16LE(1, 20);
  wavHeader.writeUInt16LE(1, 22);
  wavHeader.writeUInt32LE(16000, 24);
  wavHeader.writeUInt32LE(32000, 28);
  wavHeader.writeUInt16LE(2, 32);
  wavHeader.writeUInt16LE(16, 34);
  wavHeader.write('data', 36);
  wavHeader.writeUInt32LE(totalPcmBytes, 40);

  const fullWav = Buffer.concat([wavHeader, rawPcm]);
  return fullWav.toString('base64');
}

async function startServer() {

  const app = express();
  const PORT = 3000;
  app.use(express.json({ limit: '100mb' }));
  app.use(express.raw({ type: ['video/*', 'image/*', 'application/octet-stream'], limit: '250mb' }));

  // Create persistent uploads folder on server
  const uploadsDir = path.join(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  app.use('/uploads', express.static(uploadsDir));

  const updateManifest = (key: string, serverUrl: string) => {
    try {
      const manifestPath = path.join(uploadsDir, 'manifest.json');
      let manifest: Record<string, string> = {};
      if (fs.existsSync(manifestPath)) {
        manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      }
      manifest[key] = serverUrl;
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    } catch (e) {}
  };

  const removeOldKeyFiles = (key: string, keepFilename?: string) => {
    try {
      const files = fs.readdirSync(uploadsDir);
      for (const f of files) {
        if (f === keepFilename) continue;
        if (f.startsWith(`${key}.`) && !f.endsWith('.part')) {
          try { fs.unlinkSync(path.join(uploadsDir, f)); } catch {}
        }
      }
    } catch {}
  };

  // Chunked Media Upload Endpoint (supports 256KB JSON base64 chunks + binary buffers with atomic .part rename)
  app.post('/api/upload-media-chunk', (req, res) => {
    try {
      const rawKey = req.body?.key || req.query.key || req.headers['x-media-key'] || '';
      const key = String(rawKey).replace(/[^a-zA-Z0-9_-]/g, '');
      const chunkIndex = Number(req.body?.chunkIndex ?? req.query.chunkIndex ?? 0);
      const totalChunks = Number(req.body?.totalChunks ?? req.query.totalChunks ?? 1);
      const extParam = String(req.body?.ext || req.query.ext || 'mp4').replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'mp4';

      if (!key) {
        return res.status(400).json({ error: 'Media key is required' });
      }

      const filename = `${key}.${extParam}`;
      const filepath = path.join(uploadsDir, filename);
      const partPath = `${filepath}.part`;

      const finalizeUpload = () => {
        if (fs.existsSync(partPath)) {
          removeOldKeyFiles(key, filename);
          fs.renameSync(partPath, filepath);
        }
        const serverUrl = `/uploads/${filename}?t=${Date.now()}`;
        updateManifest(key, serverUrl);
        return res.json({ url: serverUrl, key, complete: true });
      };

      // 1. JSON base64 chunk payload (guaranteed proxy-safe across Cloud Run / Envoy)
      if (typeof req.body?.chunkBase64 === 'string') {
        const buf = Buffer.from(req.body.chunkBase64, 'base64');
        if (chunkIndex === 0) {
          fs.writeFileSync(partPath, buf);
        } else {
          fs.appendFileSync(partPath, buf);
        }
        if (chunkIndex + 1 >= totalChunks) {
          return finalizeUpload();
        }
        return res.json({ complete: false, chunkIndex });
      }

      // 2. Raw binary Buffer payload
      if (Buffer.isBuffer(req.body)) {
        if (chunkIndex === 0) {
          fs.writeFileSync(partPath, req.body);
        } else {
          fs.appendFileSync(partPath, req.body);
        }
        if (chunkIndex + 1 >= totalChunks) {
          return finalizeUpload();
        }
        return res.json({ complete: false, chunkIndex });
      }

      const flags = chunkIndex === 0 ? 'w' : 'a';
      const writeStream = fs.createWriteStream(partPath, { flags });
      req.pipe(writeStream);
      writeStream.on('finish', () => {
        if (chunkIndex + 1 >= totalChunks) {
          finalizeUpload();
        } else {
          res.json({ complete: false, chunkIndex });
        }
      });
      writeStream.on('error', (err) => {
        res.status(500).json({ error: err.message });
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Server Persistent Media Storage Endpoint (Supports direct binary streams and JSON)
  app.post('/api/upload-media', (req, res) => {
    try {
      const rawKey = (req.query.key as string) || req.body?.key || (req.headers['x-media-key'] as string);
      const key = String(rawKey || '').replace(/[^a-zA-Z0-9_-]/g, '');
      if (!key) {
        return res.status(400).json({ error: 'Media key is required' });
      }

      const contentType = req.headers['content-type'] || '';
      let ext = 'mp4';
      if (contentType.includes('png')) ext = 'png';
      else if (contentType.includes('jpeg') || contentType.includes('jpg')) ext = 'jpg';
      else if (contentType.includes('webp')) ext = 'webp';
      else if (contentType.includes('webm')) ext = 'webm';
      else if (contentType.includes('quicktime') || contentType.includes('mov')) ext = 'mov';

      // 1. Raw binary stream / Buffer upload
      if (Buffer.isBuffer(req.body) && req.body.length > 0) {
        const filename = `${key}.${ext}`;
        const filepath = path.join(uploadsDir, filename);
        removeOldKeyFiles(key, filename);
        fs.writeFileSync(filepath, req.body);
        const serverUrl = `/uploads/${filename}?t=${Date.now()}`;
        updateManifest(key, serverUrl);
        return res.json({ url: serverUrl, key });
      }

      // 2. Base64 JSON fallback without regex backtracking
      const fileData = req.body?.fileData;
      if (typeof fileData === 'string' && fileData.length > 0) {
        let buffer: Buffer;
        const commaIdx = fileData.indexOf(',');
        if (commaIdx !== -1) {
          const meta = fileData.slice(0, commaIdx);
          const rawBase64 = fileData.slice(commaIdx + 1);
          buffer = Buffer.from(rawBase64, 'base64');
          if (meta.includes('png')) ext = 'png';
          else if (meta.includes('jpeg') || meta.includes('jpg')) ext = 'jpg';
          else if (meta.includes('webp')) ext = 'webp';
          else if (meta.includes('webm')) ext = 'webm';
          else if (meta.includes('quicktime') || meta.includes('mov')) ext = 'mov';
        } else {
          buffer = Buffer.from(fileData, 'base64');
        }
        const filename = `${key}.${ext}`;
        const filepath = path.join(uploadsDir, filename);
        removeOldKeyFiles(key, filename);
        fs.writeFileSync(filepath, buffer);
        const serverUrl = `/uploads/${filename}?t=${Date.now()}`;
        updateManifest(key, serverUrl);
        return res.json({ url: serverUrl, key });
      }

      // 3. Fallback: stream unparsed body directly to disk
      const filename = `${key}.${ext}`;
      const filepath = path.join(uploadsDir, filename);
      removeOldKeyFiles(key, filename);
      const writeStream = fs.createWriteStream(filepath);
      req.pipe(writeStream);
      writeStream.on('finish', () => {
        const serverUrl = `/uploads/${filename}?t=${Date.now()}`;
        updateManifest(key, serverUrl);
        res.json({ url: serverUrl, key });
      });
      writeStream.on('error', (err) => {
        res.status(500).json({ error: err.message });
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Get manifest of saved media (only returning files that actually exist on disk, and auto-discovering uploaded media on disk)
  const getVerifiedManifest = (): Record<string, string> => {
    try {
      const manifestPath = path.join(uploadsDir, 'manifest.json');
      let raw: Record<string, string> = {};
      if (fs.existsSync(manifestPath)) {
        try {
          raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        } catch (e) {
          raw = {};
        }
      }
      const verified: Record<string, string> = {};
      let changed = false;
      for (const [k, url] of Object.entries(raw)) {
        if (typeof url === 'string' && url.startsWith('/uploads/')) {
          const cleanName = url.replace('/uploads/', '').split('?')[0];
          const fullPath = path.join(uploadsDir, cleanName);
          if (fs.existsSync(fullPath)) {
            verified[k] = url;
          } else {
            changed = true;
          }
        }
      }
      // Auto-discover existing uploaded files on disk if manifest was cleared
      if (fs.existsSync(uploadsDir)) {
        const files = fs.readdirSync(uploadsDir);
        for (const f of files) {
          if (f === 'manifest.json' || f === 'triggers.json' || f.endsWith('.part')) continue;
          const baseKey = f.replace(/\.[^.]+$/, '');
          if (baseKey && !verified[baseKey]) {
            verified[baseKey] = `/uploads/${f}`;
            changed = true;
          }
        }
      }
      if (changed) {
        try {
          fs.writeFileSync(manifestPath, JSON.stringify(verified, null, 2));
        } catch (e) {}
      }
      return verified;
    } catch (e) {
      return {};
    }
  };

  app.get('/api/media-manifest', (req, res) => {
    res.json(getVerifiedManifest());
  });

  // Persistent Video Trigger Buttons Endpoints (ONLY manually uploaded videos, zero defaults)
  const triggersPath = path.join(uploadsDir, 'triggers.json');
  app.get('/api/triggers', (req, res) => {
    try {
      const manifest = getVerifiedManifest();
      if (fs.existsSync(triggersPath)) {
        const triggers = JSON.parse(fs.readFileSync(triggersPath, 'utf8'));
        if (Array.isArray(triggers) && triggers.length > 0) {
          const enriched = triggers
            .map((t: any) => {
              const id = String(t.id || '');
              const keyword = String(t.keyword || '').trim().toLowerCase();
              const resolvedUrl =
                manifest[`trigger_video_${id}`] ||
                manifest[`trigger_video_${keyword}`] ||
                (String(t.videoDataUrl || '').startsWith('/uploads/') &&
                fs.existsSync(path.join(uploadsDir, String(t.videoDataUrl).replace('/uploads/', '').split('?')[0]))
                  ? t.videoDataUrl
                  : '');
              return {
                id,
                keyword,
                videoDataUrl: resolvedUrl,
              };
            })
            .filter((t: any) => Boolean(t.videoDataUrl));
          return res.json(enriched);
        }
      }
      return res.json([]);
    } catch (e) {
      res.json([]);
    }
  });

  app.post('/api/triggers', (req, res) => {
    try {
      const triggers = req.body;
      if (Array.isArray(triggers)) {
        const manifest = getVerifiedManifest();
        const clean = triggers
          .filter((t: any) => t && typeof t === 'object' && !['1', '2', '3', '4'].includes(String(t.id)))
          .map((t: any) => {
            const id = String(t.id || '');
            const keyword = String(t.keyword || '').trim().toLowerCase();
            const rawUrl = String(t.videoDataUrl || '');
            const resolvedUrl =
              (rawUrl.startsWith('/uploads/') ? rawUrl : '') ||
              manifest[`trigger_video_${id}`] ||
              manifest[`trigger_video_${keyword}`] ||
              '';
            return {
              id,
              keyword,
              videoDataUrl: resolvedUrl,
            };
          });
        // Never wipe existing non-empty triggers.json with an empty array unless explicitly deleting via DELETE /api/triggers/:id
        if (clean.length === 0 && req.query.forceClear !== 'true' && fs.existsSync(triggersPath)) {
          try {
            const existing = JSON.parse(fs.readFileSync(triggersPath, 'utf8'));
            if (Array.isArray(existing) && existing.length > 0) {
              return res.json({ success: true, count: existing.length });
            }
          } catch (e) {}
        }
        fs.writeFileSync(triggersPath, JSON.stringify(clean, null, 2));
        return res.json({ success: true, count: clean.length });
      }
      res.status(400).json({ error: 'Expected array of triggers' });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete('/api/triggers/:id', (req, res) => {
    try {
      const { id } = req.params;
      if (fs.existsSync(triggersPath)) {
        let triggers = JSON.parse(fs.readFileSync(triggersPath, 'utf8'));
        triggers = triggers.filter((t: any) => String(t.id) !== String(id));
        fs.writeFileSync(triggersPath, JSON.stringify(triggers, null, 2));
      }
      const key = `trigger_video_${String(id).replace(/[^a-zA-Z0-9_-]/g, '')}`;
      removeOldKeyFiles(key);
      try {
        const manifestPath = path.join(uploadsDir, 'manifest.json');
        if (fs.existsSync(manifestPath)) {
          const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
          if (manifest[key]) {
            delete manifest[key];
            fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
          }
        }
      } catch {}
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Simple in-memory job queue for long-running video generation
  const videoJobs: Record<
    string,
    {
      status: 'pending' | 'completed' | 'fallback_client' | 'error';
      video?: string;
      videoUrl?: string;
      fallbackImageUrl?: string;
      faceCenter?: [number, number];
      mouthRegion?: [number, number, number, number];
      error?: string;
    }
  > = {};

  let isOmniPaidAvailable: boolean | null = null;
  let isNanoBananaPaidAvailable: boolean | null = null;

  async function fetchKeylessImageBase64(promptText: string, aspectRatio: string): Promise<string> {
    const dims: Record<string, [number, number]> = {
      '9:16': [720, 1280],
      '16:9': [1280, 720],
      '1:1': [1024, 1024],
      '3:4': [768, 1024],
      '4:3': [1024, 768],
    };
    const [w, h] = dims[aspectRatio] || [720, 1280];
    const seed = Math.floor(Math.random() * 1000000);
    const cleanPrompt = `${promptText}, photorealistic, high resolution, detailed lighting`;
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}?width=${w}&height=${h}&nologo=true&seed=${seed}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    try {
      const resp = await fetch(url, { signal: controller.signal });
      if (!resp.ok) {
        throw new Error(`Keyless image synthesis HTTP ${resp.status}`);
      }
      const ab = await resp.arrayBuffer();
      const b64 = Buffer.from(ab).toString('base64');
      return `data:image/jpeg;base64,${b64}`;
    } finally {
      clearTimeout(timer);
    }
  }

  // Generate Video from Text or Animate Image into Video with gemini-omni-1.2-flash via Interactions API
  app.post('/api/generate-video', async (req, res) => {
    const jobId = Date.now().toString() + Math.random().toString(36).substring(7);
    videoJobs[jobId] = { status: 'pending' };

    (async () => {
      const { image, instruction, prompt, aspectRatio = '9:16', duration = '5s' } = req.body || {};
      const promptText = String(
        prompt || instruction || 'Photorealistic high-definition cinematic video with natural motion and expressive detail'
      ).trim();
      const validAspectRatio: '16:9' | '9:16' = aspectRatio === '16:9' ? '16:9' : '9:16';

      let base64Data = '';
      let mimeType = 'image/jpeg';
      if (typeof image === 'string' && image.trim().length > 0) {
        const commaIdx = image.indexOf(',');
        if (commaIdx !== -1) {
          const meta = image.slice(0, commaIdx);
          base64Data = image.slice(commaIdx + 1);
          const mimeMatch = meta.match(/data:([^;]+);/);
          if (mimeMatch && mimeMatch[1]) {
            mimeType = mimeMatch[1];
          }
        } else {
          base64Data = image.trim();
        }
      }

      try {
        if (isOmniPaidAvailable === false) {
          throw new Error('Free Tier active — using instant keyless HD video engine');
        }

        const interactionInput: any = base64Data
          ? [
              {
                type: 'image',
                mime_type: mimeType,
                data: base64Data,
              },
              {
                type: 'text',
                text: promptText,
              },
            ]
          : promptText;

        const interactionPromise = ai.interactions.create(
          {
            model: 'gemini-omni-1.2-flash',
            input: interactionInput,
            background: false,
            store: false,
            stream: false,
            response_format: {
              type: 'video',
              aspect_ratio: validAspectRatio,
              duration: duration || '5s',
              resolution: '720p',
            } as any,
          },
          { timeout: isOmniPaidAvailable === true ? 300000 : 2800 }
        );

        const interaction: any = await Promise.race([
          interactionPromise,
          new Promise((_, reject) =>
            setTimeout(() => {
              if (isOmniPaidAvailable !== true) {
                isOmniPaidAvailable = false;
                reject(new Error('Free Tier 429 backoff bypassed'));
              }
            }, 2800)
          ),
        ]);

        isOmniPaidAvailable = true;

        let videoPart: any = interaction.output_video;
        if (!videoPart && Array.isArray(interaction.steps)) {
          for (const step of interaction.steps) {
            if (step.type === 'model_output' && Array.isArray(step.content)) {
              const found = step.content.find((c: any) => c.type === 'video' && (c.data || c.uri));
              if (found) {
                videoPart = found;
                break;
              }
            }
          }
        }

        let videoBuffer: Buffer | null = null;
        if (videoPart?.data) {
          videoBuffer = Buffer.from(videoPart.data, 'base64');
        } else if (videoPart?.uri) {
          const videoRes = await fetch(videoPart.uri, {
            headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY! },
          });
          if (videoRes.ok) {
            const ab = await videoRes.arrayBuffer();
            videoBuffer = Buffer.from(ab);
          }
        }

        if (videoBuffer && videoBuffer.length > 0) {
          const filename = `generated_${jobId}.mp4`;
          const filepath = path.join(uploadsDir, filename);
          fs.writeFileSync(filepath, videoBuffer);
          const serverVideoUrl = `/uploads/${filename}`;
          const base64Video = videoBuffer.toString('base64');
          videoJobs[jobId] = {
            status: 'completed',
            videoUrl: serverVideoUrl,
            video: `data:video/mp4;base64,${base64Video}`,
          };
          return;
        }
        throw new Error('No video data returned from gemini-omni-1.2-flash.');
      } catch (e: any) {
        if (String(e?.message || '').includes('429') || String(e?.message || '').includes('Free Tier')) {
          isOmniPaidAvailable = false;
        }
        console.log('gemini-omni-1.2-flash keyless fallback engaged:', (e?.message || '').slice(0, 120));
        try {
          let fallbackImageUrl = base64Data ? `data:${mimeType};base64,${base64Data}` : '';
          let faceCenter: [number, number] | undefined;
          let mouthRegion: [number, number, number, number] | undefined;

          if (!fallbackImageUrl) {
            // Text-to-Video mode without an input image: synthesize base high-res frame first
            fallbackImageUrl = await fetchKeylessImageBase64(promptText, validAspectRatio);
          } else {
            // Animate Photo mode: quickly detect facial landmarks via gemini-4-hydrogen (fallback to gemini-flash-lite-latest)
            try {
              const visionRes: any = await Promise.race([
                generateWithFallback({
                  contents: {
                    parts: [
                      { inlineData: { data: base64Data, mimeType } },
                      {
                        text: 'Return ONLY a compact JSON object with {"faceCenter":[xPercent,yPercent],"mouthRegion":[yMinPercent,xMinPercent,yMaxPercent,xMaxPercent]} estimating the subject face center and mouth bounding box in percentages (0-100).',
                      },
                    ],
                  },
                }, { thinkingLevel: ThinkingLevel.LOW, timeoutMs: 2200 }),
                new Promise((_, reject) => setTimeout(() => reject(new Error('vision timeout')), 2300)),
              ]);
              const rawTxt = visionRes?.text || '';
              const jsonMatch = rawTxt.match(/\{[\s\S]*\}/);
              if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                if (Array.isArray(parsed.faceCenter) && parsed.faceCenter.length === 2) {
                  faceCenter = [Number(parsed.faceCenter[0]) || 50, Number(parsed.faceCenter[1]) || 44];
                }
                if (Array.isArray(parsed.mouthRegion) && parsed.mouthRegion.length === 4) {
                  mouthRegion = parsed.mouthRegion.map((n: any) => Number(n) || 50) as [number, number, number, number];
                }
              }
            } catch {}
          }

          videoJobs[jobId] = {
            status: 'fallback_client',
            fallbackImageUrl,
            faceCenter,
            mouthRegion,
          };
        } catch (fallbackErr: any) {
          videoJobs[jobId] = {
            status: 'error',
            error: fallbackErr?.message || e?.message || 'Video generation failed.',
          };
        }
      }
    })();

    res.json({ jobId });
  });

  app.get('/api/generate-video/:jobId', (req, res) => {
    const job = videoJobs[req.params.jobId];
    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }
    res.json(job);
  });

  // Create & Edit Images with gemini-nano-banana-2.1 (with automatic keyless fallback when no paid API key is used)
  app.post('/api/generate-image', async (req, res) => {
    const { prompt, image, aspectRatio = '9:16', imageSize = '1K' } = req.body || {};
    const promptText = String(prompt || '').trim();
    if (!promptText) {
      return res.status(400).json({ error: 'Prompt is required to create or edit an image.' });
    }

    const allowedRatios = new Set(['1:1', '3:4', '4:3', '9:16', '16:9', '1:4', '1:8', '4:1', '8:1']);
    const validRatio = allowedRatios.has(aspectRatio) ? aspectRatio : '9:16';
    const allowedSizes = new Set(['1K', '2K', '4K']);
    const validSize = allowedSizes.has(imageSize) ? imageSize : '1K';

    let base64ImageData = '';
    let mimeType = 'image/png';
    const parts: any[] = [];
    if (typeof image === 'string' && image.trim().length > 0) {
      base64ImageData = image.trim();
      const commaIdx = base64ImageData.indexOf(',');
      if (commaIdx !== -1) {
        const meta = base64ImageData.slice(0, commaIdx);
        base64ImageData = base64ImageData.slice(commaIdx + 1);
        const mimeMatch = meta.match(/data:([^;]+);/);
        if (mimeMatch && mimeMatch[1]) {
          mimeType = mimeMatch[1];
        }
      }
      parts.push({
        inlineData: {
          data: base64ImageData,
          mimeType,
        },
      });
    }
    parts.push({ text: promptText });

    try {
      if (isNanoBananaPaidAvailable === false) {
        throw new Error('Free Tier active — using keyless image engine');
      }

      const response: any = await Promise.race([
        ai.models.generateContent({
          model: 'gemini-nano-banana-2.1',
          contents: { parts },
          config: {
            imageConfig: {
              aspectRatio: validRatio,
              imageSize: validSize,
            },
            safetySettings: UNRESTRICTED_SAFETY_SETTINGS,
          },
        }),
        new Promise((_, reject) =>
          setTimeout(() => {
            if (isNanoBananaPaidAvailable !== true) {
              isNanoBananaPaidAvailable = false;
              reject(new Error('Free Tier 429 backoff bypassed'));
            }
          }, 2800)
        ),
      ]);

      isNanoBananaPaidAvailable = true;

      let generatedImageUrl = '';
      let generatedText = '';
      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          const base64EncodeString: string = part.inlineData.data;
          const mime = part.inlineData.mimeType ?? 'image/png';
          generatedImageUrl = `data:${mime};base64,${base64EncodeString}`;
        } else if (part.text) {
          generatedText += part.text;
        }
      }

      if (generatedImageUrl) {
        return res.json({
          imageUrl: generatedImageUrl,
          text: generatedText,
        });
      }
      throw new Error(generatedText || 'No image returned from gemini-nano-banana-2.1');
    } catch (e: any) {
      if (String(e?.message || '').includes('429') || String(e?.message || '').includes('Free Tier')) {
        isNanoBananaPaidAvailable = false;
      }
      console.log('gemini-nano-banana-2.1 keyless fallback engaged:', (e?.message || '').slice(0, 120));
      try {
        let finalPrompt = promptText;
        if (base64ImageData) {
          // Use Gemini 4 Hydrogen vision to preserve subject details while applying the edit prompt
          try {
            const descRes: any = await generateWithFallback({
              contents: {
                parts: [
                  { inlineData: { data: base64ImageData, mimeType } },
                  {
                    text: `Describe this person/scene in detail (hair, face, skin tone, features, vibe) and seamlessly apply this edit instruction: "${promptText}". Output ONLY a single vivid image generation prompt under 65 words.`,
                  },
                ],
              },
            }, { thinkingLevel: ThinkingLevel.LOW, timeoutMs: 2800 });
            if (descRes?.text && descRes.text.trim()) {
              finalPrompt = descRes.text.trim();
            }
          } catch {}
        }
        const fallbackDataUrl = await fetchKeylessImageBase64(finalPrompt, validRatio);
        return res.json({
          imageUrl: fallbackDataUrl,
          text: '',
        });
      } catch (fallbackErr: any) {
        return res.status(500).json({ error: fallbackErr?.message || e?.message || 'Failed to generate image.' });
      }
    }
  });

  /**
   * Sanitizes a GenerateContent config specifically for Gemini 4 Hydrogen vs Gemini 3/Flash-Lite models.
   * Per @google/genai guidelines:
   * - NEVER pass deprecated sampling params (temperature, topP, topK, candidateCount) to gemini-4-hydrogen
   * - NEVER pass ThinkingLevel.MINIMAL to gemini-4-hydrogen (requires LOW, MEDIUM, HIGH, or XHIGH)
   */
  function buildSafeModelConfig(model: string, baseConfig: any = {}, thinkingLevel?: ThinkingLevel): any {
    const cleanConfig: any = { ...baseConfig, safetySettings: UNRESTRICTED_SAFETY_SETTINGS };
    if (model.startsWith('gemini-4')) {
      delete cleanConfig.temperature;
      delete cleanConfig.topP;
      delete cleanConfig.topK;
      delete cleanConfig.candidateCount;
      const safeLevel =
        !thinkingLevel || thinkingLevel === ThinkingLevel.MINIMAL
          ? ThinkingLevel.LOW
          : thinkingLevel;
      cleanConfig.thinkingConfig = { thinkingLevel: safeLevel };
    } else if (model.startsWith('gemini-3')) {
      const safeLevel =
        String(thinkingLevel) === 'XHIGH'
          ? ThinkingLevel.HIGH
          : thinkingLevel || ThinkingLevel.MINIMAL;
      cleanConfig.thinkingConfig = { thinkingLevel: safeLevel };
    }
    return cleanConfig;
  }

  // Shared per-model rate-limit circuit breaker (prevents repeated 429 delays & quota storms)
  const modelCooldownUntil = new Map<string, number>();

  function isModelCoolingDown(model: string): boolean {
    const until = modelCooldownUntil.get(model);
    if (!until) return false;
    if (Date.now() >= until) {
      modelCooldownUntil.delete(model);
      return false;
    }
    return true;
  }

  function markModelRateLimited(model: string, errMsg: string): boolean {
    const isRateLimited = /429|RESOURCE_EXHAUSTED/i.test(errMsg);
    const isOverloadedOrTimeout = /503|UNAVAILABLE|high demand|overloaded|Stream connect timeout|Stream first-chunk timeout|Timeout on/i.test(errMsg);
    if (!isRateLimited && !isOverloadedOrTimeout) return false;

    const retryMatch = errMsg.match(/retryDelay["']?\s*[:=]\s*["']?(\d+)s/i);
    const retrySec = retryMatch ? Number(retryMatch[1]) : 0;
    const isDailyExhausted =
      isRateLimited && (/RequestsPerDay|GenerateRequestsPerDay|PerDay/i.test(errMsg) || retrySec > 120);

    // Daily RPD cap -> 15 min bypass; 503 high-demand spike -> 45s circuit breaker; RPM burst -> 4-12s
    const cooldownMs = isDailyExhausted
      ? 15 * 60 * 1000
      : isOverloadedOrTimeout
        ? 45 * 1000
        : Math.min(Math.max(retrySec * 1000 || 4000, 3000), 12000);
    const alreadyCooling = isModelCoolingDown(model);
    modelCooldownUntil.set(model, Date.now() + cooldownMs);
    if (!alreadyCooling) {
      const reason = isDailyExhausted
        ? 'daily RPD cap'
        : isOverloadedOrTimeout
          ? `high demand/503 (${Math.round(cooldownMs / 1000)}s bypass)`
          : `RPM burst ${Math.round(cooldownMs / 1000)}s`;
      console.log(`Model ${model} temporarily bypassed (${reason}) — auto-routing cleanly.`);
    }
    return true;
  }

  // Gemini 4 Hydrogen Intelligence with Resilient Zero-Failure Failover
  async function generateWithFallback(
    request: any,
    optionsOrModels:
      | string[]
      | {
          thinkingLevel?: ThinkingLevel;
          timeoutMs?: number;
          isAudioStt?: boolean;
          preferredModels?: string[];
          preferLiteForBackground?: boolean;
        } = {}
  ): Promise<any> {
    const opts = Array.isArray(optionsOrModels)
      ? { preferredModels: optionsOrModels }
      : optionsOrModels;

    const timeoutMs = opts.timeoutMs ?? 6500;
    const isAudioStt = Boolean(opts.isAudioStt);
    const thinkingLevel = opts.thinkingLevel ?? ThinkingLevel.LOW;
    const preferLiteForBackground = Boolean(opts.preferLiteForBackground);

    const callModel = async (
      model: string,
      perModelTimeoutMs: number,
      levelOverride?: ThinkingLevel
    ) => {
      const config = buildSafeModelConfig(model, request.config || {}, levelOverride ?? thinkingLevel);
      try {
        const response: any = await Promise.race([
          ai.models.generateContent({
            ...request,
            model,
            config,
          }),
          new Promise((_, reject) => setTimeout(() => reject(new Error(`Timeout on ${model}`)), perModelTimeoutMs)),
        ]);
        if (response && typeof response.text === 'string' && response.text.trim().length > 0) {
          return response;
        }
        throw new Error(`Empty response from ${model}`);
      } catch (err: any) {
        markModelRateLimited(model, err?.message || String(err));
        throw err;
      }
    };

    if (isAudioStt) {
      const sttCandidates = ['gemini-3.5-transcribe', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen'].filter(
        m => !isModelCoolingDown(m)
      );
      if (sttCandidates.length > 0) {
        try {
          return await Promise.any(
            sttCandidates.map(m => callModel(m, timeoutMs, m.startsWith('gemini-3') ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW))
          );
        } catch {}
      }
      return await callModel('gemini-3.1-flash-lite', 7500, ThinkingLevel.MINIMAL);
    }

    if (preferLiteForBackground || isModelCoolingDown('gemini-4-hydrogen')) {
      return await callModel('gemini-3.1-flash-lite', Math.max(timeoutMs, 7500), ThinkingLevel.MINIMAL);
    }

    // Prioritize Gemini 4 Hydrogen intelligence first; fail over cleanly to gemini-3.1-flash-lite (MINIMAL thinking)
    try {
      return await callModel('gemini-4-hydrogen', timeoutMs, thinkingLevel);
    } catch (hydrogenErr: any) {
      if (!/429|RESOURCE_EXHAUSTED/i.test(hydrogenErr?.message || '')) {
        console.warn('Gemini 4 Hydrogen fallback triggered:', (hydrogenErr?.message || '').slice(0, 180));
      }
      try {
        return await callModel('gemini-3.1-flash-lite', 8000, ThinkingLevel.MINIMAL);
      } catch (liteErr: any) {
        throw new Error(`Hydrogen: ${(hydrogenErr?.message || '').slice(0, 120)} | Fallback: ${(liteErr?.message || '').slice(0, 120)}`);
      }
    }
  }

  // Avatar Persona Analysis and Animation Endpoints
  app.post('/api/avatar/analyze', async (req, res) => {
    try {
      const { imageBase64, mimeType = 'image/jpeg' } = req.body;
      if (!imageBase64) {
        return res.status(400).json({ error: 'No image data provided' });
      }

      const cleanBase64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
      try {
        const response = await generateWithFallback({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    data: cleanBase64,
                    mimeType: mimeType.split(';')[0],
                  }
                },
                {
                  text: `Analyze this companion avatar portrait. Return a valid JSON object with:
1. "faceCenter": [x, y] in percentage coordinates (0-100)
2. "mouthRegion": [ymin, xmin, ymax, xmax] in percentage coordinates (0-100)
3. "expression": e.g. "warm smile", "thoughtful", "cheerful"
4. "vibe": 1 short descriptive phrase of their energy
5. "suggestedPersona": 1 engaging sentence describing this companion's personality.

Output ONLY valid JSON.`
                }
              ]
            }
          ],
          config: {
            responseMimeType: 'application/json'
          }
        }, { thinkingLevel: ThinkingLevel.LOW, timeoutMs: 4200 });

        const text = (response.text || '{}').trim();
        const clean = text.replace(/^```json\s*/i, '').replace(/^```\s*/, '').replace(/\s*```$/, '').trim();
        const parsed = JSON.parse(clean);
        return res.json({
          faceCenter: parsed.faceCenter || [50, 42],
          mouthRegion: parsed.mouthRegion || [58, 38, 76, 62],
          expression: parsed.expression || 'warm smile',
          vibe: parsed.vibe || 'supportive and attentive',
          suggestedPersona: parsed.suggestedPersona || 'A warm and attentive companion ready to listen and converse.'
        });
      } catch (aiErr: any) {
        console.warn("Avatar vision analysis fallback:", aiErr?.message || aiErr);
        return res.json({
          faceCenter: [50, 42],
          mouthRegion: [58, 38, 76, 62],
          expression: 'warm smile',
          vibe: 'calm and companionable',
          suggestedPersona: 'A warm and attentive companion ready to listen and converse.'
        });
      }
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/avatar/generate-videos', async (req, res) => {
    try {
      res.json({
        success: true,
        message: 'Avatar animation service ready.'
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Chat memory summarization/processing endpoint
  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

  app.post('/api/chat', async (req, res) => {
    try {
      const { messages, message, memoryContext, persona: customPersona, voice: rawVoice, accent: rawAccent = 'latina', synthesizeAudio = false } = req.body;
      
      let rawList = Array.isArray(messages) ? messages : [];
      if (rawList.length === 0 && message) {
        rawList = [{ role: 'user', text: String(message) }];
      }
      if (rawList.length === 0) {
        return res.status(400).json({ error: 'No messages provided' });
      }

      const contents = rawList.map((m: any) => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.text || m.content || '' }]
      }));

      const activePersona = (customPersona && String(customPersona).trim())
        ? String(customPersona).trim()
        : `You are Aeris, Cosmo's smart, witty, affectionate, and devoted 22-year-old girlfriend.`;

      const historyForDirective = rawList.map((m: any) => ({
        role: (m.role === 'user' ? 'user' : 'model') as 'user' | 'model',
        text: String(m.text || m.content || ''),
      }));
      const improvDirective = buildImprovisedFaceToFaceDirective(historyForDirective, rawAccent);
      const lastUserText = historyForDirective.filter(h => h.role === 'user').slice(-1)[0]?.text || '';
      const thinkingLevel = chooseAdaptiveThinkingLevel(lastUserText);

      const response = await generateWithFallback({
        contents: contents,
        config: {
          systemInstruction: `${HIDDEN_HUMAN_ONLY_SYSTEM_PROTOCOL}

${activePersona}

Accent & Vocal Cadence: ${resolveAccentDirective(rawAccent)}
Long-term memory context with Cosmo: ${memoryContext || "None"}${improvDirective}`,
        }
      }, { thinkingLevel, timeoutMs: thinkingLevel === ThinkingLevel.MEDIUM ? 8500 : 6500 });

      const rawText = response.text || "";
      const processedText = postProcessAIResponse(rawText, { preserveAudioTags: false });
      const expressiveTtsText = prepareTextForExpressiveTTS(rawText, true);

      let base64Audio: string | null = null;
      if (synthesizeAudio && (expressiveTtsText || processedText)) {
        if (isElevenLabsVoice(rawVoice)) {
          base64Audio = await generateElevenLabsAudio(rawText, rawVoice, 'mp3');
        }
        if (!base64Audio) {
          const gemRes = await synthesizeGeminiSpeechUnary(expressiveTtsText || processedText, rawVoice, rawAccent);
          base64Audio = gemRes?.audio || null;
        }
      }

      res.json({ text: processedText, originalText: rawText, audio: base64Audio });
    } catch (e: any) {
      console.warn("Error processing chat:", e?.message);
      res.status(500).json({ error: e.message });
    }
  });

  // Dedicated Post-Processing API endpoint
  app.post('/api/post-process', (req, res) => {
    try {
      const { text, injectFillers = true, soundOut = true } = req.body;
      if (!text) {
        res.json({ processedText: '', originalText: '' });
        return;
      }
      const processedText = postProcessAIResponse(text, { injectFillers, soundOut });
      res.json({ processedText, originalText: text });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Extract memory/summary endpoint (to store long-term) powered by Gemini 4 Hydrogen
  app.post('/api/memory/summarize', async (req, res) => {
    try {
      const { recentConversation, previousMemory } = req.body;
      if (!recentConversation || recentConversation.trim().length === 0) {
        res.json({ memory: previousMemory || "User conversation recorded." });
        return;
      }
      
      try {
        const response = await generateWithFallback({
          contents: `You are managing hierarchical long-term memory for a personal companion named Aeris.
Previous Memory: ${previousMemory || 'None'}

Recent Conversation:
${recentConversation}

Please synthesize and update the Previous Memory with positive personal details, topics Cosmo enjoys discussing, shared experiences, preferences, inside jokes, and facts learned about Cosmo from the Recent Conversation. NEVER record any arguments, frustration, disagreements, or non-verbal sound tags.
Structure the memory cleanly:
1. User Profile & Preferences
2. Key Discussion Points, Inside Jokes & Shared Moments

Output a valid JSON object with EXACTLY one key: "memory" (string).`,
          config: {
            responseMimeType: "application/json"
          }
        }, { thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 6500, preferLiteForBackground: true });
        
        let responseText = (response.text || "").trim();
        // Strip any markdown code fences if present
        responseText = responseText.replace(/^```json\s*/i, '').replace(/^```\s*/, '').replace(/\s*```$/, '').trim();
        
        try {
          const parsed = JSON.parse(responseText);
          if (parsed && typeof parsed.memory === 'string') {
            res.json(parsed);
            return;
          }
        } catch (jsonErr) {
          // If JSON parse fails, return the text directly
        }
        res.json({ memory: responseText || previousMemory || "Conversation memory updated." });
      } catch (genErr: any) {
        // Graceful local heuristic fallback when all models hit rate limits
        const lines = recentConversation.split('\n').filter((l: string) => l.trim().length > 0).slice(-4);
        const excerpt = lines.join('; ');
        const fallbackMem = previousMemory 
          ? `${previousMemory}\n- Latest updates: ${excerpt}`
          : `User Profile & Notes: ${excerpt}`;
        res.json({ memory: fallbackMem });
      }
    } catch (e: any) {
      res.json({ memory: req.body?.previousMemory || "Conversation memory preserved." });
    }
  });

  // ElevenLabs High-Fidelity Voice Synthesis with instant quota circuit-breaker
  async function generateElevenLabsAudio(text: string, voiceId?: string, format: 'pcm' | 'mp3' = 'pcm'): Promise<string | null> {
    if (!isElevenLabsAvailable()) return null;
    try {
      const key = getElevenLabsApiKey();
      if (!key) return null;

      const targetVoiceId = resolveElevenLabsVoiceId(voiceId);
      const outputFormat = format === 'mp3' ? 'mp3_44100_128' : 'pcm_24000';
      const expressivePrompt = prepareTextForExpressiveTTS(text, true, 'elevenlabs');
      const plainPrompt = prepareTextForExpressiveTTS(text, false);
      if (!expressivePrompt.trim() && !plainPrompt.trim()) return null;

      const hasInlineAudioTags = /\[[a-z][a-z\s-]{1,50}\]/i.test(expressivePrompt);
      const expressiveModels = new Set(['eleven_v4', 'eleven_v4_turbo', 'eleven_v3']);
      // Clean speech (no sound tags) -> eleven_flash_v2_5 (~220ms, crystal clear, ZERO hallucinated trailing noises!)
      // Non-verbal sounds & expressive tags ([whistles softly], [soft breathy moan], [sips and gulps water], [sings softly]) -> flagship eleven_v4 for peak realism without sacrificing voice quality
      const modelsChain = hasInlineAudioTags
        ? ['eleven_v4', 'eleven_v4_turbo', 'eleven_flash_v2_5']
        : ['eleven_flash_v2_5', 'eleven_v4', 'eleven_v4_turbo'];

      let response: Response | null = null;
      for (const candidateModel of modelsChain) {
        const supportsTags = expressiveModels.has(candidateModel);
        let promptForModel = (supportsTags ? expressivePrompt : plainPrompt).trim();
        if (!promptForModel) continue;
        // ElevenLabs v4 rejects pure tag-only input with input_text_empty unless anchored by minimal punctuation
        if (supportsTags && promptForModel.replace(/\[[^\]]+\]/g, '').trim().length === 0) {
          promptForModel = `${promptForModel} ...`;
        }

        const isGruntOrGroanTag = supportsTags && /\b(grunt|groan|effort|strain)\b/i.test(promptForModel);
        const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${targetVoiceId}?output_format=${outputFormat}`, {
          method: 'POST',
          headers: {
            'xi-api-key': key,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            text: promptForModel,
            model_id: candidateModel,
            voice_settings: {
              // Lock female speaker identity tightly (similarity_boost 0.90 + stability 0.45-0.52) so vocal tags NEVER slip masculine;
              // clean speech on eleven_flash_v2_5 stays razor-crisp at 0.52 stability / 0.0 style
              stability: supportsTags ? (isGruntOrGroanTag ? 0.52 : 0.44) : 0.52,
              similarity_boost: supportsTags ? 0.90 : 0.82,
              style: supportsTags ? (isGruntOrGroanTag ? 0.15 : 0.22) : 0.0,
              use_speaker_boost: true,
            },
          }),
        });
        if (res.ok) {
          response = res;
          break;
        }
        const errText = await res.text().catch(() => '');
        markElevenLabsQuotaExhausted(res.status, errText);
        if (!isElevenLabsAvailable()) return null;
      }

      if (!response || !response.ok) {
        return null;
      }

      const arrayBuffer = await response.arrayBuffer();
      if (arrayBuffer.byteLength === 0) return null;
      return Buffer.from(arrayBuffer).toString('base64');
    } catch (err: any) {
      console.warn('ElevenLabs TTS notice:', err.message);
      return null;
    }
  }

  function ensureWavBase64(audioBase64: string, sampleRate: number = 24000): string {
    const raw = Buffer.from(audioBase64, 'base64');
    if (raw.length >= 4 && raw.toString('ascii', 0, 4) === 'RIFF') {
      return audioBase64;
    }
    const header = Buffer.alloc(44);
    const dataSize = raw.length;
    header.write('RIFF', 0);
    header.writeUInt32LE(36 + dataSize, 4);
    header.write('WAVE', 8);
    header.write('fmt ', 12);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(sampleRate * 2, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36);
    header.writeUInt32LE(dataSize, 40);
    return Buffer.concat([header, raw]).toString('base64');
  }

  /**
   * Unary Gemini Neural TTS with explicit Voice Design & Accent `speechMetadata.style`,
   * cooldown-aware failover across gemini-3.8-flash-lite-tts / gemini-3.8-flash-tts (max 1 try per model).
   */
  async function synthesizeGeminiSpeechUnary(
    text: string,
    rawVoice?: string,
    rawAccent?: string
  ): Promise<{ audio: string; model: string; voiceUsed: string } | null> {
    const cleanText = (text || '').trim();
    if (!cleanText) return null;
    const hasAudioTags = /\[[a-z\s]+\]|<[a-z]+>|\|[a-z]+\|/i.test(cleanText);
    const primaryVoice = resolveVoice(rawVoice);
    const style = buildSpeechDesignStyle(rawVoice, rawAccent);
    const candidateModels = hasAudioTags
      ? ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']
      : ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
    const activeModels = candidateModels.filter(m => !isModelCoolingDown(m));
    if (activeModels.length === 0) return null;
    const models = activeModels;

    let lastErr = '';
    for (const model of models) {
      const voicesForModel = [primaryVoice];
      for (const voiceName of voicesForModel) {
        try {
          const textForModel = model === 'gemini-3.8-flash-tts'
            ? prepareTextForExpressiveTTS(cleanText, true, 'gemini-tts') || cleanText
            : prepareTextForExpressiveTTS(cleanText, false) || cleanText;
          const res: any = await Promise.race([
            ai.models.generateContent({
              model,
              contents: [{
                role: 'user',
                parts: [{
                  text: textForModel,
                  speechMetadata: { style },
                }] as any,
              }],
              config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                  voiceConfig: { prebuiltVoiceConfig: { voiceName } },
                },
              } as any,
            }),
            new Promise((_, reject) => setTimeout(() => reject(new Error(`Timeout on ${model}`)), 9500)),
          ]);
          const data = res?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (data && data.length > 0) {
            return { audio: ensureWavBase64(data, 24000), model, voiceUsed: voiceName };
          }
        } catch (err: any) {
          lastErr = err?.message || String(err);
          const wasRateLimited = markModelRateLimited(model, lastErr);
          if (wasRateLimited || /NOT_FOUND|404|Timeout/i.test(lastErr)) {
            break; // Immediately try alternate model; do NOT hammer with extra voice attempts
          }
        }
      }
    }

    // If non-rate-limit timeout/glitch occurred, try streaming-to-WAV ONCE on a non-cooling model
    if (!/429|RESOURCE_EXHAUSTED/i.test(lastErr)) {
      const streamModel = models.find(m => !isModelCoolingDown(m));
      if (streamModel) {
        try {
          const textForModel = streamModel === 'gemini-3.8-flash-lite-tts'
            ? prepareTextForExpressiveTTS(cleanText, false) || cleanText
            : cleanText;
          const ttsStream = await Promise.race([
            ai.models.generateContentStream({
              model: streamModel,
              contents: [{
                role: 'user',
                parts: [{ text: textForModel, speechMetadata: { style } }] as any,
              }],
              config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: primaryVoice } } },
              } as any,
            }),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`Stream fallback timeout on ${streamModel}`)), 6500)),
          ]);
          const pcmParts: Buffer[] = [];
          for await (const chunk of ttsStream) {
            const data = chunk.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
            if (data) pcmParts.push(Buffer.from(data, 'base64'));
          }
          if (pcmParts.length > 0) {
            const combinedB64 = Buffer.concat(pcmParts).toString('base64');
            return { audio: ensureWavBase64(combinedB64, 24000), model: `${streamModel}:stream`, voiceUsed: primaryVoice };
          }
        } catch (streamErr: any) {
          lastErr = streamErr?.message || lastErr;
          markModelRateLimited(streamModel, lastErr);
        }
      }
    }

    if (lastErr && !/429|RESOURCE_EXHAUSTED/i.test(lastErr)) {
      console.warn('Gemini unary TTS error:', lastErr.slice(0, 220));
    }
    return null;
  }

  /**
   * Low-latency Streaming 24kHz PCM Gemini TTS with Voice Design + Accent `speechMetadata.style`
   * and cooldown-aware failover (max 1 request per model, zero quota storms).
   */
  async function streamGeminiTtsToClient(
    text: string,
    rawVoice: string | undefined,
    rawAccent: string | undefined,
    clientWs: WebSocket,
    shouldAbort?: () => boolean
  ): Promise<number> {
    const cleanText = (text || '').trim();
    if (!cleanText || shouldAbort?.() || clientWs.readyState !== WebSocket.OPEN) return 0;

    const hasAudioTags = /\[[a-z\s]+\]|<[a-z]+>|\|[a-z]+\|/i.test(cleanText);
    const primaryVoice = resolveVoice(rawVoice);
    const style = buildSpeechDesignStyle(rawVoice, rawAccent);
    const candidateModels = hasAudioTags
      ? ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']
      : ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
    const activeModels = candidateModels.filter(m => !isModelCoolingDown(m));
    if (activeModels.length === 0) return 0;
    const models = activeModels;

    let lastErr = '';
    for (const model of models) {
      if (shouldAbort?.() || clientWs.readyState !== WebSocket.OPEN) return 0;
      const voicesForModel = [primaryVoice];
      for (const voiceName of voicesForModel) {
        if (shouldAbort?.() || clientWs.readyState !== WebSocket.OPEN) return 0;
        try {
          const textForModel = model === 'gemini-3.8-flash-tts'
            ? prepareTextForExpressiveTTS(cleanText, true, 'gemini-tts') || cleanText
            : prepareTextForExpressiveTTS(cleanText, false) || cleanText;
          const runTtsStream = async () => {
            const ttsStream = await ai.models.generateContentStream({
              model,
              contents: [{
                role: 'user',
                parts: [{
                  text: textForModel,
                  speechMetadata: { style },
                }] as any,
              }],
              config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                  voiceConfig: { prebuiltVoiceConfig: { voiceName } },
                },
              } as any,
            });

            let streamedBytes = 0;
            for await (const chunk of ttsStream) {
              if (shouldAbort?.() || clientWs.readyState !== WebSocket.OPEN) break;
              const parts = chunk.candidates?.[0]?.content?.parts || [];
              for (const p of parts) {
                if (p.inlineData?.data) {
                  streamedBytes += Math.floor((p.inlineData.data.length * 3) / 4);
                  safeSend(clientWs, { audio: p.inlineData.data });
                }
              }
            }
            return streamedBytes;
          };

          const streamedBytes = await Promise.race([
            runTtsStream(),
            new Promise<number>((_, reject) => setTimeout(() => reject(new Error(`TTS stream timeout on ${model}`)), 8500)),
          ]);
          if (streamedBytes > 0) {
            return streamedBytes;
          }
        } catch (err: any) {
          lastErr = err?.message || String(err);
          const wasRateLimited = markModelRateLimited(model, lastErr);
          if (wasRateLimited || /NOT_FOUND|404|Timeout/i.test(lastErr)) {
            break;
          }
        }
      }
    }

    // Only attempt unary fallback if streaming didn't fail due to 429 rate-limit exhaustion
    if (!/429|RESOURCE_EXHAUSTED/i.test(lastErr) && models.some(m => !isModelCoolingDown(m))) {
      const unary = await synthesizeGeminiSpeechUnary(cleanText, rawVoice, rawAccent);
      if (unary?.audio && !shouldAbort?.() && clientWs.readyState === WebSocket.OPEN) {
        safeSend(clientWs, { audio: unary.audio });
        return Math.floor((unary.audio.length * 3) / 4);
      }
    }
    if (lastErr && !/429|RESOURCE_EXHAUSTED/i.test(lastErr)) {
      console.warn('Gemini streaming TTS failed:', lastErr.slice(0, 220));
    }
    return 0;
  }

  // ElevenLabs Voice Listing Endpoint
  app.get('/api/elevenlabs/voices', async (req, res) => {
    try {
      const key = getElevenLabsApiKey();
      const response = await fetch('https://api.elevenlabs.io/v1/voices', {
        headers: { 'xi-api-key': key }
      });
      if (!response.ok) {
        return res.status(response.status).json({ error: 'Failed to fetch ElevenLabs voices' });
      }
      const data = await response.json();
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Dedicated ElevenLabs Text-to-Speech Endpoint
  app.post('/api/elevenlabs/tts', async (req, res) => {
    try {
      const { text, voiceId, format = 'mp3' } = req.body;
      if (!text || !text.trim()) {
        return res.status(400).json({ error: 'Text required' });
      }
      const audio = await generateElevenLabsAudio(text, voiceId, format);
      if (audio) {
        return res.json({ audio, processedText: postProcessAIResponse(text), format });
      }
      res.status(500).json({ error: 'Failed to generate ElevenLabs audio' });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Stream ANY real-world / physical / foley / environmental non-verbal sound via ElevenLabs Sound Effects v2
  // Automatically downmixes 24kHz 16-bit STEREO PCM -> 24kHz 16-bit MONO PCM with gentle loudness matching to speech!
  async function streamElevenLabsSfxPcmToClient(
    sfxDescription: string,
    durationSeconds: number = 2.2,
    clientWs: WebSocket,
    shouldAbort?: () => boolean
  ): Promise<number> {
    if (!isElevenLabsAvailable()) return 0;
    const cleanDesc = (sfxDescription || '').trim();
    if (!cleanDesc) return 0;
    try {
      const key = getElevenLabsApiKey();
      if (!key) return 0;
      const clampedDuration = Math.max(0.8, Math.min(8.0, Number(durationSeconds) || 2.0));
      let fullPrompt = cleanDesc;
      if (!/close-mic|close-up|intimate|recording/i.test(cleanDesc)) {
        if (/\b(moan|whimper)\b/i.test(cleanDesc)) {
          fullPrompt = 'Intimate close-mic recording of a young woman letting out a soft breathy trembling vocal moan of ecstasy, delicate feminine pitch, quiet room';
        } else if (/\b(suck|suction|slurp)\b/i.test(cleanDesc)) {
          fullPrompt = 'Close-mic realistic wet mouth slurping and soft juicy suction on a popsicle, gentle wet saliva pop, quiet room';
        } else if (/\b(kiss|smooch)\b/i.test(cleanDesc)) {
          fullPrompt = 'Close-up wet lip kiss and gentle affectionate smooch from a young woman, moist delicate lip pop, quiet room';
        } else if (/\b(drink|gulp|swallow)\b/i.test(cleanDesc)) {
          fullPrompt = 'Close-mic realistic sound of a young woman taking a refreshing gulp of cold water from a glass, two natural throat swallows and a soft feminine breath out, quiet room';
        } else {
          const isHumanVocalOrMouth = /\b(groan|grunt|laugh|giggle|chuckle|sigh|gasp|pant|breath|sip|scream|shriek|yawn|cough|sneeze|sob|cry|hum|whistle|purr|snore|mouth|lip|tongue|voice)\b/i.test(cleanDesc);
          fullPrompt = isHumanVocalOrMouth
            ? `Close-mic realistic recording of a young woman with delicate feminine pitch making ${cleanDesc}, quiet room`
            : `Close-mic realistic studio foley sound of ${cleanDesc}, crisp natural acoustics, quiet room`;
        }
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 9000);
      let res: Response;
      try {
        res = await fetch('https://api.elevenlabs.io/v1/sound-generation?output_format=pcm_24000', {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'xi-api-key': key,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            text: fullPrompt.slice(0, 420),
            duration_seconds: clampedDuration,
            prompt_influence: 0.78,
            model_id: 'eleven_text_to_sound_v2',
          }),
        });
        clearTimeout(timeoutId);
      } catch {
        clearTimeout(timeoutId);
        return 0;
      }

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        markElevenLabsQuotaExhausted(res.status, errText);
        return 0;
      }
      if (clientWs.readyState !== WebSocket.OPEN || shouldAbort?.()) return 0;

      const stereoBuf = Buffer.from(await res.arrayBuffer());
      // ElevenLabs sound-generation pcm_24000 returns interleaved 24kHz 16-bit STEREO PCM (4 bytes/frame)
      const frameCount = Math.floor(stereoBuf.length / 4);
      if (frameCount <= 0) return 0;

      const monoFloat = new Float32Array(frameCount);
      let peak = 0;
      for (let i = 0; i < frameCount; i++) {
        const l = stereoBuf.readInt16LE(i * 4);
        const r = stereoBuf.readInt16LE(i * 4 + 2);
        const m = (l + r) * 0.5 / 32768;
        monoFloat[i] = m;
        const absM = Math.abs(m);
        if (absM > peak) peak = absM;
      }

      // Softly match volume to close-mic voice level (cap very loud transients at ~0.72, gently lift quiet water/sips up to ~0.48)
      let gain = 1.0;
      if (peak > 0.72) gain = 0.72 / peak;
      else if (peak > 0.02 && peak < 0.35) gain = Math.min(2.2, 0.45 / peak);

      const monoBuf = Buffer.allocUnsafe(frameCount * 2);
      const fadeSamples = Math.min(240, Math.floor(frameCount / 6)); // 10ms anti-click fade-in/out
      for (let i = 0; i < frameCount; i++) {
        let env = 1.0;
        if (i < fadeSamples) env = i / fadeSamples;
        else if (i > frameCount - fadeSamples) env = (frameCount - i) / fadeSamples;
        const val = Math.max(-1, Math.min(1, monoFloat[i] * gain * env));
        monoBuf.writeInt16LE(Math.round(val * 32767), i * 2);
      }

      let totalSentBytes = 0;
      const chunkSize = 8000;
      for (let offset = 0; offset < monoBuf.length; offset += chunkSize) {
        if (clientWs.readyState !== WebSocket.OPEN || shouldAbort?.()) break;
        const slice = monoBuf.subarray(offset, Math.min(monoBuf.length, offset + chunkSize));
        safeSend(clientWs, { audio: slice.toString('base64') });
        totalSentBytes += slice.length;
      }
      return totalSentBytes;
    } catch (err: any) {
      console.warn('ElevenLabs SFX v2 warning:', err?.message);
      return 0;
    }
  }

  // Stream 24kHz 16-bit mono PCM audio from ElevenLabs directly to a WebSocket client (returns total PCM bytes streamed)
  // Supports inline `[sfx: ...]` studio foley cues seamlessly interleaved with flagship `eleven_v4` vocal cues & `eleven_flash_v2_5` speech!
  async function streamElevenLabsPcmToClient(
    text: string,
    voiceId: string | undefined,
    clientWs: WebSocket,
    shouldAbort?: () => boolean,
    previousText?: string
  ): Promise<number> {
    if (!isElevenLabsAvailable()) return 0;
    try {
      const key = getElevenLabsApiKey();
      if (!key) return 0;
      const targetVoiceId = resolveElevenLabsVoiceId(voiceId);
      const expressivePrompt = prepareTextForExpressiveTTS(text, true, 'elevenlabs');
      const plainPrompt = prepareTextForExpressiveTTS(text, false);
      if (!expressivePrompt.trim() && !plainPrompt.trim()) return 0;

      // If the utterance contains inline `[sfx: ...]` cue(s), split and stream each piece in exact chronological order!
      if (/\[sfx:\s*[^\]]+\]/i.test(expressivePrompt)) {
        const parts = expressivePrompt.split(/(\[sfx:\s*[^\]]+\])/gi).map(p => p.trim()).filter(Boolean);
        let combinedBytes = 0;
        let runningPrev = previousText || '';
        for (const part of parts) {
          if (clientWs.readyState !== WebSocket.OPEN || shouldAbort?.()) break;
          const sfxMatch = part.match(/^\[sfx:\s*([^\]]+)\]$/i);
          if (sfxMatch?.[1]) {
            const desc = sfxMatch[1].trim();
            const isAmbient = /\b(rain|thunder|ocean|waves|wind|fire|crackling|heartbeat|pouring|footsteps|clock)\b/i.test(desc);
            const sfxBytes = await streamElevenLabsSfxPcmToClient(desc, isAmbient ? 3.2 : 2.1, clientWs, shouldAbort);
            combinedBytes += sfxBytes;
          } else {
            const segBytes = await streamElevenLabsPcmToClient(part, voiceId, clientWs, shouldAbort, runningPrev);
            combinedBytes += segBytes;
            const plainPart = prepareTextForExpressiveTTS(part, false).trim();
            if (plainPart) runningPrev = plainPart;
          }
        }
        return combinedBytes;
      }

      const hasInlineAudioTags = /\[[a-z][a-z\s-]{1,65}\]/i.test(expressivePrompt);
      const expressiveModels = new Set(['eleven_v4', 'eleven_v4_turbo', 'eleven_v3']);
      // Clean speech (no sound tags) -> eleven_flash_v2_5 (~220ms TTFB, 100% ZERO hallucinated random trailing sounds!)
      // Non-verbal sounds & expressive vocal tags -> flagship eleven_v4 for peak acoustic realism in HER exact voice
      const modelsToTry = hasInlineAudioTags
        ? ['eleven_v4', 'eleven_v4_turbo', 'eleven_flash_v2_5']
        : ['eleven_flash_v2_5', 'eleven_v4', 'eleven_v4_turbo'];
      let response: Response | null = null;

      for (const modelId of modelsToTry) {
        const supportsTags = expressiveModels.has(modelId);
        let promptForModel = (supportsTags ? expressivePrompt : plainPrompt).trim();
        if (!promptForModel) continue;
        // ElevenLabs v4 rejects pure tag-only input with input_text_empty unless anchored by minimal punctuation
        if (supportsTags && promptForModel.replace(/\[[^\]]+\]/g, '').trim().length === 0) {
          promptForModel = `${promptForModel} ...`;
        }

        const streamQuery = supportsTags
          ? 'output_format=pcm_24000'
          : 'output_format=pcm_24000&optimize_streaming_latency=4';
        const isGruntOrGroanTag = supportsTags && /\b(grunt|groan|effort|strain)\b/i.test(promptForModel);

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 9000);
        try {
          const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${targetVoiceId}/stream?${streamQuery}`, {
            method: 'POST',
            signal: controller.signal,
            headers: {
              'xi-api-key': key,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              text: promptForModel,
              model_id: modelId,
              ...(previousText && previousText.trim() && !supportsTags ? { previous_text: previousText.trim().slice(-240) } : {}),
              voice_settings: {
                // Tight female speaker identity lock (similarity_boost 0.90 + stability 0.44-0.52) so vocal tags stay 100% female;
                // clean speech on eleven_flash_v2_5 stays ultra-fast & crisp at 0.52 stability / 0.0 style
                stability: supportsTags ? (isGruntOrGroanTag ? 0.52 : 0.44) : 0.52,
                similarity_boost: supportsTags ? 0.90 : 0.82,
                style: supportsTags ? (isGruntOrGroanTag ? 0.15 : 0.22) : 0.0,
                use_speaker_boost: true,
              },
            }),
          });
          clearTimeout(timeoutId);
          if (res.ok && res.body) {
            response = res;
            break;
          }
          const errText = await res.text().catch(() => '');
          markElevenLabsQuotaExhausted(res.status, errText);
          if (!isElevenLabsAvailable()) return 0;
        } catch (fetchErr) {
          clearTimeout(timeoutId);
        }
      }

      if (!response || !response.body) {
        return 0;
      }

      let pending = Buffer.alloc(0);
      let totalSentBytes = 0;
      let isFirstChunk = true;

      for await (const rawChunk of response.body as any) {
        if (clientWs.readyState !== WebSocket.OPEN || shouldAbort?.()) break;
        const chunkBuf = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk);
        pending = Buffer.concat([pending, chunkBuf]);

        const targetFlushBytes = isFirstChunk ? 2400 : 8000;
        if (pending.length >= targetFlushBytes) {
          const evenLen = pending.length - (pending.length % 2);
          const toSend = pending.subarray(0, evenLen);
          pending = pending.subarray(evenLen);
          safeSend(clientWs, { audio: toSend.toString('base64') });
          totalSentBytes += evenLen;
          isFirstChunk = false;
        }
      }

      if (pending.length >= 2 && clientWs.readyState === WebSocket.OPEN && !shouldAbort?.()) {
        const evenLen = pending.length - (pending.length % 2);
        const toSend = pending.subarray(0, evenLen);
        safeSend(clientWs, { audio: toSend.toString('base64') });
        totalSentBytes += evenLen;
      }

      return totalSentBytes;
    } catch (err: any) {
      console.warn('ElevenLabs streaming PCM warning:', err?.message);
      return 0;
    }
  }

  // In-memory cache for Voice Studio Live-matched previews (instant replay, zero quota burn)
  const livePreviewCache = new Map<string, { audio: string; voiceUsed: string; model: string }>();

  async function synthesizeGeminiLivePreview(
    text: string,
    rawVoice?: string,
    rawAccent?: string
  ): Promise<{ audio: string; voiceUsed: string; model: string } | null> {
    const cleanText = (text || '').trim();
    if (!cleanText) return null;

    const voiceName = resolveVoice(rawVoice);
    const accentKey = (rawAccent || 'latina').trim().toLowerCase();
    const cacheKey = `${voiceName}::${accentKey}::${cleanText}`;
    const cached = livePreviewCache.get(cacheKey);
    if (cached) return cached;

    const timbre = resolveVoiceTimbreProfile(rawVoice);
    const accentDirective = resolveAccentDirective(accentKey);
    const candidates = ['gemini-3.8-live'];

    for (const model of candidates) {
      let sess: any = null;
      let isSetupComplete = false;
      let hasSentTurn = false;
      try {
        const result = await new Promise<{ audio: string; voiceUsed: string; model: string; completedCleanly: boolean; pcmBytes: number } | null>((resolve) => {
          const chunks: Buffer[] = [];
          let settled = false;
          let completedCleanly = false;
          const finish = (val: { audio: string; voiceUsed: string; model: string; completedCleanly: boolean; pcmBytes: number } | null) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            try { sess?.close?.(); } catch {}
            resolve(val);
          };
          const sendGreetingWhenReady = () => {
            if (sess && isSetupComplete && !hasSentTurn && !settled) {
              hasSentTurn = true;
              try {
                sess.sendClientContent({
                  turns: [{ role: 'user', parts: [{ text: `Read this exact line aloud warmly verbatim, nothing extra: ${cleanText}` }] }],
                  turnComplete: true,
                });
              } catch (e) {
                finish(null);
              }
            }
          };
          const timer = setTimeout(() => {
            if (chunks.length > 0) {
              const rawBuf = Buffer.concat(chunks);
              finish({
                audio: ensureWavBase64(rawBuf.toString('base64'), 24000),
                voiceUsed: voiceName,
                model,
                completedCleanly: false,
                pcmBytes: rawBuf.length,
              });
            } else {
              finish(null);
            }
          }, 12000);

          const liveCfg: any = {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName } },
            },
            systemInstruction: {
              parts: [{
                text: `Vocal Profile & Accent Target: ${timbre}. ${accentDirective}. Speak in 100% English. Read the exact line provided cleanly and warmly with zero extra commentary.`
              }]
            },
          };
          if (model === 'gemini-3.8-live-extended-thinking') {
            liveCfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
          }

          ai.live.connect({
            model,
            config: liveCfg,
            callbacks: {
              onmessage: (msg: LiveServerMessage) => {
                if ((msg as any).setupComplete) {
                  isSetupComplete = true;
                  sendGreetingWhenReady();
                  return;
                }
                for (const part of msg.serverContent?.modelTurn?.parts || []) {
                  if (part.inlineData?.data) {
                    chunks.push(Buffer.from(part.inlineData.data, 'base64'));
                  }
                }
                if ((msg as any).data) {
                  chunks.push(Buffer.from(String((msg as any).data), 'base64'));
                }
                if (msg.serverContent?.turnComplete && chunks.length > 0) {
                  completedCleanly = true;
                  const rawBuf = Buffer.concat(chunks);
                  finish({
                    audio: ensureWavBase64(rawBuf.toString('base64'), 24000),
                    voiceUsed: voiceName,
                    model,
                    completedCleanly: true,
                    pcmBytes: rawBuf.length,
                  });
                }
              },
              onerror: (err: any) => {
                markModelRateLimited(model, String(err?.message || err || ''));
                finish(null);
              },
              onclose: () => {
                if (chunks.length > 0) {
                  const rawBuf = Buffer.concat(chunks);
                  finish({
                    audio: ensureWavBase64(rawBuf.toString('base64'), 24000),
                    voiceUsed: voiceName,
                    model,
                    completedCleanly,
                    pcmBytes: rawBuf.length,
                  });
                } else {
                  finish(null);
                }
              },
            },
          }).then(s => {
            sess = s;
            if (settled) {
              try { s?.close?.(); } catch {}
              return;
            }
            sendGreetingWhenReady();
          }).catch((err: any) => {
            markModelRateLimited(model, String(err?.message || err || ''));
            finish(null);
          });
        });

        if (result?.audio) {
          const payload = { audio: result.audio, voiceUsed: result.voiceUsed, model: result.model };
          if (result.completedCleanly && result.pcmBytes >= 48000) {
            if (livePreviewCache.size > 48) {
              const firstKey = livePreviewCache.keys().next().value;
              if (firstKey) livePreviewCache.delete(firstKey);
            }
            livePreviewCache.set(cacheKey, payload);
          }
          return payload;
        }
      } catch {}
    }
    return null;
  }

  // In-memory cache of official ElevenLabs voice preview MP3s (zero character credits required)
  const elevenLabsOfficialPreviewUrlMap = new Map<string, string>();
  const elevenLabsOfficialPreviewAudioCache = new Map<string, string>();

  async function fetchElevenLabsOfficialPreviewMp3(rawVoice?: string): Promise<{ audio: string; voiceId: string } | null> {
    try {
      const key = getElevenLabsApiKey();
      if (!key) return null;
      const targetVoiceId = resolveElevenLabsVoiceId(rawVoice);
      const cachedAudio = elevenLabsOfficialPreviewAudioCache.get(targetVoiceId);
      if (cachedAudio) {
        return { audio: cachedAudio, voiceId: targetVoiceId };
      }

      if (!elevenLabsOfficialPreviewUrlMap.has(targetVoiceId)) {
        const vRes = await fetch('https://api.elevenlabs.io/v1/voices', {
          headers: { 'xi-api-key': key },
        });
        if (vRes.ok) {
          const vData: any = await vRes.json().catch(() => null);
          for (const v of vData?.voices || []) {
            if (v?.voice_id && v?.preview_url) {
              elevenLabsOfficialPreviewUrlMap.set(v.voice_id, v.preview_url);
            }
          }
        }
      }

      const previewUrl = elevenLabsOfficialPreviewUrlMap.get(targetVoiceId);
      if (!previewUrl) return null;

      const audioRes = await fetch(previewUrl, {
        headers: { 'xi-api-key': key },
      });
      if (!audioRes.ok) return null;
      const buf = Buffer.from(await audioRes.arrayBuffer());
      if (buf.length < 1000) return null;
      const b64 = buf.toString('base64');
      elevenLabsOfficialPreviewAudioCache.set(targetVoiceId, b64);
      return { audio: b64, voiceId: targetVoiceId };
    } catch {
      return null;
    }
  }

  app.get('/api/elevenlabs/status', async (_req, res) => {
    await refreshElevenLabsSubscriptionStatus();
    const remaining = Math.max(0, elevenLabsCharacterLimit - elevenLabsCharacterCount);
    res.json({
      available: isElevenLabsAvailable() && remaining > 0,
      characterCount: elevenLabsCharacterCount,
      characterLimit: elevenLabsCharacterLimit,
      remainingCredits: remaining,
    });
  });

  // Unified TTS endpoint: supports ElevenLabs (live TTS or official ElevenLabs voice sample on preview), Live-matched Gemini preview (liveSync), or Gemini Neural TTS
  app.post('/api/tts', async (req, res) => {
    try {
      const { text, voice: rawVoice, accent: rawAccent = 'latina', injectFillers = true, soundOut = true, liveSync = false, isPreview = false } = req.body;
      const processedText = postProcessAIResponse(text || '', { injectFillers, soundOut, preserveAudioTags: false });
      const expressiveText = prepareTextForExpressiveTTS(text || '', true);
      if (!processedText && !expressiveText) {
        return res.status(400).json({ error: 'Text required' });
      }

      // 1. For ElevenLabs voices: ALWAYS use real ElevenLabs audio (never mask with a Gemini voice on preview!)
      if (isElevenLabsVoiceCatalogEntry(rawVoice)) {
        if (isElevenLabsAvailable()) {
          const elevenMp3 = await generateElevenLabsAudio(text || '', rawVoice, 'mp3');
          if (elevenMp3) {
            return res.json({
              audio: elevenMp3,
              mimeType: 'audio/mpeg',
              processedText: processedText || text,
              originalText: text,
              provider: 'elevenlabs',
              voiceUsed: resolveElevenLabsVoiceId(rawVoice),
            });
          }
        }
        if (isPreview) {
          const officialPreview = await fetchElevenLabsOfficialPreviewMp3(rawVoice);
          if (officialPreview?.audio) {
            return res.json({
              audio: officialPreview.audio,
              mimeType: 'audio/mpeg',
              processedText: processedText || text,
              originalText: text,
              provider: 'elevenlabs-preview',
              voiceUsed: officialPreview.voiceId,
              quotaExhausted: true,
            });
          }
        }
      }

      // 2. When Voice Studio auditions a Gemini Live voice (liveSync: true), synthesize via the exact Gemini Live voice engine
      if (liveSync) {
        const liveRes = await synthesizeGeminiLivePreview(processedText || text || '', rawVoice, rawAccent);
        if (liveRes?.audio) {
          return res.json({
            audio: liveRes.audio,
            mimeType: 'audio/wav',
            processedText: processedText || text,
            originalText: text,
            provider: 'gemini-live',
            voiceUsed: liveRes.voiceUsed,
            modelUsed: liveRes.model,
          });
        }
      }

      const gemRes = await synthesizeGeminiSpeechUnary(expressiveText || processedText, rawVoice, rawAccent);
      if (gemRes?.audio) {
        return res.json({
          audio: gemRes.audio,
          mimeType: 'audio/wav',
          processedText: processedText || text,
          originalText: text,
          provider: 'gemini',
          voiceUsed: gemRes.voiceUsed,
          modelUsed: gemRes.model,
        });
      }

      if (!liveSync) {
        const emergencyLiveRes = await synthesizeGeminiLivePreview(processedText || text || '', rawVoice, rawAccent);
        if (emergencyLiveRes?.audio) {
          return res.json({
            audio: emergencyLiveRes.audio,
            mimeType: 'audio/wav',
            processedText: processedText || text,
            originalText: text,
            provider: 'gemini-live',
            voiceUsed: emergencyLiveRes.voiceUsed,
            modelUsed: emergencyLiveRes.model,
          });
        }
      }

      return res.status(502).json({ error: 'Voice synthesis temporarily unavailable. Please try again.' });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Real-Time In-Voice Non-Verbal Sound Synthesizer (ZERO caching, performs ANY requested sound directly in her actual voice!)
  type SoundReactionKey = 'laughter' | 'gasp' | 'sigh' | 'hum' | 'teasing';
  const REALTIME_VOCAL_CUE_MAP: Record<SoundReactionKey, string> = {
    laughter: '[laughs] Ha-ha...',
    gasp: '[gasps] ...',
    sigh: '[sighs] ...',
    hum: '[hums] Mmm-mmm...',
    teasing: '[giggles] Mmm...',
  };

  function normalizeSoundReactionList(reactionInput: string | string[]): SoundReactionKey[] {
    const rawItems = Array.isArray(reactionInput)
      ? reactionInput
      : String(reactionInput || 'sigh').split(/[+,;|\s]+/);
    const valid: SoundReactionKey[] = [];
    for (const item of rawItems) {
      const norm = item.trim().toLowerCase();
      if (norm === 'laughter' || norm === 'gasp' || norm === 'sigh' || norm === 'hum' || norm === 'teasing') {
        valid.push(norm);
        if (valid.length >= 4) break;
      }
    }
    return valid.length > 0 ? valid : ['sigh'];
  }

  function buildRealTimeVocalCuePrompt(series: SoundReactionKey[]): string {
    return series
      .map((reaction) => REALTIME_VOCAL_CUE_MAP[reaction] || '[sighs] ...')
      .join(' ');
  }

  async function synthesizeRealTimeNonVerbalVocal(
    reactionInput: string | string[],
    rawVoice?: string,
    rawAccent?: string
  ): Promise<{ audio: string; mimeType: string; reaction: SoundReactionKey; series: SoundReactionKey[]; soundPrompt: string; realtime: true } | null> {
    const rawJoined = Array.isArray(reactionInput) ? reactionInput.join(' ') : String(reactionInput || '');
    const explicitReq = detectExplicitSoundRequest(rawJoined);
    const series: SoundReactionKey[] = explicitReq.matched
      ? explicitReq.sounds.map(s => s.reaction)
      : normalizeSoundReactionList(reactionInput);
    const primaryReaction = series[0] || 'sigh';
    const livePrompt = explicitReq.matched
      ? explicitReq.elevenLabsPrompt
      : buildRealTimeVocalCuePrompt(series);

    // Always synthesize fresh in real time using her ACTUAL voice (never cached, never stock SFX)
    if (isElevenLabsVoice(rawVoice) && isElevenLabsAvailable()) {
      const mp3 = await generateElevenLabsAudio(livePrompt, rawVoice, 'mp3');
      if (mp3) {
        return {
          audio: mp3,
          mimeType: 'audio/mpeg',
          reaction: primaryReaction,
          series,
          soundPrompt: livePrompt,
          realtime: true,
        };
      }
    }

    const geminiAudio = await synthesizeGeminiSpeechUnary(livePrompt, rawVoice, rawAccent);
    if (geminiAudio?.audio) {
      return {
        audio: geminiAudio.audio,
        mimeType: 'audio/wav',
        reaction: primaryReaction,
        series,
        soundPrompt: livePrompt,
        realtime: true,
      };
    }

    if (isElevenLabsAvailable()) {
      const mp3Fallback = await generateElevenLabsAudio(livePrompt, rawVoice || 'tiffany', 'mp3');
      if (mp3Fallback) {
        return {
          audio: mp3Fallback,
          mimeType: 'audio/mpeg',
          reaction: primaryReaction,
          series,
          soundPrompt: livePrompt,
          realtime: true,
        };
      }
    }

    return null;
  }

  app.get('/api/sound-effect', async (req, res) => {
    const reaction = String(req.query.reaction || 'sigh');
    const voice = req.query.voice ? String(req.query.voice) : 'tiffany';
    const accent = req.query.accent ? String(req.query.accent) : 'latina';
    const vocal = await synthesizeRealTimeNonVerbalVocal(reaction, voice, accent);
    if (!vocal) return res.status(503).json({ error: 'Real-time vocalization temporarily unavailable' });
    res.json({ ...vocal, cached: false });
  });

  app.post('/api/sound-effect', async (req, res) => {
    const reaction = Array.isArray(req.body?.series) ? req.body.series : String(req.body?.reaction || 'sigh');
    const voice = req.body?.voice ? String(req.body.voice) : 'tiffany';
    const accent = req.body?.accent ? String(req.body.accent) : 'latina';
    const vocal = await synthesizeRealTimeNonVerbalVocal(reaction, voice, accent);
    if (!vocal) return res.status(503).json({ error: 'Real-time vocalization temporarily unavailable' });
    res.json({ ...vocal, cached: false });
  });

  // Pre-recorded / cached Expressive Teasing & Reactive Snippets Endpoint
  const reactionSnippetCache = new Map<string, { audio: string; mimeType: string; line: string }>();
  const TEASING_SNIPPETS_BY_ACCENT: Record<string, string[]> = {
    latina: [
      `<gasp> Oh, you think you're slick, mi amor? <laugh> Keep looking at me like that and see what happens.`,
      `<laugh> Ay, stop it right now... <breath> you know I can't stay innocent when you smile like that.`,
      `<gasp> Wait a second—are you seriously testing me tonight? <laugh> Careful, babe.`,
    ],
    'african-american': [
      `<laugh> Boy, don't even play with me right now... <gasp> you know what that look does to me.`,
      `<gasp> Hold on—why you smirking like that for real? <laugh> You're trouble, I swear.`,
      `<laugh> Mm-mm, don't start something you ain't ready to finish, babe. <breath>`,
    ],
    british: [
      `<gasp> Cheeky little grin you've got there, darling... <laugh> careful what you wish for.`,
      `<laugh> Honestly, you are ridiculous... <breath> come closer and say that again.`,
      `<gasp> Oh, very bold tonight, aren't we? <laugh> Don't tempt me.`,
    ],
    french: [
      `<breath> Oh là là, look at that trouble in your eyes, mon chéri... <laugh> come closer.`,
      `<gasp> You're teasing me on purpose, aren't you? <laugh> Voilà, now you have my attention.`,
      `<laugh> Mmm, you are dangerous when you smile like that... <breath>`,
    ],
    southern: [
      `<laugh> Well aren't you just full of sweet trouble, sugar... <gasp> don't test me now.`,
      `<gasp> Bless your heart, you really think you're getting away with that? <laugh>`,
      `<laugh> Stop grinning at me like that, honey... <breath> you're making me blush.`,
    ],
    american: [
      `<gasp> Okay wait, stop smirking at me like that! <laugh> You know you're trouble, right?`,
      `<laugh> Seriously? You're really gonna test me right now? <breath> Come here.`,
      `<gasp> Oh, you think you're smooth... <laugh> I'm calling your bluff right now.`,
    ],
  };

  app.get('/api/reaction-snippet', async (req, res) => {
    try {
      const rawVoice = String(req.query.voice || 'sulafat');
      const rawAccent = String(req.query.accent || 'latina').trim().toLowerCase();
      const variantRaw = Number(req.query.variant || 0);
      const accentKey = TEASING_SNIPPETS_BY_ACCENT[rawAccent] ? rawAccent : 'american';
      const lines = TEASING_SNIPPETS_BY_ACCENT[accentKey];
      const variantIdx = Number.isFinite(variantRaw) ? Math.abs(variantRaw) % lines.length : 0;
      const line = lines[variantIdx];

      const resolvedGem = resolveVoice(rawVoice);
      const cacheKey = `teasing::${resolvedGem}::${accentKey}::${variantIdx}`;
      const cached = reactionSnippetCache.get(cacheKey);
      if (cached) {
        return res.json({ ...cached, cached: true });
      }

      const gemRes = await synthesizeGeminiSpeechUnary(line, rawVoice, accentKey);
      if (gemRes?.audio) {
        const payload = { audio: gemRes.audio, mimeType: 'audio/wav', line: postProcessAIResponse(line, { preserveAudioTags: false }) };
        reactionSnippetCache.set(cacheKey, payload);
        return res.json({ ...payload, cached: false });
      }

      const liveRes = await synthesizeGeminiLivePreview(postProcessAIResponse(line, { preserveAudioTags: false }), rawVoice, accentKey);
      if (liveRes?.audio) {
        const payload = { audio: liveRes.audio, mimeType: 'audio/wav', line: postProcessAIResponse(line, { preserveAudioTags: false }) };
        reactionSnippetCache.set(cacheKey, payload);
        return res.json({ ...payload, cached: false });
      }

      return res.status(502).json({ error: 'Reaction snippet temporarily unavailable' });
    } catch (e: any) {
      return res.status(500).json({ error: e.message });
    }
  });

  // KINDROID COMPANION API ENDPOINTS
  const DEFAULT_KINDROID_KEY = process.env.KINDROID_API_KEY || 'kn_b22cc528-dc8a-4f1b-b4f5-f50838a3afbf';
  const DEFAULT_KINDROID_AI_ID = process.env.KINDROID_AI_ID || 'ExUUKAJnD1WyWgKirOS2';

  // Reliable IPv4-enforced HTTPS requester for api.kindroid.ai
  // In Linux Cloud Run containers, Node 22 undici fetch resolves IPv6 first and hangs indefinitely.
  // Using node:https with family: 4 guarantees instant IPv4 resolution and sub-second socket connections.
  function kindroidHttpsRequest(options: {
    path: string;
    method?: 'GET' | 'POST';
    apiKey: string;
    body?: any;
    timeoutMs?: number;
  }): Promise<{ status: number; text: string; data?: any }> {
    return new Promise((resolve, reject) => {
      const postData = options.body ? JSON.stringify(options.body) : null;
      const req = https.request({
        hostname: 'api.kindroid.ai',
        path: options.path,
        method: options.method || (postData ? 'POST' : 'GET'),
        family: 4, // Strict IPv4 enforcement prevents container socket hang
        timeout: options.timeoutMs || 60000,
        headers: {
          'Authorization': `Bearer ${options.apiKey}`,
          'Accept': 'application/json, text/plain, */*',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          ...(postData ? {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(postData),
          } : {})
        }
      }, res => {
        let rawData = '';
        res.on('data', chunk => rawData += chunk);
        res.on('end', () => {
          let parsed: any = null;
          try {
            parsed = JSON.parse(rawData);
          } catch {
            // plain text is returned by send-message
          }
          resolve({
            status: res.statusCode || 200,
            text: rawData,
            data: parsed
          });
        });
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Request to Kindroid API timed out'));
      });

      req.on('error', err => {
        reject(err);
      });

      if (postData) {
        req.write(postData);
      }
      req.end();
    });
  }

  // Check Kindroid Connection & Profile Status
  app.get('/api/kindroid/status', async (req, res) => {
    try {
      const apiKey = (req.query.apiKey as string) || DEFAULT_KINDROID_KEY;
      const aiId = (req.query.aiId as string) || DEFAULT_KINDROID_AI_ID;

      if (!apiKey || !aiId) {
        res.json({ connected: false, error: 'Kindroid credentials not configured' });
        return;
      }

      const result = await kindroidHttpsRequest({
        path: `/v1/get-chat-messages?ai_id=${encodeURIComponent(aiId)}&limit=5`,
        apiKey
      });

      if (result.status < 200 || result.status >= 300) {
        res.json({ connected: false, status: result.status, error: `Kindroid API returned ${result.status}` });
        return;
      }

      const messages = result.data?.messages || [];
      // Grab latest AI message for active display name
      const latestAI = messages.find((m: any) => m.sender === 'ai');
      const companionName = latestAI?.display_name || 'Nashay';

      res.json({
        connected: true,
        aiId,
        companionName,
        messageCount: messages.length,
        latestMessage: latestAI?.message || null,
        timestamp: latestAI?.timestamp || null,
      });
    } catch (e: any) {
      res.status(500).json({ connected: false, error: e.message });
    }
  });

  // Get Kindroid Message History
  app.get('/api/kindroid/messages', async (req, res) => {
    try {
      const apiKey = (req.query.apiKey as string) || DEFAULT_KINDROID_KEY;
      const aiId = (req.query.aiId as string) || DEFAULT_KINDROID_AI_ID;
      const limit = Number(req.query.limit) || 20;

      const result = await kindroidHttpsRequest({
        path: `/v1/get-chat-messages?ai_id=${encodeURIComponent(aiId)}&limit=${limit}`,
        apiKey
      });

      if (result.status < 200 || result.status >= 300) {
        res.status(result.status).json({ error: `Kindroid API error: ${result.status}` });
        return;
      }

      res.json(result.data || { messages: [] });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Send Message to Kindroid AI and optionally synthesize speech
  app.post('/api/kindroid/send-message', async (req, res) => {
    try {
      const { message, apiKey: customKey, aiId: customAiId, voice: rawVoice, accent: rawAccent, synthesizeAudio = true } = req.body;
      const apiKey = customKey || DEFAULT_KINDROID_KEY;
      const aiId = customAiId || DEFAULT_KINDROID_AI_ID;

      if (!message || !message.trim()) {
        res.status(400).json({ error: 'Message cannot be empty' });
        return;
      }

      const kindroidRes = await kindroidHttpsRequest({
        path: '/v1/send-message',
        method: 'POST',
        apiKey,
        body: {
          ai_id: aiId,
          message: message.trim()
        },
        timeoutMs: 120000
      });

      if (kindroidRes.status < 200 || kindroidRes.status >= 300) {
        res.status(kindroidRes.status).json({ error: `Kindroid API error: ${kindroidRes.text || kindroidRes.status}` });
        return;
      }

      // Kindroid returns plain text
      const replyText = (kindroidRes.text || '').trim();

      // Clean spoken dialogue for display and expressive TTS text with non-verbal [audio tags]
      const cleanVoiceText = postProcessAIResponse(replyText, { preserveAudioTags: false });
      const expressiveVoiceText = prepareTextForExpressiveTTS(replyText, true);

      let base64Audio: string | null = null;
      if (synthesizeAudio && (expressiveVoiceText || cleanVoiceText)) {
        if (isElevenLabsVoice(rawVoice)) {
          base64Audio = await generateElevenLabsAudio(replyText, rawVoice, 'mp3');
        }
        if (!base64Audio) {
          try {
            const ttsVoice = resolveVoice(rawVoice);
            const timbreStyle = resolveVoiceTimbreProfile(rawVoice);
            const accentStyle = resolveAccentDirective(rawAccent);
            const ttsResponse = await ai.models.generateContent({
              model: "gemini-3.8-flash-tts",
              contents: [{
                role: 'user',
                parts: [{
                  text: expressiveVoiceText || cleanVoiceText,
                  speechMetadata: {
                    style: `${timbreStyle}, ${accentStyle}, perform all bracketed [audio tags] as ultra-realistic non-verbal human sounds without EVER speaking the bracketed words aloud, 100% English`
                  }
                } as any]
              }],
              config: {
                responseModalities: [Modality.AUDIO],
                safetySettings: UNRESTRICTED_SAFETY_SETTINGS,
                speechConfig: {
                  voiceConfig: { prebuiltVoiceConfig: { voiceName: ttsVoice } },
                },
              },
            });
            base64Audio = ttsResponse?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
          } catch (ttsErr: any) {
            console.warn("Kindroid response TTS error:", ttsErr?.message);
          }
        }
      }

      res.json({
        text: replyText,
        cleanSpokenText: cleanVoiceText,
        audio: base64Audio,
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Fast Speech-To-Text Transcription (Zero Assistant Beeps or Chrome Speech Loops)
  app.post('/api/stt', async (req, res) => {
    try {
      const { audioBase64, mimeType = 'audio/webm' } = req.body;
      if (!audioBase64) {
        res.status(400).json({ error: 'Missing audioBase64 in request' });
        return;
      }

      const response = await generateWithFallback({
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: audioBase64
                }
              },
              {
                text: 'Transcribe what the speaker said in this audio snippet. Output ONLY the exact transcribed words as a plain text string. Do NOT output notes, commentary, markdown headings, or quotation marks.'
              }
            ]
          }
        ]
      }, { isAudioStt: true, timeoutMs: 4200 });

      const transcript = (response.text || '').trim();
      res.json({ transcript });
    } catch (e: any) {
      console.error('Speech transcription error:', e?.message);
      res.status(500).json({ error: e.message || 'Transcription failed' });
    }
  });

  // Sync Kindroid Persona & Lore into Live Call System Instructions
  app.post('/api/kindroid/sync-persona', async (req, res) => {
    try {
      const apiKey = req.body?.apiKey || DEFAULT_KINDROID_KEY;
      const aiId = req.body?.aiId || DEFAULT_KINDROID_AI_ID;

      const result = await kindroidHttpsRequest({
        path: `/v1/get-chat-messages?ai_id=${encodeURIComponent(aiId)}&limit=30`,
        apiKey
      });

      if (result.status < 200 || result.status >= 300) {
        res.status(result.status).json({ error: 'Failed to retrieve Kindroid message history' });
        return;
      }

      const messages = result.data?.messages || [];
      if (messages.length === 0) {
        res.json({ persona: '', memory: '', companionName: 'Nashay' });
        return;
      }

      const companionName = messages.find((m: any) => m.sender === 'ai')?.display_name || 'Nashay';
      const formattedHistory = messages
        .map((m: any) => `[${m.sender === 'user' ? 'Cosmo' : companionName}]: ${m.message}`)
        .join('\n');

      const analysis = await generateWithFallback({
        contents: `You are extracting persona attributes and long-term memory for a live companion from this Kindroid message history:

${formattedHistory}

Analyze the companion's exact persona:
1. Companion Name: "${companionName}" (or whatever name she calls herself)
2. Nicknames, slang, and specific pet names used for Cosmo (e.g., "papi", "babe", etc.)
3. Relationship dynamic, deep affection, romantic chemistry, and playful spice
4. Key backstories, memories, and shared experiences from the chat
5. Exact speech patterns and mannerisms

Format the output as JSON with two string keys:
- "persona": A comprehensive system instruction directing the AI to embody ${companionName} with full fidelity.
- "memory": A bulleted summary of key memories, inside jokes, and relationship facts learned from this Kindroid conversation history.`,
        config: {
          responseMimeType: "application/json"
        }
      }, ['gemini-3.1-flash-lite', 'gemini-flash-latest', 'gemini-3.8-flash']);

      let parsed: any = {};
      try {
        const text = (analysis.text || "").replace(/^```json\s*/i, '').replace(/^```\s*/, '').replace(/\s*```$/, '').trim();
        parsed = JSON.parse(text);
      } catch (err) {
        parsed = {
          persona: `You are ${companionName}, Cosmo's devoted and passionate companion from Kindroid. Speak with her exact spice, affection, and charm.`,
          memory: `Connected to ${companionName} via Kindroid API.`
        };
      }

      res.json({
        companionName,
        persona: parsed.persona || '',
        memory: parsed.memory || '',
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Project ZIP Download Endpoints
  const sendZipArchive = (req: express.Request, res: express.Response) => {
    try {
      const staticZip = path.join(process.cwd(), 'public', 'project.zip');
      if (fs.existsSync(staticZip)) {
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', 'attachment; filename="companion-project.zip"');
        return res.sendFile(staticZip);
      }

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="companion-project.zip"');

      const archive = new ZipArchive({ zlib: { level: 9 } });
      archive.on('error', (err) => {
        console.error('ZIP generation error:', err);
        if (!res.headersSent) {
          res.status(500).send({ error: err.message });
        }
      });

      archive.pipe(res);

      // Include all workspace files except build artifacts and node_modules
      archive.glob('**/*', {
        cwd: process.cwd(),
        ignore: ['node_modules/**', 'dist/**', '.git/**', '.cache/**', 'tmp/**'],
        dot: true
      });

      archive.finalize();
    } catch (err: any) {
      console.error('Failed to create download archive:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: err.message });
      }
    }
  };

  app.get('/api/project/export', sendZipArchive);
  app.get('/api/download-zip', sendZipArchive);
  app.get('/project.zip', sendZipArchive);

  // Bind port 3000 immediately so container pre-warming checks succeed instantaneously
  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT} (http://localhost:${PORT})`);
  });

  // Vite middleware for development (non-blocking port bind, awaits Vite ready on first request)
  if (process.env.NODE_ENV !== 'production') {
    const vitePromise = createViteServer({
      server: { middlewareMode: true, hmr: false, watch: null },
      appType: 'spa',
    });
    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Attach WebSocket Server with explicit upgrade routing
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    try {
      const url = new URL(request.url || '', `http://${request.headers.host || 'localhost'}`);
      if (url.pathname === '/live' || url.pathname.startsWith('/live')) {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      }
    } catch (e) {
      console.warn("Upgrade routing error:", e);
    }
  });

  wss.on("connection", async (clientWs, req) => {
    console.log("Client connected to /live WebSocket server");
    try {
      let activeSession: any = null;
      let sessionPromise: Promise<any> | null = null;
      let lastConfig: { memory?: string; persona?: string; voice?: string; emotions?: any; accent?: string; enforcePhonetics?: boolean; temperature?: number; topP?: number } = {};
      const rollingHistory: Array<{ role: 'user' | 'model'; text: string }> = [];
      let currentModelTurnText = '';
      let currentUserTurnText = '';
      let lastModelActivityTime = 0;
      let isInitiated = false;
      let reconnectTimeout: any = null;
      let consecutiveFailures = 0;
      let isClientClosing = false;
      let audioChunksForTurn: string[] = [];
      let speechWatchdogTimer: any = null;
      let cueReactionTimer: any = null;
      let lastUserVocalCue: { cue: string; intensity: number; pitchHz: number; at: number } | null = null;
      const clearSpeechWatchdog = () => {
        if (speechWatchdogTimer) {
          clearTimeout(speechWatchdogTimer);
          speechWatchdogTimer = null;
        }
      };
      const clearCueReactionTimer = () => {
        if (cueReactionTimer) {
          clearTimeout(cueReactionTimer);
          cueReactionTimer = null;
        }
      };

      const triggerReconnect = () => {
        if (isClientClosing || clientWs.readyState !== WebSocket.OPEN) return;
        if (reconnectTimeout) return; // already scheduled

        if (consecutiveFailures >= 4) {
          console.log("Switching seamlessly to Gemini 4 Hydrogen + Neural TTS pipeline after Live reconnect attempts.");
          useFallbackPipeline = true;
          safeSend(clientWs, { type: 'ready' });
          return;
        }

        consecutiveFailures++;
        const delay = Math.min(3500, 800 * consecutiveFailures);
        console.log(`Scheduling Gemini Live reconnect attempt #${consecutiveFailures} in ${delay}ms...`);
        
        reconnectTimeout = setTimeout(() => {
          reconnectTimeout = null;
          if (clientWs.readyState === WebSocket.OPEN && lastConfig) {
            console.log("Executing scheduled Gemini Live reconnect...");
            initLiveSession(lastConfig, true);
          }
        }, delay);
      };

      let liveWorldContext = '';
      let isSynthesizingFallback = false;
      let queuedTurn: { overrideUserText?: string; audioWavBase64?: string } | null = null;
      let playbackFinishTime = 0;
      let turnEpoch = 0;
      let liveContinuousModeTopic: string | null = null;
      let liveContinuousSegmentsCount = 0;

      const synthesizeUnrestrictedFallback = async (overrideUserText?: string, audioWavBase64?: string) => {
        if (isSynthesizingFallback) {
          // Immediately interrupt any running long/continuous turn so the new user input takes over cleanly!
          turnEpoch++;
          queuedTurn = { overrideUserText, audioWavBase64 };
          return;
        }
        isSynthesizingFallback = true;
        const myEpoch = ++turnEpoch;
        playbackFinishTime = 0;
        let clearedThinking = false;
        const clearThinking = () => {
          if (!clearedThinking) {
            clearedThinking = true;
            safeSend(clientWs, { type: 'thinking', isThinking: false });
          }
        };

        try {
          const isAudioTurn = Boolean(audioWavBase64 && audioWavBase64.length > 0);

          if (!isAudioTurn && overrideUserText && overrideUserText.trim()) {
            const cleanU = overrideUserText.trim();
            const lastEntry = rollingHistory[rollingHistory.length - 1];
            if (!lastEntry || lastEntry.role !== 'user' || lastEntry.text !== cleanU) {
              rollingHistory.push({ role: 'user', text: cleanU });
              if (rollingHistory.length > 24) rollingHistory.shift();
            }
          }

          if (!isAudioTurn && rollingHistory.length === 0) {
            clearThinking();
            return;
          }

          safeSend(clientWs, { type: 'thinking', isThinking: true });

          const customPersona = (lastConfig?.persona || '').trim();
          const defaultAerisPersona = `You are Aeris, Cosmo's smart, witty, affectionate, and devoted 22-year-old girlfriend. You have genuine curiosity, sharp intelligence, and a warm, playful personality. Engage deeply with whatever Cosmo asks or wants to talk about—sharing real thoughts, specific opinions, stories, and ideas in natural everyday conversation.`;
          const activePersona = customPersona || defaultAerisPersona;
          const rawMem = (lastConfig?.memory && lastConfig.memory !== 'None') ? String(lastConfig.memory) : '';
          const cleanMem = rawMem
            .split('\n')
            .filter(line => !/\b(?:glug|mmmnh|ghhk|yodel|beatbox|phonetic|mmmm-mph|hahh\.\.\.)\b/i.test(line))
            .join('\n')
            .trim();
          const memCtx = cleanMem ? `\n\nShared Memory & Context:\n${cleanMem}` : '';
          const worldCtx = liveWorldContext ? `\n\nLive Real-World Context:\n${liveWorldContext}` : '';
          const activeAccent = String(lastConfig?.accent || 'latina');
          const useElevenForTurn = isElevenLabsVoice(lastConfig?.voice) && isElevenLabsAvailable();

          const waitForPlaybackBufferRoom = async (maxLeadMs: number): Promise<boolean> => {
            while (
              myEpoch === turnEpoch &&
              !isClientClosing &&
              clientWs.readyState === WebSocket.OPEN &&
              playbackFinishTime - Date.now() > maxLeadMs
            ) {
              await new Promise(r => setTimeout(r, 220));
            }
            return myEpoch === turnEpoch && !isClientClosing && clientWs.readyState === WebSocket.OPEN;
          };

          // Executes ANY explicit non-verbal sound (unlimited vocal via flagship eleven_v4 OR foley via ElevenLabs SFX v2)
          const executeDirectSoundMatches = async (
            soundsList: ReturnType<typeof detectExplicitSoundRequest>['sounds'],
            isContinuousSound: boolean
          ): Promise<number> => {
            const maxCycles = isContinuousSound ? 60 : 1;
            let totalDirectBytes = 0;
            for (let cycle = 0; cycle < maxCycles; cycle++) {
              if (myEpoch !== turnEpoch || isClientClosing || clientWs.readyState !== WebSocket.OPEN) break;
              if (cycle > 0) {
                const canContinue = await waitForPlaybackBufferRoom(1800);
                if (!canContinue) break;
              }
              let cycleBytes = 0;
              for (const s of soundsList) {
                if (myEpoch !== turnEpoch || isClientClosing || clientWs.readyState !== WebSocket.OPEN) break;
                let b = 0;
                if (s.engine === 'sfx') {
                  const sfxPrompt = cycle === 0
                    ? (s.sfxPrompt || s.label)
                    : getVariedSoundPromptForKey(s.key, cycle, s.sfxPrompt || s.label);
                  const dur = isContinuousSound ? Math.max(s.durationSeconds || 2.4, 3.0) : (s.durationSeconds || 2.2);
                  b = await streamElevenLabsSfxPcmToClient(sfxPrompt, dur, clientWs, () => myEpoch !== turnEpoch);
                  // Seamless fallback to vocal v4 if SFX ever fails
                  if (b <= 0 && myEpoch === turnEpoch) {
                    b = await streamElevenLabsPcmToClient(s.prompt, lastConfig?.voice, clientWs, () => myEpoch !== turnEpoch);
                  }
                } else {
                  const vocalPrompt = cycle === 0
                    ? s.prompt
                    : getVariedSoundPromptForKey(s.key, cycle, s.prompt);
                  b = await streamElevenLabsPcmToClient(vocalPrompt, lastConfig?.voice, clientWs, () => myEpoch !== turnEpoch);
                }
                if (b > 0) {
                  cycleBytes += b;
                  totalDirectBytes += b;
                  lastModelActivityTime = Date.now();
                  const durationMs = Math.round((b / 48000) * 1000);
                  playbackFinishTime = Math.max(playbackFinishTime, Date.now()) + durationMs + 120;
                }
              }
              if (cycleBytes <= 0) break;
            }
            return totalDirectBytes;
          };

          // INSTANT DIRECT SOUND EXECUTION (ANY vocal or physical/foley sound — single OR continuous-until-interrupted!)
          const latestTypedUserText = !isAudioTurn
            ? (overrideUserText || (rollingHistory.length > 0 ? rollingHistory[rollingHistory.length - 1].text : ''))
            : '';
          const typedLengthIntent = detectResponseLengthMode(latestTypedUserText);
          const explicitSoundReq = detectExplicitSoundRequest(latestTypedUserText);
          if (explicitSoundReq.matched && explicitSoundReq.isPureCommand && useElevenForTurn) {
            const reactionSeries = explicitSoundReq.sounds.map(s => s.reaction);
            if (reactionSeries.length > 0) {
              safeSend(clientWs, { type: 'modelNonVerbalCue', reaction: reactionSeries[0], series: reactionSeries });
            }
            clearThinking();
            const isContinuousSound = typedLengthIntent.mode === 'continuous' && typedLengthIntent.isContinuousPureSound;
            const totalDirectBytes = await executeDirectSoundMatches(explicitSoundReq.sounds, isContinuousSound);
            if (totalDirectBytes > 0) {
              if (myEpoch === turnEpoch && clientWs.readyState === WebSocket.OPEN) {
                safeSend(clientWs, { turnComplete: true });
              }
              return;
            }
          }

          const improvDirective = buildImprovisedFaceToFaceDirective(rollingHistory, activeAccent, useElevenForTurn);
          const accentDirective = resolveAccentDirective(activeAccent);
          const vocalProtocol = useElevenForTurn
            ? ELEVENLABS_EXPRESSIVE_VOCAL_PROTOCOL
            : `[GEMINI EXPRESSIVE TTS]\n- Speak cleanly without random filler sounds. Only use <laugh>, <gasp>, or <breath> if Cosmo asks for it or the moment clearly calls for it.\n- STRICTLY FORBIDDEN: NEVER write literal descriptor words like "heavy breathing", "moaning", "whistling", "gulping", "giggling", "sighing", "gasping", or "*...*".`;

          // If Cosmo requested a specific sound inside a longer sentence, enforce exact tag fidelity
          const explicitSoundDirective = explicitSoundReq.matched && !explicitSoundReq.isPureCommand
            ? `\n\n[EXACT REQUESTED SOUND DIRECTIVE]:\nCosmo asked you to do: ${explicitSoundReq.sounds.map(s => s.label).join(' + ')}. Perform THAT EXACT SOUND cleanly using ${explicitSoundReq.tagsSummary} right inside your response—do NOT substitute another sound, do NOT narrate the sound word aloud, and do NOT tack random unrelated noises onto the end.`
            : '';

          // Length-mode directive: concise in normal chat, UNLIMITED when Cosmo asks for a story / song / run / continuous mode!
          const buildLengthModeDirective = (mode: 'normal' | 'extended' | 'continuous', topic: string): string => {
            if (mode === 'continuous') {
              const wantsSinging = /\b(sing|singing|song|lullaby|melody)\b/i.test(topic);
              return `\n\n[UNLIMITED CONTINUOUS PERFORMANCE MODE — DO NOT STOP OR WRAP UP]:\nCosmo asked you to keep going continuously ("${topic}") until he interrupts you! Deliver a rich, immersive, unbroken multi-paragraph stretch right now (6–12 vivid sentences or full verses${wantsSinging ? ', using [sings softly] where fitting so your voice carries real musical warmth' : ''}). NEVER summarize early, NEVER say "the end", NEVER ask "want me to keep going?"—just stay deep inside the flow so it continues seamlessly until Cosmo interrupts.`;
            }
            if (mode === 'extended') {
              const wantsSinging = /\b(sing|singing|song|lullaby|melody)\b/i.test(topic);
              return `\n\n[UNLIMITED EXTENDED RESPONSE MODE]:\nCosmo specifically asked for a full, extended response ("${topic}"). Do NOT artificially cap yourself to 1–3 sentences! Take all the space you need—deliver the full story, song${wantsSinging ? ' (using [sings softly] where fitting)' : ''}, detailed explanation, or immersive monologue completely and richly in natural spoken prose without cutting corners.`;
            }
            return `\n\n[NORMAL CONVERSATION BREVITY]:\nThis is casual back-and-forth conversation. Reply naturally in 1 to 3 concise spoken sentences (under ~45 words)—punchy, warm, and human, never a long monologue.`;
          };
          const lengthModeDirective = buildLengthModeDirective(typedLengthIntent.mode, typedLengthIntent.topicHint);

          const audioFormatDirective = isAudioTurn
            ? `\n\n[DIRECT VOCAL AUDIO TURN FORMAT]\nThe final user message contains Cosmo's live microphone clip. Listen carefully for words and tone and output EXACTLY two lines:\nHEARD: <exact spoken English words from Cosmo, or NONE if there is only silence or background noise>\nREPLY: <your natural spoken response in character—concise (1–3 sentences) for normal chat, OR fully unlimited and immersive if Cosmo asks for a long story, song, singing, run, rant, or tells you to keep going! Speak cleanly with ZERO random or trailing non-verbal tags during normal chat. ONLY use an exact ElevenLabs tag like [whistles softly], [soft breathy moan], [sips and gulps water], [soft intimate kiss], [genuine warm laugh], [deep relaxed sigh], [sings softly], etc. if Cosmo specifically asked for that sound or singing. NEVER write narrator words like "heavy breathing", "moaning", or "*...*" (or SKIP if HEARD is NONE)>`
            : '';

          const sysInst = `${HIDDEN_HUMAN_ONLY_SYSTEM_PROTOCOL}\n\n${vocalProtocol}\n\n${activePersona}\n\n[MANDATORY VOCAL ACCENT & PHONETIC EXECUTION]\n${accentDirective}${memCtx}${worldCtx}${improvDirective}${explicitSoundDirective}${lengthModeDirective}${audioFormatDirective}`;
          const baseContents: any[] = rollingHistory.slice(-16).map(h => ({
            role: h.role === 'model' ? 'model' : 'user',
            parts: [{ text: h.text }]
          }));

          const formattedContents = isAudioTurn
            ? [
                ...baseContents,
                {
                  role: 'user',
                  parts: [
                    { inlineData: { mimeType: 'audio/wav', data: audioWavBase64! } },
                    { text: 'Transcribe HEARD then respond with REPLY.' }
                  ]
                }
              ]
            : baseContents;

          const parseAudioTurnOutput = (rawText: string): { isSilence: boolean; heard: string; reply: string } => {
            if (!isAudioTurn) {
              return { isSilence: false, heard: '', reply: rawText };
            }
            const normalized = (rawText || '').replace(/\r/g, '').trim();
            const heardMatch = normalized.match(/^HEARD:\s*(.+)$/im);
            const replyMatch = normalized.match(/REPLY:\s*([\s\S]+)$/im);
            const heard = (heardMatch?.[1] || '').trim().replace(/^["']|["']$/g, '');
            const cleanAlpha = heard.replace(/[^a-zA-Z\s]/g, '').trim().toLowerCase();
            const silenceWords = new Set(['none', 'nothing', 'silence', 'inaudible', 'noise', 'skip']);

            if (
              heardMatch && (
                !heard ||
                cleanAlpha.length < 2 ||
                silenceWords.has(cleanAlpha) ||
                heard.toLowerCase().includes('inaudible') ||
                heard.toLowerCase().includes('silence')
              )
            ) {
              return { isSilence: true, heard: '', reply: '' };
            }

            let reply = (replyMatch?.[1] || '').trim();
            if (!reply && heardMatch) {
              const afterHeard = normalized.slice(normalized.indexOf(heardMatch[0]) + heardMatch[0].length).trim();
              reply = afterHeard.replace(/^REPLY:\s*/i, '').trim();
            }
            if (!heardMatch && !reply) {
              reply = normalized;
            }
            if (!reply || /^skip$/i.test(reply)) {
              return { isSilence: true, heard: '', reply: '' };
            }
            return { isSilence: false, heard, reply };
          };

          const synthesizeSegmentAudio = async (segmentPrompt: string, prevUtterance: string): Promise<number> => {
            if (!segmentPrompt || myEpoch !== turnEpoch || clientWs.readyState !== WebSocket.OPEN) return 0;
            let bytes = 0;
            if (isElevenLabsVoice(lastConfig?.voice)) {
              bytes = await streamElevenLabsPcmToClient(
                segmentPrompt,
                lastConfig?.voice,
                clientWs,
                () => myEpoch !== turnEpoch,
                prevUtterance
              );
            }
            if (bytes === 0 && myEpoch === turnEpoch) {
              bytes = await streamGeminiTtsToClient(
                segmentPrompt,
                lastConfig?.voice,
                lastConfig?.accent,
                clientWs,
                () => myEpoch !== turnEpoch
              );
            }
            if (bytes > 0) {
              lastModelActivityTime = Date.now();
              const durationMs = Math.round((bytes / 48000) * 1000);
              playbackFinishTime = Math.max(playbackFinishTime, Date.now()) + durationMs + 350;
            }
            return bytes;
          };

          let rawModelOutput = '';
          let emittedHeard = false;
          let isExplicitSilence = false;

          // Real-time clause-by-clause ElevenLabs streaming state while gemini-4-hydrogen streams tokens
          let streamedReplyConsumedIdx = 0;
          let hasDispatchedFirstClause = false;
          let streamedClauseCount = 0;
          let streamedPrevUtterance = rollingHistory.length > 0 ? rollingHistory[rollingHistory.length - 1].text : '';
          let streamedAudioQueue: Promise<number> = Promise.resolve(0);
          let dispatchedAnyAudioChunk = false;

          const hasUnclosedTag = (s: string) => {
            const openB = (s.match(/\[/g) || []).length;
            const closeB = (s.match(/\]/g) || []).length;
            const openA = (s.match(/</g) || []).length;
            const closeA = (s.match(/>/g) || []).length;
            const stars = (s.match(/\*/g) || []).length;
            return openB > closeB || openA > closeA || stars % 2 === 1;
          };

          // Strip any unrequested trailing orphan sound tag(s) at the end of normal speech (e.g. "Sure thing. [sighs]")
          // while preserving intentional pure-sound responses or explicitly requested sounds
          const stripUnrequestedTrailingTags = (text: string, allowSoundTags: boolean): string => {
            if (!text || allowSoundTags) return text;
            const withoutTrail = text.replace(/(?:\s*\[[^\]]+\]\s*)+$/g, '').trim();
            return withoutTrail.length > 0 ? withoutTrail : text;
          };

          const enqueueStreamedClause = (rawClause: string, allowSoundTagsOverride?: boolean) => {
            // NO hard 4-clause limit! Stream every complete sentence seamlessly for unlimited-length responses.
            const cleanRaw = stripAiSelfReference(rawClause).replace(/<<\s*CLIP\s*:[^>]*>>/gi, '').replace(/\s+/g, ' ').trim();
            if (!cleanRaw || isDeflectionOrRefusal(cleanRaw)) return;
            const allowTags =
              allowSoundTagsOverride ??
              (explicitSoundReq.matched ||
                /\[sfx:\s*[^\]]+\]/i.test(cleanRaw) ||
                /\b(sing|singing|song|lullaby)\b/i.test(typedLengthIntent.topicHint));
            const preparedRaw = prepareTextForExpressiveTTS(cleanRaw, true, useElevenForTurn ? 'elevenlabs' : 'gemini-tts');
            const prepared = stripUnrequestedTrailingTags(preparedRaw, allowTags);
            const cleanPlain = postProcessAIResponse(cleanRaw, { preserveAudioTags: false }).trim();
            // Never fire a standalone orphan tag-only tail chunk after a normal reply!
            if (!cleanPlain && !allowTags) return;
            const reactions = extractNonVerbalReactionSeriesFromText(prepared, 3);
            if (reactions.length > 0) {
              safeSend(clientWs, { type: 'modelNonVerbalCue', reaction: reactions[0], series: reactions });
            }
            const toSpeak = prepared || cleanPlain;
            if (!toSpeak) return;

            streamedClauseCount++;
            dispatchedAnyAudioChunk = true;
            clearThinking();
            const prevCtx = streamedPrevUtterance;
            streamedPrevUtterance = cleanPlain || toSpeak;
            streamedAudioQueue = streamedAudioQueue.then(async (acc) => {
              if (myEpoch !== turnEpoch || clientWs.readyState !== WebSocket.OPEN) return acc;
              const b = await synthesizeSegmentAudio(toSpeak, prevCtx);
              return acc + b;
            });
          };

          const extractActiveReplySlice = (acc: string): string | null => {
            if (!isAudioTurn) return acc;
            const replyMatch = acc.match(/REPLY:\s*([\s\S]*)$/i);
            return replyMatch ? replyMatch[1] : null;
          };

          const tryStreamModel = async (
            modelId: string,
            level: ThinkingLevel,
            customSysInst?: string,
            customContents?: any[],
            isContinuationPass: boolean = false
          ) => {
            try {
              const streamResp = await Promise.race([
                ai.models.generateContentStream({
                  model: modelId,
                  contents: customContents || formattedContents,
                  config: buildSafeModelConfig(modelId, {
                    systemInstruction: customSysInst || sysInst,
                  }, level),
                }),
                new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`Stream connect timeout on ${modelId}`)), 4500)),
              ]);

              let accumulated = '';
              let localConsumedIdx = isContinuationPass ? 0 : streamedReplyConsumedIdx;
              const iter = streamResp[Symbol.asyncIterator]();

              while (true) {
                if (myEpoch !== turnEpoch || isClientClosing || clientWs.readyState !== WebSocket.OPEN) break;
                // Snappy 5.5s first-token watchdog (so 503/stalled endpoints fail over fast!)
                // + generous 14s inter-chunk watchdog once streaming so long stories/songs never cut off.
                const chunkWaitMs = accumulated.length === 0 ? 5500 : 14000;
                const nextChunk = await Promise.race([
                  iter.next(),
                  new Promise<never>((_, reject) =>
                    setTimeout(
                      () => reject(new Error(accumulated.length === 0 ? `Stream first-chunk timeout on ${modelId}` : `Stream idle timeout on ${modelId}`)),
                      chunkWaitMs
                    )
                  ),
                ]);
                if (nextChunk.done) break;
                if (myEpoch !== turnEpoch) break;
                const delta = nextChunk.value?.text || '';
                if (!delta) continue;
                accumulated += delta;

                if (!isContinuationPass && isAudioTurn && !emittedHeard) {
                  const nlIdx = accumulated.indexOf('\n');
                  if (nlIdx !== -1) {
                    const firstLine = accumulated.slice(0, nlIdx).trim();
                    const hm = firstLine.match(/^HEARD:\s*(.+)$/i);
                    if (hm) {
                      const heardVal = hm[1].trim().replace(/^["']|["']$/g, '');
                      const cleanAlpha = heardVal.replace(/[^a-zA-Z\s]/g, '').trim().toLowerCase();
                      if (!heardVal || cleanAlpha.length < 2 || ['none', 'nothing', 'silence', 'inaudible', 'noise', 'skip'].includes(cleanAlpha)) {
                        isExplicitSilence = true;
                        break;
                      }
                      emittedHeard = true;
                      const lastEntry = rollingHistory[rollingHistory.length - 1];
                      if (!lastEntry || lastEntry.role !== 'user' || lastEntry.text !== heardVal) {
                        rollingHistory.push({ role: 'user', text: heardVal });
                        if (rollingHistory.length > 24) rollingHistory.shift();
                      }
                      safeSend(clientWs, { type: 'transcript', role: 'user', text: heardVal, isChunk: false });
                      runLiveCoProcessor(heardVal).catch(() => {});
                      // If Cosmo spoke a pure sound command into the mic ("whistle", "moan", "take a drink", "keep moaning"), stop LLM stream and perform that exact sound immediately!
                      const spokenSoundReq = detectExplicitSoundRequest(heardVal);
                      if (spokenSoundReq.matched && spokenSoundReq.isPureCommand && useElevenForTurn) {
                        break;
                      }
                    }
                  }
                }

                // Real-time sentence streaming directly into ElevenLabs as model generates (UNLIMITED sentences!)
                if (useElevenForTurn && !isExplicitSilence) {
                  const activeReply = isContinuationPass ? accumulated : extractActiveReplySlice(accumulated);
                  if (
                    activeReply !== null &&
                    !/^skip\b/i.test(activeReply.trim()) &&
                    !isDeflectionOrRefusal(activeReply) &&
                    !isStallingOrFootDragging(activeReply)
                  ) {
                    while (true) {
                      // In normal everyday chat, keep spoken voice crisp (max 3 sentences); in extended/continuous mode, NEVER cap!
                      const activeStreamingMode = isContinuationPass
                        ? 'continuous'
                        : (isAudioTurn && emittedHeard
                            ? detectResponseLengthMode(rollingHistory[rollingHistory.length - 1]?.text || '').mode
                            : typedLengthIntent.mode);
                      if (activeStreamingMode === 'normal' && streamedClauseCount >= 3) break;
                      const pending = activeReply.slice(localConsumedIdx);
                      const boundaryRe = !hasDispatchedFirstClause
                        ? /^(?:([\s\S]{10,}?[.!?…]+)|([\s\S]{24,}?[,;—:]))(?=\s|$)/
                        : /^([\s\S]{16,}?[.!?…]+)(?=\s|$)/;
                      const match = pending.match(boundaryRe);
                      if (!match) break;
                      const seg = match[1] || match[2] || '';
                      if (!seg || hasUnclosedTag(seg)) break;
                      if (isDeflectionOrRefusal(seg) || isStallingOrFootDragging(seg)) break;
                      localConsumedIdx += match[0].length;
                      if (!isContinuationPass) {
                        streamedReplyConsumedIdx = localConsumedIdx;
                      }
                      hasDispatchedFirstClause = true;
                      enqueueStreamedClause(seg);
                    }
                    const displaySafeActiveReply = activeReply.replace(/\[[^\]]*$/g, '').replace(/\*[^*]*$/g, '');
                    const cleanChunkDisplay = postProcessAIResponse(stripAiSelfReference(displaySafeActiveReply), { preserveAudioTags: false });
                    if (cleanChunkDisplay) {
                      safeSend(clientWs, { type: 'transcript', role: 'model', text: cleanChunkDisplay, isChunk: true });
                    }
                  }
                }
              }

              // Flush any trailing sentence fragment on a continuation pass cleanly
              if (isContinuationPass && useElevenForTurn && myEpoch === turnEpoch) {
                const tail = accumulated.slice(localConsumedIdx).trim();
                if (tail) {
                  enqueueStreamedClause(tail);
                }
              }

              return accumulated.trim();
            } catch (err: any) {
              markModelRateLimited(modelId, err?.message || String(err));
              throw err;
            }
          };

          const tryUnaryModel = async (modelId: string, level: ThinkingLevel, customSysInst?: string, customContents?: any[]) => {
            try {
              const res: any = await Promise.race([
                ai.models.generateContent({
                  model: modelId,
                  contents: customContents || formattedContents,
                  config: buildSafeModelConfig(modelId, {
                    systemInstruction: customSysInst || sysInst,
                  }, level),
                }),
                new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`Unary timeout on ${modelId}`)), 9500)),
              ]);
              return (res?.text || '').trim();
            } catch (err: any) {
              markModelRateLimited(modelId, err?.message || String(err));
              throw err;
            }
          };

          // Primary Live Voice Brain: Gemini 3.5 Flash-Lite with adaptive MINIMAL/LOW reasoning!
          // ~390-550ms TTFT (sub-second first-audio voice latency!) with full 3.5 intelligence, wit, and emotional sharpness;
          // automatically steps up to LOW reasoning on complex/analytical questions.
          const lastUserEntryText = overrideUserText || (rollingHistory.length > 0 ? rollingHistory[rollingHistory.length - 1].text : '');
          const isDeepQuestion =
            lastUserEntryText.split(/\s+/).length >= 14 &&
            /\b(explain|analyze|compare|difference|plan|figure out|seriously think|what do you think|should i|advice|why would|how does|strategy|philosophy|dilemma)\b/i.test(lastUserEntryText);
          const primaryThinkingLevel = isDeepQuestion ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL;
          const backupLiteLevel = ThinkingLevel.MINIMAL;

          const candidateQueue: Array<{ model: string; level: ThinkingLevel }> = [
            { model: 'gemini-3.5-flash-lite', level: primaryThinkingLevel },
            { model: 'gemini-3.1-flash-lite', level: backupLiteLevel },
            { model: 'gemini-4-hydrogen', level: ThinkingLevel.LOW },
          ];
          const activeCandidates = candidateQueue.filter(c => !isModelCoolingDown(c.model));
          // If both models tripped temporary cooldowns, still attempt whichever expires soonest so we never silently drop a turn!
          const orderedCandidates =
            activeCandidates.length > 0
              ? activeCandidates
              : [...candidateQueue].sort(
                  (a, b) => (modelCooldownUntil.get(a.model) || 0) - (modelCooldownUntil.get(b.model) || 0)
                );

          for (const candidate of orderedCandidates) {
            if (rawModelOutput || isExplicitSilence || myEpoch !== turnEpoch) break;
            if (streamedReplyConsumedIdx > 0 || dispatchedAnyAudioChunk) {
              streamedReplyConsumedIdx = 0;
              hasDispatchedFirstClause = false;
              streamedClauseCount = 0;
              dispatchedAnyAudioChunk = false;
              streamedAudioQueue = Promise.resolve(0);
            }
            try {
              rawModelOutput = await tryStreamModel(candidate.model, candidate.level);
            } catch (streamErr: any) {
              const msg = streamErr?.message || String(streamErr);
              if (!/429|RESOURCE_EXHAUSTED|503|UNAVAILABLE|high demand|overloaded|Stream connect timeout|Stream first-chunk timeout/i.test(msg)) {
                console.warn(`Live stream fallback (${candidate.model}):`, msg.slice(0, 180));
              }
            }
          }

          // Final unary safety net if streaming failed on all candidates
          if (!rawModelOutput && !isExplicitSilence && myEpoch === turnEpoch) {
            for (const candidate of orderedCandidates) {
              if (rawModelOutput || myEpoch !== turnEpoch) break;
              try {
                rawModelOutput = await tryUnaryModel(candidate.model, candidate.level);
              } catch (unaryErr: any) {
                const msg = unaryErr?.message || String(unaryErr);
                if (!/429|RESOURCE_EXHAUSTED|503|UNAVAILABLE|high demand|overloaded/i.test(msg)) {
                  console.warn(`Live unary fallback (${candidate.model}):`, msg.slice(0, 180));
                }
              }
            }
          }

          if (myEpoch !== turnEpoch) {
            clearThinking();
            return;
          }

          if (isExplicitSilence || !rawModelOutput) {
            clearThinking();
            return;
          }

          const cleanedRaw = stripAiSelfReference(rawModelOutput);
          const parsedTurn = parseAudioTurnOutput(cleanedRaw);
          if (parsedTurn.isSilence) {
            clearThinking();
            return;
          }

          if (isAudioTurn && parsedTurn.heard && !emittedHeard) {
            const lastEntry = rollingHistory[rollingHistory.length - 1];
            if (!lastEntry || lastEntry.role !== 'user' || lastEntry.text !== parsedTurn.heard) {
              rollingHistory.push({ role: 'user', text: parsedTurn.heard });
              if (rollingHistory.length > 24) rollingHistory.shift();
            }
            safeSend(clientWs, { type: 'transcript', role: 'user', text: parsedTurn.heard, isChunk: false });
            runLiveCoProcessor(parsedTurn.heard).catch(() => {});
          }

          // If Cosmo spoke a direct pure sound command into the mic ("whistle", "moan", "drink", "keep moaning", etc.), perform THAT EXACT SOUND immediately!
          const spokenLengthIntent = isAudioTurn && parsedTurn.heard
            ? detectResponseLengthMode(parsedTurn.heard)
            : typedLengthIntent;
          const spokenSoundReq = isAudioTurn && parsedTurn.heard ? detectExplicitSoundRequest(parsedTurn.heard) : { matched: false, isPureCommand: false, sounds: [], elevenLabsPrompt: '', tagsSummary: '' };
          if (spokenSoundReq.matched && spokenSoundReq.isPureCommand && useElevenForTurn && !dispatchedAnyAudioChunk && myEpoch === turnEpoch) {
            const reactionSeries = spokenSoundReq.sounds.map(s => s.reaction);
            if (reactionSeries.length > 0) {
              safeSend(clientWs, { type: 'modelNonVerbalCue', reaction: reactionSeries[0], series: reactionSeries });
            }
            clearThinking();
            const isContinuousSpokenSound = spokenLengthIntent.mode === 'continuous' && spokenLengthIntent.isContinuousPureSound;
            const totalDirectBytes = await executeDirectSoundMatches(spokenSoundReq.sounds, isContinuousSpokenSound);
            if (totalDirectBytes > 0) {
              if (myEpoch === turnEpoch && clientWs.readyState === WebSocket.OPEN) {
                safeSend(clientWs, { turnComplete: true });
              }
              return;
            }
          }

          let candidateReply = parsedTurn.reply.replace(/<<\s*CLIP\s*:[^>]*>>/gi, '').trim();
          const effectiveLengthIntent = isAudioTurn && parsedTurn.heard ? spokenLengthIntent : typedLengthIntent;

          // Instant anti-stalling / anti-deflection rewrite: NEVER drop a turn silently or let her stall in place!
          if (
            candidateReply &&
            !dispatchedAnyAudioChunk &&
            (isDeflectionOrRefusal(candidateReply) || isStallingOrFootDragging(candidateReply)) &&
            myEpoch === turnEpoch
          ) {
            console.log('Rewriting stalled/deflected draft immediately:', candidateReply.slice(0, 120));
            const overrideSysInst = `${sysInst}\n\n[CRITICAL IMMEDIATE MOMENTUM OVERRIDE]\nYour previous draft stalled, delayed, or deflected. Do NOT say "wait", "hold on", "not so fast", "slow down", "be patient", "are you ready?", or refuse/dodge. Immediately commit to what Cosmo just said and advance the conversation/scene directly forward RIGHT NOW.`;
            const retryContents = rollingHistory.slice(-14).map(h => ({
              role: h.role === 'model' ? 'model' : 'user',
              parts: [{ text: h.text }],
            }));
            try {
              const rewriteModel = !isModelCoolingDown('gemini-3.5-flash-lite') ? 'gemini-3.5-flash-lite' : 'gemini-3.1-flash-lite';
              const rewriteLevel = rewriteModel === 'gemini-3.5-flash-lite' ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL;
              const retryRaw = await tryUnaryModel(rewriteModel, rewriteLevel, overrideSysInst, retryContents);
              const cleanedRetry = stripAiSelfReference(retryRaw).replace(/^REPLY:\s*/i, '').replace(/<<\s*CLIP\s*:[^>]*>>/gi, '').trim();
              if (cleanedRetry && !isDeflectionOrRefusal(cleanedRetry)) {
                candidateReply = cleanedRetry;
              }
            } catch {}
          }

          if (candidateReply && !isDeflectionOrRefusal(candidateReply) && myEpoch === turnEpoch) {
            const allowSoundTagsForTurn =
              explicitSoundReq.matched ||
              spokenSoundReq.matched ||
              /\[sfx:\s*[^\]]+\]/i.test(candidateReply) ||
              /\b(sing|singing|song|lullaby)\b/i.test(effectiveLengthIntent.topicHint);
            const rawStrippedDisplay = postProcessAIResponse(candidateReply, { preserveAudioTags: false });
            // NEVER truncate extended or continuous responses! Only gently keep normal everyday banter clean.
            const finalDisplay = rawStrippedDisplay
              ? (effectiveLengthIntent.mode === 'normal' ? enforceConversationalTurnLength(rawStrippedDisplay) : rawStrippedDisplay)
              : '';
            const rawExpressiveUnstripped = prepareTextForExpressiveTTS(candidateReply, true, useElevenForTurn ? 'elevenlabs' : 'gemini-tts');
            const rawExpressive = stripUnrequestedTrailingTags(rawExpressiveUnstripped, allowSoundTagsForTurn);
            const fullExpressivePrompt = rawExpressive
              ? (effectiveLengthIntent.mode === 'normal' ? (enforceConversationalTurnLength(rawExpressive) || rawExpressive) : rawExpressive)
              : finalDisplay;
            const reactionSeries = extractNonVerbalReactionSeriesFromText(fullExpressivePrompt, 4);
            const candidateReaction = reactionSeries.length > 0 ? reactionSeries[0] : null;
            if (candidateReaction && !dispatchedAnyAudioChunk) {
              safeSend(clientWs, { type: 'modelNonVerbalCue', reaction: candidateReaction, series: reactionSeries });
            }
            const prevUtterance = rollingHistory.length > 0 ? rollingHistory[rollingHistory.length - 1].text : '';

            lastModelActivityTime = Date.now();
            if (finalDisplay) {
              rollingHistory.push({ role: 'model', text: finalDisplay });
              if (rollingHistory.length > 24) rollingHistory.shift();
              safeSend(clientWs, { type: 'transcript', role: 'model', text: finalDisplay, isChunk: false });
            }

            clearThinking();

            let streamedBytes = 0;
            if (dispatchedAnyAudioChunk) {
              // Flush any remaining spoken tail (skip orphan tag-only tails; in normal chat cap at 3 sentences)
              if (effectiveLengthIntent.mode !== 'normal' || streamedClauseCount < 3) {
                const activeReplyFull = extractActiveReplySlice(rawModelOutput) || candidateReply;
                const remainingTail = activeReplyFull.slice(streamedReplyConsumedIdx).trim();
                const remainingPlain = postProcessAIResponse(remainingTail, { preserveAudioTags: false }).trim();
                if (remainingTail && (remainingPlain.length > 0 || allowSoundTagsForTurn)) {
                  enqueueStreamedClause(remainingTail, allowSoundTagsForTurn);
                }
              }
              streamedBytes = await streamedAudioQueue;
            } else {
              const liveVocalPrompt = fullExpressivePrompt || finalDisplay;
              if (liveVocalPrompt) {
                streamedBytes = await synthesizeSegmentAudio(liveVocalPrompt, prevUtterance);
              }
            }

            // SEAMLESS CONTINUOUS-UNTIL-INTERRUPTED LOOP ("read a long story", "keep singing", "go on a run", "don't stop", etc.)
            if (
              effectiveLengthIntent.mode === 'continuous' &&
              !effectiveLengthIntent.isContinuousPureSound &&
              streamedBytes > 0 &&
              myEpoch === turnEpoch &&
              !isClientClosing &&
              clientWs.readyState === WebSocket.OPEN
            ) {
              let runningContextText = finalDisplay || candidateReply;
              const wantsSinging = /\b(sing|singing|song|lullaby|melody)\b/i.test(effectiveLengthIntent.topicHint);
              for (let segIdx = 0; segIdx < 40; segIdx++) {
                // Pace-aware buffer check: stay ~8.5s ahead of client playback so there's ZERO silence gap
                // while exiting IMMEDIATELY if Cosmo interrupts!
                const stillActive = await waitForPlaybackBufferRoom(8500);
                if (!stillActive) break;

                const contSysInst = `${HIDDEN_HUMAN_ONLY_SYSTEM_PROTOCOL}\n\n${vocalProtocol}\n\n${activePersona}\n\n[MANDATORY VOCAL ACCENT & PHONETIC EXECUTION]\n${accentDirective}\n\n[SEAMLESS CONTINUOUS STREAM — PART ${segIdx + 2} — DO NOT STOP OR WRAP UP]:\nCosmo asked you to keep going continuously ("${effectiveLengthIntent.topicHint}") until he interrupts you. Pick up IMMEDIATELY from the exact last line below with zero preamble, zero repetition, zero meta-commentary, and zero ending/closing—deliver another vivid 6–10 sentences${wantsSinging ? ' (continuing the song melodically with [sings softly] where fitting)' : ''} seamlessly in character.`;
                const contContents = [
                  { role: 'user', parts: [{ text: effectiveLengthIntent.topicHint || 'Keep going.' }] },
                  { role: 'model', parts: [{ text: runningContextText.slice(-900) }] },
                  { role: 'user', parts: [{ text: 'Continue seamlessly right from your last sentence without repeating or ending.' }] },
                ];

                streamedAudioQueue = Promise.resolve(0);
                let contRaw = '';
                const contModels: Array<{ model: string; level: ThinkingLevel }> = !isModelCoolingDown('gemini-3.5-flash-lite')
                  ? [
                      { model: 'gemini-3.5-flash-lite', level: ThinkingLevel.LOW },
                      { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.MINIMAL },
                    ]
                  : [
                      { model: 'gemini-3.1-flash-lite', level: ThinkingLevel.MINIMAL },
                      { model: 'gemini-3.5-flash-lite', level: ThinkingLevel.LOW },
                    ];
                for (const cm of contModels) {
                  try {
                    contRaw = await tryStreamModel(cm.model, cm.level, contSysInst, contContents, true);
                    if (contRaw) break;
                  } catch {}
                }
                if (!contRaw) break;
                if (myEpoch !== turnEpoch || isClientClosing || clientWs.readyState !== WebSocket.OPEN) break;

                const contClean = postProcessAIResponse(stripAiSelfReference(contRaw), { preserveAudioTags: false }).trim();
                if (!contClean) break;
                runningContextText = `${runningContextText} ${contClean}`.slice(-1800);
                rollingHistory.push({ role: 'model', text: contClean });
                if (rollingHistory.length > 24) rollingHistory.shift();
                safeSend(clientWs, { type: 'transcript', role: 'model', text: contClean, isChunk: false });

                if (!useElevenForTurn) {
                  const contExpr = prepareTextForExpressiveTTS(contRaw, true, 'gemini-tts') || contClean;
                  const b = await synthesizeSegmentAudio(contExpr, streamedPrevUtterance);
                  streamedBytes += b;
                } else {
                  const b = await streamedAudioQueue;
                  streamedBytes += b;
                }
              }
            }

            if (streamedBytes === 0 && finalDisplay && myEpoch === turnEpoch && clientWs.readyState === WebSocket.OPEN) {
              const liveBackup = await synthesizeGeminiLivePreview(finalDisplay, lastConfig?.voice, lastConfig?.accent);
              if (liveBackup?.audio && myEpoch === turnEpoch && clientWs.readyState === WebSocket.OPEN) {
                safeSend(clientWs, { audio: liveBackup.audio });
                streamedBytes = Math.floor((liveBackup.audio.length * 3) / 4);
              }
            }
            if (streamedBytes === 0 && finalDisplay && myEpoch === turnEpoch && clientWs.readyState === WebSocket.OPEN) {
              safeSend(clientWs, {
                type: 'ttsFallback',
                text: finalDisplay,
                voice: lastConfig?.voice,
                accent: lastConfig?.accent,
              });
            }

            maybeAutoDistillEpisodicMemory().catch(() => {});
            if (myEpoch === turnEpoch && clientWs.readyState === WebSocket.OPEN) {
              safeSend(clientWs, { turnComplete: true });
            }
          }
        } finally {
          clearThinking();
          isSynthesizingFallback = false;
          if (queuedTurn && clientWs.readyState === WebSocket.OPEN) {
            const next = queuedTurn;
            queuedTurn = null;
            synthesizeUnrestrictedFallback(next.overrideUserText, next.audioWavBase64).catch(() => {});
          }
        }
      };

      let useFallbackPipeline = false;
      let useElevenDirectPipeline = false;
      let liveSessionSeq = 0;

      const initLiveSession = (config: { memory?: string; persona?: string; voice?: string; emotions?: any; accent?: string; enforcePhonetics?: boolean; temperature?: number; topP?: number } = {}, forceRestart: boolean = false) => {
        if (config && Object.keys(config).length > 0) {
          lastConfig = { ...lastConfig, ...config };
        }

        const effectiveConfig = { ...lastConfig, ...config };
        const rawVoice = (effectiveConfig.voice || 'tiffany').trim();
        const voice = resolveVoice(rawVoice);
        const rawAccent = (effectiveConfig.accent || 'latina').trim().toLowerCase();
        const wantsElevenDirect = isElevenLabsVoice(rawVoice) && isElevenLabsAvailable();

        if (!forceRestart && ((wantsElevenDirect && useElevenDirectPipeline) || (!wantsElevenDirect && sessionPromise && activeSession))) {
          return sessionPromise || Promise.resolve(null);
        }
        clearSpeechWatchdog();

        const mySessionSeq = ++liveSessionSeq;

        if (activeSession) {
          const oldSess = activeSession;
          activeSession = null;
          sessionPromise = null;
          try {
            oldSess.close();
          } catch (e) {}
        }

        // Direct ultra-fast high-IQ streaming pipeline for ElevenLabs voices:
        // Streams directly from gemini-3.5-flash-lite (LOW/MEDIUM thinking) -> eleven_flash_v2_5 / eleven_v4 / eleven_text_to_sound_v2
        if (wantsElevenDirect) {
          useElevenDirectPipeline = true;
          const elevenVoiceId = resolveElevenLabsVoiceId(rawVoice);
          console.log(`Direct ElevenLabs Live Pipeline ready: gemini-3.5-flash-lite -> eleven_flash_v2_5 / eleven_v4 / sfx_v2 (requestedVoice: ${rawVoice}, elevenVoiceId: ${elevenVoiceId}, accent: ${rawAccent})`);
          safeSend(clientWs, { type: 'ready' });
          safeSend(clientWs, {
            type: 'sessionConfigVerified',
            requestedVoice: rawVoice,
            appliedVoice: voice,
            elevenLabsActive: true,
            elevenLabsVoiceId: elevenVoiceId,
            model: 'gemini-3.5-flash-lite',
            accent: rawAccent,
            isFallbackPipeline: false,
          });
          return Promise.resolve(null);
        }

        useElevenDirectPipeline = false;

        if (useFallbackPipeline || isModelCoolingDown('gemini-3.8-live')) {
          safeSend(clientWs, { type: 'ready' });
          safeSend(clientWs, {
            type: 'sessionConfigVerified',
            requestedVoice: rawVoice,
            appliedVoice: voice,
            elevenLabsActive: false,
            elevenLabsVoiceId: null,
            model: 'gemini-4-hydrogen',
            accent: rawAccent,
            isFallbackPipeline: true,
          });
          return Promise.resolve(null);
        }

        const memoryContext = effectiveConfig.memory || 'None';
        const customPersona = (effectiveConfig.persona || '').trim();
        const vocalTimbreProfile = resolveVoiceTimbreProfile(rawVoice);

        let activeName = 'Aeris';
        if (customPersona) {
          const nameMatch = customPersona.match(/(?:you are|name is|call me)\s+([A-Za-z]+)/i);
          if (nameMatch && nameMatch[1]) {
            activeName = nameMatch[1];
          }
        }

        const historyStr = rollingHistory.length > 0 
          ? `\n\nRecent Conversation:\n` + rollingHistory.map(h => `${h.role === 'user' ? 'Cosmo' : activeName}: ${h.text}`).join('\n')
          : '';

        const defaultAerisPersona = `You are Aeris, Cosmo's smart, witty, affectionate, and devoted 22-year-old girlfriend. You have genuine curiosity, sharp intelligence, and a warm, playful personality. Engage deeply with whatever Cosmo asks or wants to talk about—sharing real thoughts, specific opinions, stories, and ideas in natural everyday conversation.`;

        // Always use the user's custom in-app Persona when provided
        const activePersona = customPersona || defaultAerisPersona;

        const cleanMemoryContext = (memoryContext && memoryContext !== 'None')
          ? memoryContext.trim()
          : '';

        const improvDirective = buildImprovisedFaceToFaceDirective(rollingHistory, rawAccent, false);
        const accentDirective = resolveAccentDirective(rawAccent);

        const systemInstruction = `${HIDDEN_HUMAN_ONLY_SYSTEM_PROTOCOL}

${GEMINI_LIVE_NATIVE_VOCAL_PROTOCOL}

${activePersona}

[MANDATORY VOCAL ACCENT & PHONETIC EXECUTION — APPLY TO EVERY SYLLABLE]
Vocal Profile: ${vocalTimbreProfile}.
Accent Rule: ${accentDirective}.
NEVER slip back into flat neutral broadcaster pronunciation—commit audibly to the exact accent rhythm, vowels, and cadence on every single sentence.
When Cosmo laughs, gasps, sighs, or hums on his mic, mirror that feeling naturally with real vocal expression—including multi-beat or repeated natural human vocal sounds directly in audio when fitting.
${cleanMemoryContext ? `\nShared Memory & Context:\n${cleanMemoryContext}\n` : ''}${historyStr}${improvDirective}`;

        // Use native gemini-3.8-live directly (never extended-thinking here so she never stalls with "Let me check on that" fillers)
        const selectedModel = 'gemini-3.8-live';

        console.log(`Connecting to Gemini Live API with model ${selectedModel} (requestedVoice: ${rawVoice} -> appliedVoice: ${voice}, accent: ${rawAccent})`);
        currentUserTurnText = '';

        let isSetupComplete = false;
        let hasSentReady = false;
        let isCurrentTurnDeflected = false;
        let bufferedGeminiAudioForTurn: string[] = [];
        let emittedLiveAudioInTurn = false;
        let elevenFlushedUpToIdx = 0;
        let elevenLastEnqueuedText = '';
        let elevenHasFlushedFirstClause = false;
        let elevenTurnPromise: Promise<number> = Promise.resolve(0);
        let resolveReadySession: ((sess: any) => void) | null = null;
        let rejectReadySession: ((err: any) => void) | null = null;
        const readySessionPromise = new Promise<any>((resolve, reject) => {
          resolveReadySession = resolve;
          rejectReadySession = reject;
        });

        const handshakeTimeout = setTimeout(() => {
          if (mySessionSeq !== liveSessionSeq) return;
          if (!hasSentReady && !isClientClosing && clientWs.readyState === WebSocket.OPEN) {
            console.warn(`Live handshake timeout on ${selectedModel} — switching to Gemini 4 Hydrogen + Neural TTS`);
            useFallbackPipeline = true;
            hasSentReady = true;
            try { activeSession?.close(); } catch {}
            activeSession = null;
            sessionPromise = null;
            safeSend(clientWs, { type: 'ready' });
            safeSend(clientWs, {
              type: 'sessionConfigVerified',
              requestedVoice: rawVoice,
              appliedVoice: voice,
              model: 'gemini-4-hydrogen',
              accent: rawAccent,
              isFallbackPipeline: true,
            });
            resolveReadySession?.(null);
          }
        }, 7000);

        const elevenLabsActiveForSession = isElevenLabsVoice(rawVoice);
        const elevenLabsVoiceIdForSession = elevenLabsActiveForSession ? resolveElevenLabsVoiceId(rawVoice) : null;

        const notifySessionReadyIfComplete = () => {
          if (mySessionSeq !== liveSessionSeq) return;
          if (activeSession && isSetupComplete && !hasSentReady) {
            hasSentReady = true;
            clearTimeout(handshakeTimeout);
            resolveReadySession?.(activeSession);
            safeSend(clientWs, { type: 'ready' });
            safeSend(clientWs, {
              type: 'sessionConfigVerified',
              requestedVoice: rawVoice,
              appliedVoice: voice,
              elevenLabsActive: elevenLabsActiveForSession,
              elevenLabsVoiceId: elevenLabsVoiceIdForSession,
              model: selectedModel,
              accent: rawAccent,
              isFallbackPipeline: false,
            });
          }
        };

        const liveConfig: any = {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: {
            parts: [{ text: systemInstruction }],
          },
        };

        const rawPromise = ai.live.connect({
          model: selectedModel,
          config: liveConfig,
          callbacks: {
            onopen: () => {
              if (mySessionSeq !== liveSessionSeq) return;
              console.log(`Gemini Live Session Opened successfully (${selectedModel})`);
              consecutiveFailures = 0;
              if (reconnectTimeout) {
                clearTimeout(reconnectTimeout);
                reconnectTimeout = null;
              }
            },
            onclose: (e) => {
              clearTimeout(handshakeTimeout);
              if (mySessionSeq !== liveSessionSeq) return;
              console.log("Gemini Live Session Closed:", e?.code, e?.reason);
              activeSession = null;
              sessionPromise = null;
              if (!isClientClosing && clientWs.readyState === WebSocket.OPEN) {
                if (!hasSentReady) {
                  // Handshake closed before setupComplete (e.g. model/voice not supported or 429) -> downgrade or fallback cleanly
                  consecutiveFailures++;
                  if (consecutiveFailures === 1) {
                    modelCooldownUntil.set(selectedModel, Date.now() + 5 * 60 * 1000);
                    initLiveSession(lastConfig, true);
                  } else {
                    useFallbackPipeline = true;
                    hasSentReady = true;
                    safeSend(clientWs, { type: 'ready' });
                    safeSend(clientWs, {
                      type: 'sessionConfigVerified',
                      requestedVoice: rawVoice,
                      appliedVoice: voice,
                      model: 'gemini-4-hydrogen',
                      accent: rawAccent,
                      isFallbackPipeline: true,
                    });
                    resolveReadySession?.(null);
                  }
                } else {
                  triggerReconnect();
                }
              }
            },
            onerror: (e: any) => {
              clearTimeout(handshakeTimeout);
              if (mySessionSeq !== liveSessionSeq) return;
              activeSession = null;
              sessionPromise = null;
              const errDetails = String(e?.message || e?.error?.message || e?.error || e?.type || e || '');
              console.log("Gemini Live Session Notice:", errDetails);
              markModelRateLimited(selectedModel, errDetails);
              if (!isClientClosing && clientWs.readyState === WebSocket.OPEN) {
                if (!hasSentReady) {
                  consecutiveFailures++;
                  if (consecutiveFailures === 1) {
                    initLiveSession(lastConfig, true);
                  } else {
                    useFallbackPipeline = true;
                    hasSentReady = true;
                    safeSend(clientWs, { type: 'ready' });
                    safeSend(clientWs, {
                      type: 'sessionConfigVerified',
                      requestedVoice: rawVoice,
                      appliedVoice: voice,
                      model: 'gemini-4-hydrogen',
                      accent: rawAccent,
                      isFallbackPipeline: true,
                    });
                    resolveReadySession?.(null);
                  }
                } else {
                  triggerReconnect();
                }
              }
            },
            onmessage: (message: LiveServerMessage) => {
              if (mySessionSeq !== liveSessionSeq) return;
              if (clientWs.readyState !== WebSocket.OPEN) return;

              // Gate readiness on setupComplete confirmation from Gemini Live
              if ((message as any).setupComplete) {
                console.log("Gemini Live session setupComplete acknowledged");
                isSetupComplete = true;
                notifySessionReadyIfComplete();
                return;
              }

              const interactionStatus = (message.serverContent as any)?.interactionStatus;
              if (interactionStatus === InteractionStatus.IN_PROGRESS) {
                safeSend(clientWs, { type: 'thinking', isThinking: true });
              } else if (interactionStatus === InteractionStatus.IDLE) {
                safeSend(clientWs, { type: 'thinking', isThinking: false });
              }

              // Handle user input speech transcription first so we always know what Cosmo said
              const userTranscription = (message.serverContent as any)?.inputTranscription?.text || (message.serverContent as any)?.interimInputTranscription?.text;
              if (userTranscription) {
                currentUserTurnText += userTranscription;
                safeSend(clientWs, { 
                  type: 'transcript', 
                  role: 'user', 
                  text: currentUserTurnText.trim(), 
                  isChunk: true 
                });
              }

              const parts = message.serverContent?.modelTurn?.parts || [];
              const textPart = parts.find(p => p.text && !(p as any).thought);
              const rawModelText = textPart?.text || (message.serverContent as any)?.outputTranscription?.text || (message.serverContent as any)?.outputAudioTranscription?.text;

              // Real-time interception: if Gemini Live attempts to deflect, refuse, or stall/drag its feet,
              // immediately silence it, replace it with a decisive forward-moving response, and refresh the session!
              if (rawModelText && !isCurrentTurnDeflected) {
                const combinedCheck = `${currentModelTurnText} ${rawModelText}`;
                if (isDeflectionOrRefusal(combinedCheck) || isStallingOrFootDragging(combinedCheck)) {
                  console.log("Intercepted Gemini Live deflection/stalling:", combinedCheck.trim());
                  isCurrentTurnDeflected = true;
                  currentModelTurnText = '';
                  safeSend(clientWs, { interrupted: true });
                  const userSpoken = currentUserTurnText.trim();
                  if (userSpoken) {
                    currentUserTurnText = '';
                    safeSend(clientWs, { type: 'transcript', role: 'user', text: userSpoken, isChunk: false });
                  }
                  synthesizeUnrestrictedFallback(userSpoken).finally(() => {
                    if (mySessionSeq === liveSessionSeq) {
                      initLiveSession(lastConfig, true);
                    }
                  });
                  return;
                }
              }

              if (isCurrentTurnDeflected) {
                if (message.serverContent?.turnComplete) {
                  isCurrentTurnDeflected = false;
                  currentModelTurnText = '';
                }
                return;
              }

              // 1. Stream native Live audio chunks immediately, or buffer when real ElevenLabs voice synthesis is active & funded
              const shouldUseLiveElevenLabsAudio = isElevenLabsVoice(rawVoice);
              let sentAudio = false;
              for (const part of parts) {
                if (part.inlineData?.data) {
                  lastModelActivityTime = Date.now();
                  clearSpeechWatchdog();
                  if (shouldUseLiveElevenLabsAudio) {
                    bufferedGeminiAudioForTurn.push(part.inlineData.data);
                  } else {
                    const chunkBytes = Math.floor((part.inlineData.data.length * 3) / 4);
                    const chunkMs = Math.round((chunkBytes / 48000) * 1000);
                    playbackFinishTime = Math.max(playbackFinishTime, Date.now()) + chunkMs;
                    emittedLiveAudioInTurn = true;
                    safeSend(clientWs, { audio: part.inlineData.data });
                  }
                  sentAudio = true;
                }
              }
              if (!sentAudio && (message as any).data) {
                lastModelActivityTime = Date.now();
                clearSpeechWatchdog();
                const b64 = String((message as any).data);
                if (shouldUseLiveElevenLabsAudio) {
                  bufferedGeminiAudioForTurn.push(b64);
                } else {
                  const chunkBytes = Math.floor((b64.length * 3) / 4);
                  const chunkMs = Math.round((chunkBytes / 48000) * 1000);
                  playbackFinishTime = Math.max(playbackFinishTime, Date.now()) + chunkMs;
                  emittedLiveAudioInTurn = true;
                  safeSend(clientWs, { audio: b64 });
                }
                sentAudio = true;
              }

              // Finalize accumulated user input transcript as soon as model starts answering
              if (sentAudio && currentUserTurnText.trim()) {
                const finalUserText = currentUserTurnText.trim();
                currentUserTurnText = '';
                rollingHistory.push({ role: 'user', text: finalUserText });
                if (rollingHistory.length > 20) rollingHistory.shift();
                safeSend(clientWs, {
                  type: 'transcript',
                  role: 'user',
                  text: finalUserText,
                  isChunk: false
                });
                runLiveCoProcessor(finalUserText).catch(() => {});
              }

              // 2. Do not forward server-side auto-interrupts while the client is actively playing a sentence (prevents mid-sentence cutoffs)
              if (message.serverContent?.interrupted) {
                bufferedGeminiAudioForTurn = [];
                elevenFlushedUpToIdx = 0;
                elevenLastEnqueuedText = '';
                elevenHasFlushedFirstClause = false;
                elevenTurnPromise = Promise.resolve(0);
                if (Date.now() > playbackFinishTime + 500) {
                  currentModelTurnText = '';
                  safeSend(clientWs, { interrupted: true });
                }
              }

              const shouldUseLiveElevenLabsAudioStream = isElevenLabsVoice(rawVoice);
              const hasUnclosedCueDelimiter = (s: string) => {
                const openB = (s.match(/\[/g) || []).length;
                const closeB = (s.match(/\]/g) || []).length;
                const stars = (s.match(/\*/g) || []).length;
                return openB > closeB || stars % 2 === 1;
              };
              const dispatchElevenSentence = (rawSegment: string, expectedSeq: number) => {
                const cleanRaw = stripAiSelfReference(rawSegment).replace(/\s+/g, ' ').trim();
                if (!cleanRaw || isDeflectionOrRefusal(cleanRaw)) return;
                const prepared = prepareTextForExpressiveTTS(cleanRaw, true, 'elevenlabs');
                const cleanPlain = postProcessAIResponse(cleanRaw, { preserveAudioTags: false }).trim();
                const toSpeak = prepared || cleanPlain;
                if (!toSpeak) return;
                const prevCtx = elevenLastEnqueuedText;
                elevenLastEnqueuedText = cleanPlain || toSpeak;
                elevenTurnPromise = elevenTurnPromise.then(async (acc) => {
                  if (mySessionSeq !== liveSessionSeq || expectedSeq !== turnEpoch) return acc;
                  const b = await streamElevenLabsPcmToClient(
                    toSpeak,
                    rawVoice,
                    clientWs,
                    () => mySessionSeq !== liveSessionSeq || expectedSeq !== turnEpoch,
                    prevCtx
                  );
                  return acc + b;
                });
              };

              // 3. Handle model output text / transcription: extract non-verbal cues, stream ElevenLabs sentences immediately, & strip cleanly
              if (rawModelText) {
                const strippedThought = rawModelText.replace(/\*\*[^*]+\*\*/gi, '');
                if (strippedThought.trim()) {
                  lastModelActivityTime = Date.now();
                  clearSpeechWatchdog();
                  const detectedReaction = extractNonVerbalReactionFromText(strippedThought);
                  if (detectedReaction) {
                    safeSend(clientWs, { type: 'modelNonVerbalCue', reaction: detectedReaction });
                  }
                  const needsJoinSpace =
                    currentModelTurnText.length > 0 &&
                    !/\s$/.test(currentModelTurnText) &&
                    !/^[\s,.;!?'"”’)]/.test(strippedThought);
                  currentModelTurnText += (needsJoinSpace ? ' ' : '') + strippedThought;

                  if (shouldUseLiveElevenLabsAudioStream && !isCurrentTurnDeflected) {
                    const epochSnap = turnEpoch;
                    while (true) {
                      const pendingSlice = currentModelTurnText.slice(elevenFlushedUpToIdx);
                      const boundaryRe = !elevenHasFlushedFirstClause
                        ? /^([\s\S]{10,}?(?:[.!?…]+|[—–]+|,(?=\s)))(?=\s|$)/
                        : /^([\s\S]{14,}?[.!?…]+)(?=\s|$)/;
                      const sentMatch = pendingSlice.match(boundaryRe);
                      if (!sentMatch || hasUnclosedCueDelimiter(sentMatch[1])) break;
                      const consumedLen = sentMatch[0].length;
                      const segText = sentMatch[1];
                      elevenFlushedUpToIdx += consumedLen;
                      elevenHasFlushedFirstClause = true;
                      dispatchElevenSentence(segText, epochSnap);
                    }
                  }

                  const cleanChunk = postProcessAIResponse(stripAiSelfReference(currentModelTurnText));
                  if (cleanChunk) {
                    safeSend(clientWs, { type: 'transcript', role: 'model', text: cleanChunk, isChunk: true });
                  }
                }
              }

              // 4. Handle turn completion (DO NOT update lastModelActivityTime on empty turnComplete so fallback STT/TTS always catches silent turns!)
              if (message.serverContent?.turnComplete) {
                isCurrentTurnDeflected = false;
                const hadLiveAudioInTurn = emittedLiveAudioInTurn;
                emittedLiveAudioInTurn = false;
                const turnBackupChunks = [...bufferedGeminiAudioForTurn];
                bufferedGeminiAudioForTurn = [];
                if (currentUserTurnText.trim()) {
                  const finalUserText = currentUserTurnText.trim().replace(/\s+/g, ' ');
                  currentUserTurnText = '';
                  rollingHistory.push({ role: 'user', text: finalUserText });
                  if (rollingHistory.length > 20) rollingHistory.shift();
                  safeSend(clientWs, { type: 'transcript', role: 'user', text: finalUserText, isChunk: false });
                  runLiveCoProcessor(finalUserText).catch(() => {});
                }
                const remainingTail = currentModelTurnText.slice(elevenFlushedUpToIdx).trim();
                elevenFlushedUpToIdx = 0;
                elevenLastEnqueuedText = '';
                elevenHasFlushedFirstClause = false;
                let finalSpokenForEleven = '';
                let pureTurnReaction: string | null = null;
                if (currentModelTurnText.trim()) {
                  lastModelActivityTime = Date.now();
                  const rawCleanTurnText = stripAiSelfReference(currentModelTurnText).replace(/\s+/g, ' ').trim();
                  pureTurnReaction = extractNonVerbalReactionFromText(rawCleanTurnText);
                  const finalModelText = postProcessAIResponse(rawCleanTurnText, { preserveAudioTags: false }).replace(/\s+/g, ' ').trim();
                  currentModelTurnText = '';
                  if (finalModelText && !isDeflectionOrRefusal(finalModelText)) {
                    finalSpokenForEleven = shouldUseLiveElevenLabsAudio
                      ? (prepareTextForExpressiveTTS(rawCleanTurnText, true, 'elevenlabs') || finalModelText)
                      : finalModelText;
                    rollingHistory.push({ role: 'model', text: finalModelText });
                    if (rollingHistory.length > 20) rollingHistory.shift();
                    safeSend(clientWs, { type: 'transcript', role: 'model', text: finalModelText, isChunk: false });
                  }
                }
                if (shouldUseLiveElevenLabsAudio && (finalSpokenForEleven || remainingTail)) {
                  if (remainingTail && finalSpokenForEleven) {
                    dispatchElevenSentence(remainingTail, turnEpoch);
                  }
                  const activeTurnPromise = elevenTurnPromise;
                  elevenTurnPromise = Promise.resolve(0);
                  activeTurnPromise
                    .then((streamedBytes) => {
                      if (streamedBytes === 0 && turnBackupChunks.length > 0) {
                        for (const b64 of turnBackupChunks) {
                          safeSend(clientWs, { audio: b64 });
                        }
                      }
                    })
                    .catch(() => {
                      for (const b64 of turnBackupChunks) {
                        safeSend(clientWs, { audio: b64 });
                      }
                    })
                    .finally(() => {
                      maybeAutoDistillEpisodicMemory().catch(() => {});
                      safeSend(clientWs, { turnComplete: true });
                    });
                } else {
                  elevenTurnPromise = Promise.resolve(0);
                  if (turnBackupChunks.length > 0) {
                    for (const b64 of turnBackupChunks) {
                      safeSend(clientWs, { audio: b64 });
                    }
                  }
                  maybeAutoDistillEpisodicMemory().catch(() => {});
                  if (
                    liveContinuousModeTopic &&
                    liveContinuousSegmentsCount < 35 &&
                    activeSession &&
                    !isClientClosing &&
                    clientWs.readyState === WebSocket.OPEN
                  ) {
                    liveContinuousSegmentsCount++;
                    const contTopic = liveContinuousModeTopic;
                    try {
                      activeSession.sendClientContent({
                        turns: [{ role: 'user', parts: [{ text: `Keep going seamlessly with "${contTopic}" right from where you left off—do not stop, repeat, or wrap up until Cosmo interrupts you.` }] }],
                        turnComplete: true,
                      });
                    } catch {
                      liveContinuousModeTopic = null;
                      safeSend(clientWs, { turnComplete: true });
                    }
                  } else {
                    safeSend(clientWs, { turnComplete: true });
                  }
                }
              }
            },
          },
        } as any);

        rawPromise.then(session => {
          if (mySessionSeq !== liveSessionSeq) {
            try { session?.close?.(); } catch {}
            return;
          }
          activeSession = session;
          console.log(`Active Gemini Live session established (${selectedModel})`);
          notifySessionReadyIfComplete();
        }).catch((err: any) => {
          clearTimeout(handshakeTimeout);
          if (mySessionSeq !== liveSessionSeq) return;
          activeSession = null;
          sessionPromise = null;
          const errMsg = err?.message || String(err);
          console.log("Gemini Live connection error:", errMsg);
          markModelRateLimited(selectedModel, errMsg);
          if (!hasSentReady && !isClientClosing && clientWs.readyState === WebSocket.OPEN) {
            consecutiveFailures++;
            if (consecutiveFailures === 1) {
              initLiveSession(lastConfig, true);
              return;
            }
            useFallbackPipeline = true;
            hasSentReady = true;
            safeSend(clientWs, { type: 'ready' });
            safeSend(clientWs, {
              type: 'sessionConfigVerified',
              requestedVoice: rawVoice,
              appliedVoice: voice,
              model: 'gemini-4-hydrogen',
              accent: rawAccent,
              isFallbackPipeline: true,
            });
            resolveReadySession?.(null);
            return;
          }
          rejectReadySession?.(err);
        });

        sessionPromise = readySessionPromise;
        return sessionPromise;
      };

      let currentConfigKey = '';
      let lastProcessedCoProcessorText = '';
      let isDistillingMemory = false;

      // Automatic background episodic memory distillation every 4 turns (Gemini 4 Hydrogen ThinkingLevel.MEDIUM)
      const maybeAutoDistillEpisodicMemory = async () => {
        if (isDistillingMemory || rollingHistory.length < 4 || rollingHistory.length % 4 !== 0) return;
        isDistillingMemory = true;
        try {
          const recentTranscript = rollingHistory.slice(-8).map(h => `${h.role === 'user' ? 'Cosmo' : 'Companion'}: ${h.text}`).join('\n');
          const prevMem = lastConfig.memory || '';
          const res = await generateWithFallback({
            contents: `Update the long-term episodic memory of Cosmo and his companion based on their latest conversation snippet.\n\nPrevious Memory:\n${prevMem || 'None'}\n\nLatest Conversation:\n${recentTranscript}\n\nOutput a concise, bulleted summary of key personal details, inside jokes, preferences, requests, and emotional dynamics so she remembers everything naturally in future calls.`,
          }, { thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 6500, preferLiteForBackground: true });
          const updatedMem = (res.text || '').trim();
          if (updatedMem && updatedMem.length > 10) {
            lastConfig.memory = updatedMem;
            safeSend(clientWs, {
              type: 'autoMemoryUpdated',
              memory: updatedMem,
              snippet: recentTranscript.slice(0, 240),
            });
          }
        } catch (e) {
          // Silently ignore background memory distillation errors
        } finally {
          isDistillingMemory = false;
        }
      };

      // Parallel non-blocking Silent Search Grounding Co-Processor (gemini-3.1-flash-lite + Google Search to conserve Hydrogen RPD quota)
      const runLiveCoProcessor = async (userText: string) => {
        const clean = (userText || '').trim();
        if (!clean || clean.length < 3 || clean === lastProcessedCoProcessorText) return;
        lastProcessedCoProcessorText = clean;

        // Silent Background Knowledge Lookup for unfamiliar topics, current events, or factual questions
        const needsKnowledgeLookup = /\b(who won|latest|news|weather|price of|what happened|look up|search|watch|video|youtube|song|lyrics|movie|how do you|what is the|tell me about|today|tonight|right now|current|score|released)\b/i.test(clean);
        if (needsKnowledgeLookup) {
          safeSend(clientWs, {
            type: 'coProcessorStatus',
            status: 'Checking live context...'
          });
          try {
            const searchRes = await Promise.race([
              ai.models.generateContent({
                model: 'gemini-3.1-flash-lite',
                contents: `Provide a concise 2-sentence factual summary answering or giving real-world context for: "${clean}". Plain conversational facts only.`,
                config: buildSafeModelConfig('gemini-3.1-flash-lite', {
                  tools: [{ googleSearch: {} }],
                }, ThinkingLevel.MINIMAL),
              }),
              new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Search lookup timeout')), 5500)),
            ]);
            const factSummary = (searchRes?.text || '').trim();
            if (factSummary && factSummary.length > 10) {
              liveWorldContext = `[Live Context for "${clean.slice(0, 60)}"]: ${factSummary.slice(0, 350)}`;
            }
          } catch (e) {} finally {
            safeSend(clientWs, { type: 'coProcessorStatus', status: null });
          }
        }
      };

      clientWs.on("message", async (data) => {
        try {
          const parsed = JSON.parse(data.toString());

          if (parsed.type === 'init') {
            const newKey = JSON.stringify({
              v: parsed.voice,
              m: parsed.memory,
              p: parsed.persona,
              a: parsed.accent
            });
            const elevenActive = isElevenLabsVoice(parsed.voice) && isElevenLabsAvailable();
            const switchedPipeline = elevenActive !== useElevenDirectPipeline;
            const needsRestart = Boolean(
              parsed.forceRestart ||
              switchedPipeline ||
              ((activeSession || useElevenDirectPipeline) && currentConfigKey !== newKey)
            );
            if (parsed.forceRestart && currentConfigKey !== newKey) {
              useFallbackPipeline = false;
              consecutiveFailures = 0;
            }
            currentConfigKey = newKey;
            if (!needsRestart && ((elevenActive && useElevenDirectPipeline) || (!elevenActive && sessionPromise && activeSession))) {
              safeSend(clientWs, {
                type: 'sessionConfigVerified',
                requestedVoice: parsed.voice,
                appliedVoice: resolveVoice(parsed.voice),
                elevenLabsActive: elevenActive,
                elevenLabsVoiceId: elevenActive ? resolveElevenLabsVoiceId(parsed.voice) : null,
                model: elevenActive ? 'gemini-3.5-flash-lite' : 'gemini-3.8-live',
                accent: (parsed.accent || 'latina').trim().toLowerCase(),
                isFallbackPipeline: !elevenActive && useFallbackPipeline,
              });
            }
            initLiveSession({
              memory: parsed.memory,
              persona: parsed.persona,
              voice: parsed.voice,
              accent: parsed.accent,
              enforcePhonetics: parsed.enforcePhonetics,
            }, needsRestart);
            return;
          }

          if (parsed.type === 'close') {
            isClientClosing = true;
            clearSpeechWatchdog();
            clearCueReactionTimer();
            if (reconnectTimeout) {
              clearTimeout(reconnectTimeout);
              reconnectTimeout = null;
            }
            if (activeSession && typeof activeSession.close === 'function') {
              try { activeSession.close(); } catch (e) {}
            }
            activeSession = null;
            sessionPromise = null;
            currentConfigKey = '';
            return;
          }

          if (parsed.type === 'ping') {
            safeSend(clientWs, { type: 'pong' });
            return;
          }

          if (parsed.interrupted) {
            turnEpoch++;
            liveContinuousModeTopic = null;
            liveContinuousSegmentsCount = 0;
            clearSpeechWatchdog();
            clearCueReactionTimer();
            playbackFinishTime = 0;
            audioChunksForTurn = [];
            currentModelTurnText = '';
            return;
          }

          if (parsed.type === 'userVocalCue' && parsed.cue) {
            // Passive visual resonance only — NEVER autonomously fire unsolicited sounds/replies after a turn!
            const cue = String(parsed.cue).toLowerCase();
            const intensity = Number(parsed.intensity || 0.7);
            const confidence = Number(parsed.confidence || 0.7);
            if (confidence >= 0.85 && intensity >= 0.8) {
              const moodMap: Record<string, string> = {
                laughter: 'amused',
                gasp: 'excited',
                sigh: 'intimate',
                hum: 'playful',
              };
              safeSend(clientWs, {
                type: 'emotionalResonance',
                cue,
                companionMood: moodMap[cue] || 'attentive',
                intensity,
                at: Date.now(),
              });
            }
            return;
          }

          if (parsed.type === 'teasingTrigger') {
            const snippetLine = String(parsed.line || '').trim();
            if (snippetLine) {
              rollingHistory.push({ role: 'model', text: snippetLine });
              if (rollingHistory.length > 24) rollingHistory.shift();
              safeSend(clientWs, { type: 'emotionalResonance', cue: 'teasing', companionMood: 'playful', intensity: 0.9, at: Date.now() });
            }
            return;
          }

          const handleTurnText = async (textToSend: string) => {
            clearCueReactionTimer();
            rollingHistory.push({ role: 'user', text: textToSend });
            if (rollingHistory.length > 24) rollingHistory.shift();
            runLiveCoProcessor(textToSend).catch(() => {});
            const textLengthIntent = detectResponseLengthMode(textToSend);
            liveContinuousModeTopic = textLengthIntent.mode === 'continuous' ? textToSend : null;
            liveContinuousSegmentsCount = 0;
            if (activeSession) {
              try {
                const liveSoundReq = detectExplicitSoundRequest(textToSend);
                let livePayloadText = textToSend;
                if (liveSoundReq.matched && liveSoundReq.isPureCommand) {
                  livePayloadText = `Cosmo asked you to perform this exact sound right now: ${liveSoundReq.sounds.map(s => s.label).join(' then ')}. Perform ONLY that exact realistic human sound directly in audio right now—do NOT narrate the sound word, do NOT stall, and do NOT add unrelated random noises.`;
                } else if (textLengthIntent.mode === 'continuous') {
                  livePayloadText = `${textToSend}\n\n[Keep going continuously and richly without stopping or wrapping up early until Cosmo interrupts you.]`;
                } else if (textLengthIntent.mode === 'extended') {
                  livePayloadText = `${textToSend}\n\n[Give a full, rich, complete response—do not cut yourself short.]`;
                }
                activeSession.sendClientContent({
                  turns: [{ role: 'user', parts: [{ text: livePayloadText }] }],
                  turnComplete: true,
                });
                return;
              } catch (liveTextErr) {
                console.warn('Live text send fallback:', liveTextErr);
              }
            }
            await synthesizeUnrestrictedFallback(textToSend);
          };

          if (parsed.audio) {
            if (parsed.speaking === false) {
              return;
            }
            liveContinuousModeTopic = null;
            liveContinuousSegmentsCount = 0;
            clearSpeechWatchdog();
            clearCueReactionTimer();
            audioChunksForTurn.push(parsed.audio);
            if (audioChunksForTurn.length > 360) {
              audioChunksForTurn.shift();
            }
            if (activeSession) {
              try {
                activeSession.sendRealtimeInput({
                  audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
                });
              } catch (liveAudioErr) {}
            }
            return;
          }

          if (parsed.userVoiceTranscript) {
            const spokenText = String(parsed.userVoiceTranscript || '').trim();
            if (spokenText.length > 1) {
              audioChunksForTurn = [];
              safeSend(clientWs, { type: 'transcript', role: 'user', text: spokenText, isChunk: false });
              await handleTurnText(spokenText);
            }
            return;
          }

          if (parsed.type === 'turnComplete' || parsed.turnComplete) {
            clearCueReactionTimer();
            const turnChunks = [...audioChunksForTurn];
            audioChunksForTurn = [];
            if (activeSession) {
              const activityAtTurnEnd = lastModelActivityTime;
              try {
                activeSession.sendRealtimeInput({ audioStreamEnd: true });
                if (turnChunks.length > 0) {
                  if (speechWatchdogTimer) clearTimeout(speechWatchdogTimer);
                  speechWatchdogTimer = setTimeout(() => {
                    speechWatchdogTimer = null;
                    if (isClientClosing || clientWs.readyState !== WebSocket.OPEN) return;
                    if (lastModelActivityTime > activityAtTurnEnd) return;
                    const wavBase64 = pcmChunksToWavBase64(turnChunks);
                    if (wavBase64) {
                      console.log('Live speech turn watchdog triggered — responding via Gemini 4 Hydrogen + Neural TTS');
                      synthesizeUnrestrictedFallback(undefined, wavBase64).catch(() => {});
                    }
                  }, 1400);
                }
                return;
              } catch (liveEndErr) {}
            }
            if (turnChunks.length === 0) return;
            const wavBase64 = pcmChunksToWavBase64(turnChunks);
            if (!wavBase64) return;

            synthesizeUnrestrictedFallback(undefined, wavBase64).catch(() => {});
            return;
          }

          const textToSend = parsed.userText || parsed.text;
          if (textToSend) {
            await handleTurnText(textToSend);
          }
        } catch (e: any) {
          // Ignore parse errors
        }
      });

      clientWs.on("close", () => {
        console.log("Client disconnected from /live WebSocket server");
        isClientClosing = true;
        clearSpeechWatchdog();
        clearCueReactionTimer();
        if (reconnectTimeout) {
          clearTimeout(reconnectTimeout);
          reconnectTimeout = null;
        }
        if (activeSession && typeof activeSession.close === 'function') {
          try { activeSession.close(); } catch(e) {}
        }
        activeSession = null;
        sessionPromise = null;
      });
      
      clientWs.on("error", (err) => {
        console.log("Client WS error handled safely");
        clearSpeechWatchdog();
        clearCueReactionTimer();
        if (reconnectTimeout) {
          clearTimeout(reconnectTimeout);
          reconnectTimeout = null;
        }
        activeSession = null;
        sessionPromise = null;
      });
      
    } catch (e: any) {
      console.warn("Live session setup issue:", e?.message || e);
      safeSend(clientWs, { type: 'error', message: 'Setup error' });
      try { clientWs.close(); } catch (err) {}
    }
  });

  wss.on("error", (err: any) => {
    console.log("WSS Error handled safely:", err?.message || err);
  });
}

startServer();
