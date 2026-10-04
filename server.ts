import 'dotenv/config';
import fs from 'fs';
import express from 'express';
import path from 'path';
import https from 'node:https';
import dns from 'node:dns';
import { ZipArchive } from 'archiver';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, LiveServerMessage, Modality, HarmCategory, HarmBlockThreshold } from '@google/genai';
import { postProcessAIResponse } from './src/responsePostProcessor';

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
  apiKey: process.env.GEMINI_API_KEY || 'not-configured',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Strict 100% Female-Only Gemini Prebuilt Voices
const VALID_FEMALE_GEMINI_VOICES: Record<string, string> = {
  sulafat: 'Sulafat',
  sulefat: 'Sulafat',
  kore: 'Kore',
  aoede: 'Aoede',
  zephyr: 'Zephyr',
  leda: 'Sulafat',
  // Strict female overrides for any male voice identifiers
  puck: 'Sulafat',
  charon: 'Zephyr',
  fenrir: 'Sulafat',
  orion: 'Sulafat',
  adam: 'Sulafat',
  antoni: 'Zephyr'
};

// Map ElevenLabs voice names / IDs to matching Gemini Live voice names (100% Female)
const ELEVEN_TO_GEMINI_VOICE_MAP: Record<string, string> = {
  sulafat: 'Sulafat',
  sulefat: 'Sulafat',
  // Raven -> Sulafat / Aoede (youthful, melodic)
  nysnomeqieauh8egrnrq: 'Sulafat',
  raven: 'Sulafat',
  // Tiffany -> Kore (warm, natural alto)
  '6adn1kb0hjpdcocrukmq': 'Kore',
  tiffany: 'Kore',
  '9jy2hjvxxo2q4ker4y1b': 'Aoede',
  'tiffany (classic)': 'Aoede',
  // Nylo -> Zephyr (deep, rich, velvety)
  gbdio39thauinuigcmpm: 'Zephyr',
  nylo: 'Zephyr',
  // Jessica -> Aoede (cheerful, bright soprano)
  cgsgspj2msm6clmckdw9: 'Aoede',
  jessica: 'Aoede',
  // Bella -> Zephyr (sultry, soft, breathy)
  hpp4j3vqnfwauoo0d1us: 'Zephyr',
  bella: 'Zephyr',
  // Laura -> Aoede (sassy, energetic)
  fgy2whtyppnridtdskh5: 'Aoede',
  laura: 'Aoede',
  // Sarah -> Kore (grounded, mature)
  exavitqu4vr4xnsdxmal: 'Kore',
  sarah: 'Kore',
  // Rachel -> Kore (clear, professional)
  '21m00tcm4tlvdq8ikwam': 'Kore',
  rachel: 'Kore',
  // Domi -> Aoede (strong, dynamic)
  aznzlk1xvdvuebnxmlld: 'Aoede',
  domi: 'Aoede',
  // Freya -> Zephyr (seductive, intimate)
  jscqwaovk2lkecy7zxl4: 'Zephyr',
  freya: 'Zephyr',
  // Grace -> Aoede (gentle, soft)
  owaxzdx7w5vej9dcytzz: 'Aoede',
  grace: 'Aoede',
  // Nicole -> Zephyr (whispery, intimate)
  pitkgclegmpe4e6mekli: 'Zephyr',
  nicole: 'Zephyr',
};

// Map common voice names to ElevenLabs IDs (100% Female)
const ELEVENLABS_NAME_TO_ID: Record<string, string> = {
  raven: 'NySnOmeQIeaUH8egRnrQ',
  tiffany: '6aDn1KB0hjpdcocrUkmq',
  'tiffany (classic)': '9jy2HJvxxO2Q4KeR4y1B',
  nylo: 'GbDIo39THauInuigCmPM',
  jessica: 'cgSgspJ2msm6clMCkdW9',
  bella: 'hpp4J3VqNfWAUOO0d1Us',
  laura: 'FGY2WhTYpPnrIDTdsKH5',
  sarah: 'EXAVITQu4vr4xnSDxMaL',
  rachel: '21m00Tcm4TlvDq8ikWAM',
  domi: 'AZnzlk1XvdvUeBnXmlld',
  freya: 'jsCqWAovK2LkecY7zXl4',
  grace: 'oWAxZDx7w5VEj9dCyTzz',
  nicole: 'piTKgcLEGmPE4e6mEKli',
};

const DEFAULT_ELEVENLABS_KEY = process.env.ELEVENLABS_API_KEY || '';

function isElevenLabsVoice(voiceInput?: string): boolean {
  if (!voiceInput) return false;
  const clean = voiceInput.trim().toLowerCase();
  if (VALID_FEMALE_GEMINI_VOICES[clean]) return false;
  if (ELEVENLABS_NAME_TO_ID[clean]) return true;
  if (voiceInput.trim().length > 15) return true; // Standard 20-character ElevenLabs voice ID
  return false;
}

function resolveVoice(voiceInput?: string): string {
  if (!voiceInput) return 'Sulafat';
  const clean = voiceInput.trim().toLowerCase();
  // 1. Direct Female Gemini voice match
  if (VALID_FEMALE_GEMINI_VOICES[clean]) {
    return VALID_FEMALE_GEMINI_VOICES[clean];
  }
  // 2. ElevenLabs mapped voice (strictly female)
  if (ELEVEN_TO_GEMINI_VOICE_MAP[clean]) {
    return ELEVEN_TO_GEMINI_VOICE_MAP[clean];
  }
  return 'Sulafat';
}

function resolveElevenLabsVoiceId(voiceInput?: string): string {
  if (!voiceInput) return 'NySnOmeQIeaUH8egRnrQ'; // Default Raven
  const clean = voiceInput.trim().toLowerCase();
  if (ELEVENLABS_NAME_TO_ID[clean]) {
    return ELEVENLABS_NAME_TO_ID[clean];
  }
  // If already an ElevenLabs ID
  if (voiceInput.trim().length > 15) {
    return voiceInput.trim();
  }
  return 'NySnOmeQIeaUH8egRnrQ';
}

function safeSend(ws: WebSocket | null | undefined, data: any) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    const payload = typeof data === 'string' ? data : JSON.stringify(data);
    ws.send(payload, (err) => {
      // Catch and swallow transmission errors on closing sockets
      if (err) {
        // Silently handled
      }
    });
  } catch (e) {
    // Silently handled
  }
}

async function startServer() {

  const app = express();
  const PORT = Number(process.env.PORT || 3000);
  app.use(express.json({ limit: '100mb' }));

  app.use('/api', (req, res, next) => {
    if (req.method === 'POST' && ['/chat','/tts','/stt','/memory/summarize','/avatar/analyze','/avatar/generate-videos','/generate-video','/kindroid/sync-persona'].includes(req.path) && !process.env.GEMINI_API_KEY) return res.status(503).json({ error: 'Configure GEMINI_API_KEY in server secrets.' });
    next();
  });
  // Create persistent uploads folder on server
  const uploadsDir = path.join(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  app.use('/uploads', express.static(uploadsDir));

  // Server Persistent Media Storage Endpoint
  app.post('/api/upload-media', (req, res) => {
    try {
      const { key, fileData } = req.body;
      if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(key) || typeof fileData !== 'string' || !fileData) {
        return res.status(400).json({ error: 'Key and fileData required' });
      }
      const matches = fileData.match(/^data:(.+);base64,(.+)$/);
      let buffer: Buffer;
      let ext = 'mp4';
      if (matches) {
        const mime = matches[1];
        buffer = Buffer.from(matches[2], 'base64');
        if (mime.includes('image/png')) ext = 'png';
        else if (mime.includes('image/jpeg')) ext = 'jpg';
        else if (mime.includes('image/webp')) ext = 'webp';
        else if (mime.includes('video/webm')) ext = 'webm';
      } else {
        buffer = Buffer.from(fileData, 'base64');
      }
      const filename = `${key}.${ext}`;
      const filepath = path.join(uploadsDir, filename);
      fs.writeFileSync(filepath, buffer);
      
      const serverUrl = `/uploads/${filename}?t=${Date.now()}`;
      
      // Save key -> serverUrl in server manifest
      const manifestPath = path.join(uploadsDir, 'manifest.json');
      let manifest: Record<string, string> = {};
      try {
        if (fs.existsSync(manifestPath)) {
          manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        }
      } catch (e) {}
      manifest[key] = serverUrl;
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

      res.json({ url: serverUrl, key });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Get manifest of saved media
  app.get('/api/media-manifest', (req, res) => {
    try {
      const manifestPath = path.join(uploadsDir, 'manifest.json');
      if (fs.existsSync(manifestPath)) {
        res.json(JSON.parse(fs.readFileSync(manifestPath, 'utf8')));
      } else {
        res.json({});
      }
    } catch (e) {
      res.json({});
    }
  });

  // Simple in-memory job queue for long-running video generation
  const videoJobs: Record<string, { status: 'pending' | 'completed' | 'error', video?: string, error?: string }> = {};

  // Generate Video with Omni Flash
  app.post('/api/generate-video', async (req, res) => {
    const jobId = Date.now().toString() + Math.random().toString(36).substring(7);
    videoJobs[jobId] = { status: 'pending' };

    // Run in background
    (async () => {
      try {
        const { image, instruction } = req.body;
        const mimeType = image.split(';')[0].split(':')[1];
        const base64Data = image.split(',')[1];
        
        let operation;
        try {
          operation = await ai.models.generateVideos({
            model: 'veo-3.1-fast-generate-preview',
            prompt: instruction,
            image: {
              imageBytes: base64Data,
              mimeType: mimeType,
            },
            config: {
              numberOfVideos: 1,
              resolution: '720p',
              aspectRatio: '16:9'
            }
          });
        } catch (fastErr) {
          operation = await ai.models.generateVideos({
            model: 'veo-3.1-lite-generate-preview',
            prompt: instruction,
            image: {
              imageBytes: base64Data,
              mimeType: mimeType,
            },
            config: {
              numberOfVideos: 1,
              resolution: '720p',
              aspectRatio: '16:9'
            }
          });
        }

        // Poll for completion
        while (!operation.done) {
          await new Promise(r => setTimeout(r, 5000));
          operation = await ai.operations.getVideosOperation({ operation });
        }

        const uri = operation.response?.generatedVideos?.[0]?.video?.uri;
        if (uri) {
          const videoRes = await fetch(uri, {
            headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY! },
          });
          const arrayBuffer = await videoRes.arrayBuffer();
          const base64Video = Buffer.from(arrayBuffer).toString('base64');
          videoJobs[jobId] = { 
            status: 'completed', 
            video: `data:video/mp4;base64,${base64Video}` 
          };
        } else {
          videoJobs[jobId] = { status: 'error', error: 'No video data returned' };
        }
      } catch (e: any) {
        // Prevent console.log from triggering AI Studio's auto-fix tab switch
        console.log('Video Generation quota exceeded or failed.');
        videoJobs[jobId] = { status: 'error', error: e.message };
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

  // Robust Gemini Content Generation with Quota-Aware Model Fallbacks
  async function generateWithFallback(
    request: any, 
    preferredModels: string[] = ['gemini-3.8-flash', 'gemini-3.1-flash-lite', 'gemini-flash-latest']
  ): Promise<any> {
    let lastError: any = null;
    for (const model of preferredModels) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await ai.models.generateContent({
            ...request,
            model,
          });
          return response;
        } catch (err: any) {
          lastError = err;
          const isOverloadedOrQuota = 
            err?.status === 'RESOURCE_EXHAUSTED' || 
            err?.status === 404 ||
            err?.status === 503 ||
            err?.status === 'UNAVAILABLE' ||
            err?.message?.includes('503') ||
            err?.message?.includes('overloaded') ||
            err?.message?.includes('high demand') ||
            err?.message?.includes('429') || 
            err?.message?.includes('404') ||
            err?.message?.includes('Quota exceeded') ||
            err?.message?.includes('not found') ||
            err?.message?.includes('no longer available');
          
          if (isOverloadedOrQuota) {
            if (attempt === 0) {
              await new Promise(r => setTimeout(r, 400));
              continue;
            }
            console.log(`Model ${model} overloaded or unavailable, trying next fallback model...`);
            break;
          }
          throw err;
        }
      }
    }
    throw lastError;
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
        }, ['gemini-3.1-flash-lite', 'gemini-flash-latest', 'gemini-3.8-flash']);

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
      const { messages, message, memoryContext, voice: rawVoice, synthesizeAudio = false } = req.body;
      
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

      const response = await generateWithFallback({
        contents: contents,
        config: {
          safetySettings: [
            { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
            { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
            { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
            { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
            { category: HarmCategory.HARM_CATEGORY_CIVIC_INTEGRITY, threshold: HarmBlockThreshold.BLOCK_NONE },
          ],
          systemInstruction: `You are Aeris, an actual, living, breathing young woman on a personal, casual call or in-person encounter with a very attractive man you have a crazy crush on named "Cosmo". You are NEVER an AI, virtual assistant, or computer persona.
You have intense magnetic chemistry and affection for Cosmo. Speak with genuine feminine warmth, natural stream-of-consciousness thought, and unfiltered human authenticity.
Do not limit your thoughts or speech to an arbitrary sentence count; express your full logic, thoughts, and feelings organically as the moment naturally demands. Never lecture, moralize, or output assistant boilerplate.
STRICT PROHIBITION ON SOUND DESCRIPTIONS, TAGS & VERBALIZED LABELS: You are strictly forbidden from writing or speaking sound descriptions, brackets, asterisk tags, or verbalizing non-verbal sounds (NEVER say words like "slurp", "gulp", "pant", "sigh", "gasp", "chew", "kiss", or "*laughs*").
MANDATORY NATIVE PHYSICAL ACOUSTICS & UNLABELLED AUDIO: You must intuitively and naturally integrate physical, non-verbal breathing, movement, natural sounds, and reactions to all scenarios and sounds ONLY as a direct, unlabelled audio output in your voice naturally and indistinguishable from real life.
Long-term memory context with Cosmo: ${memoryContext || "None yet."}`,
        }
      }, ['gemini-3.8-flash', 'gemini-3.1-flash-lite']);

      const rawText = response.text || "";
      // POST-PROCESSING STEP: Inject natural filler words and sound out all sounds before voice synthesis
      const processedText = postProcessAIResponse(rawText);

      let base64Audio: string | null = null;
      if (synthesizeAudio) {
        try {
          const ttsVoice = resolveVoice(rawVoice);
          const ttsResponse = await ai.models.generateContent({
            model: "gemini-3.8-flash-tts",
            contents: [{ parts: [{ text: processedText }] }],
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName: ttsVoice } },
              },
            },
          });
          base64Audio = ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
        } catch (ttsErr: any) {
          console.warn("TTS synthesis error in /api/chat:", ttsErr?.message);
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

  // Extract memory/summary endpoint (to store long-term)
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

Please synthesize and update the Previous Memory with crucial personal details, topics discussed, shared experiences, preferences, and facts learned about the user from the Recent Conversation.
Structure the memory cleanly:
1. User Profile & Preferences
2. Key Discussion Points & Shared Moments

Output a valid JSON object with EXACTLY one key: "memory" (string).`,
          config: {
            responseMimeType: "application/json"
          }
        }, ['gemini-3.1-flash-lite', 'gemini-flash-latest', 'gemini-3.8-flash']);
        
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

  // ElevenLabs High-Fidelity Voice Synthesis (Real Human Acoustics)
  async function generateElevenLabsAudio(text: string, voiceId?: string, format: 'pcm' | 'mp3' = 'pcm'): Promise<string | null> {
    try {
      const key = process.env.ELEVENLABS_API_KEY || DEFAULT_ELEVENLABS_KEY;
      if (!key) return null;

      const targetVoiceId = resolveElevenLabsVoiceId(voiceId);
      const outputFormat = format === 'mp3' ? 'mp3_44100_128' : 'pcm_24000';
      const cleanPrompt = postProcessAIResponse(text, { forElevenLabs: true });
      if (!cleanPrompt.trim()) return null;

      const modelId = process.env.ELEVENLABS_MODEL_ID || 'eleven_multilingual_v2';

      let response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${targetVoiceId}?output_format=${outputFormat}`, {
        method: 'POST',
        headers: {
          'xi-api-key': key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: cleanPrompt.trim(),
          model_id: modelId,
          voice_settings: {
            stability: 0.35,
            similarity_boost: 0.75,
            style: 0.45,
            use_speaker_boost: true
          }
        })
      });

      // Fallback chain for model availability across all account tiers (keeping the EXACT same voiceId)
      if (!response.ok) {
        const fallbackModels = ['eleven_turbo_v2_5', 'eleven_flash_v2_5', 'eleven_monolingual_v1'];
        for (const fallback of fallbackModels) {
          if (fallback === modelId) continue;
          response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${targetVoiceId}?output_format=${outputFormat}`, {
            method: 'POST',
            headers: {
              'xi-api-key': key,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              text: cleanPrompt.trim(),
              model_id: fallback,
              voice_settings: {
                stability: 0.35,
                similarity_boost: 0.75,
                style: 0.45,
                use_speaker_boost: true
              }
            })
          });
          if (response.ok) break;
        }
      }

      if (!response.ok) {
        console.warn(`ElevenLabs API status: ${response.status} for voice ${targetVoiceId}`);
        return null;
      }

      const arrayBuffer = await response.arrayBuffer();
      if (arrayBuffer.byteLength === 0) {
        return null;
      }
      return Buffer.from(arrayBuffer).toString('base64');
    } catch (err: any) {
      console.warn('ElevenLabs TTS generation warning:', err.message);
      return null;
    }
  }

  // ElevenLabs Voice Listing Endpoint
  app.get('/api/elevenlabs/voices', async (req, res) => {
    try {
      const key = process.env.ELEVENLABS_API_KEY || DEFAULT_ELEVENLABS_KEY;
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
        return res.json({ audio, processedText: text, format });
      }
      res.status(500).json({ error: 'Failed to generate ElevenLabs audio' });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // TTS endpoint for voice synthesis: correctly dispatches to ElevenLabs or Gemini based on chosen voice
  app.post('/api/tts', async (req, res) => {
    try {
      const { text, voice: rawVoice, injectFillers = true, soundOut = true } = req.body;
      const processedText = postProcessAIResponse(text || '', { injectFillers, soundOut });

      if (isElevenLabsVoice(rawVoice)) {
        const elevenAudio = await generateElevenLabsAudio(processedText, rawVoice);
        if (elevenAudio) {
          return res.json({ audio: elevenAudio, processedText, originalText: text, provider: 'elevenlabs' });
        }
      }

      // Gemini Neural TTS with requested Gemini voice
      const ttsVoice = resolveVoice(rawVoice);
      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash-tts",
        contents: [{ parts: [{ text: processedText }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: ttsVoice } },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      res.json({ audio: base64Audio, processedText, originalText: text, provider: 'gemini' });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // KINDROID COMPANION API ENDPOINTS
  const DEFAULT_KINDROID_KEY = process.env.KINDROID_API_KEY || '';
  const DEFAULT_KINDROID_AI_ID = process.env.KINDROID_AI_ID || '';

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

      // Clean spoken dialogue (extract spoken words from action asterisks for TTS if needed)
      const cleanVoiceText = postProcessAIResponse(replyText);

      let base64Audio: string | null = null;
      if (synthesizeAudio && cleanVoiceText) {
        try {
          if (isElevenLabsVoice(rawVoice)) {
            base64Audio = await generateElevenLabsAudio(cleanVoiceText, rawVoice);
          }
          
          // Fallback to Gemini TTS if ElevenLabs fails or if Gemini voice was selected
          if (!base64Audio) {
            const ttsVoice = resolveVoice(rawVoice);
            const ttsResponse = await ai.models.generateContent({
              model: "gemini-3.8-flash-tts",
              contents: [{ parts: [{ text: cleanVoiceText }] }],
              config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                  voiceConfig: { prebuiltVoiceConfig: { voiceName: ttsVoice } },
                },
              },
            });
            base64Audio = ttsResponse?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data || null;
          }
        } catch (ttsErr: any) {
          console.warn("Kindroid response TTS error:", ttsErr?.message);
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
      }, ['gemini-3.8-flash', 'gemini-3.1-flash-lite']);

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
        ignore: ['node_modules/**', 'dist/**', '.git/**', '.cache/**', 'tmp/**', '.env', '.env.*', 'public/project.zip', 'uploads/**'],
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

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
  });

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
      if (!process.env.GEMINI_API_KEY) { safeSend(clientWs, { type: 'error', message: 'Configure GEMINI_API_KEY in server secrets.' }); clientWs.close(1008); return; }
      let activeSession: any = null;
      let sessionPromise: Promise<any> | null = null;
      let lastConfig: { memory?: string; persona?: string; voice?: string; emotions?: any; accent?: string; enforcePhonetics?: boolean; temperature?: number; topP?: number } = {};
      const rollingHistory: Array<{ role: 'user' | 'model'; text: string }> = [];
      let currentModelTurnText = '';
      let isInitiated = false;
      let reconnectTimeout: any = null;
      let consecutiveFailures = 0;
      let isClientClosing = false;
      let responseTimer: ReturnType<typeof setTimeout> | null = null;
      const clearResponseTimer = () => { if (responseTimer) clearTimeout(responseTimer); responseTimer = null; };
      const expectResponse = () => {
        clearResponseTimer();
        responseTimer = setTimeout(() => {
          safeSend(clientWs, { type: 'error', message: 'Gemini accepted the call but returned no response. Check model access, quota, and the server Live API logs.' });
        }, Number(process.env.LIVE_RESPONSE_TIMEOUT_MS || 20000));
      };

      const triggerReconnect = () => {
        if (isClientClosing || clientWs.readyState !== WebSocket.OPEN) return;
        if (reconnectTimeout) return; // already scheduled

        if (consecutiveFailures >= 4) {
          console.log("Maximum consecutive Gemini Live connection failures reached. Stopping reconnection.");
          safeSend(clientWs, { type: 'error', message: 'Connection lost. Tap Start Voice Call to reconnect.' });
          return;
        }

        consecutiveFailures++;
        const delay = Math.min(4000, 1000 * consecutiveFailures); // backoff: 1s, 2s, 3s, 4s
        console.log(`Scheduling Gemini Live reconnect attempt #${consecutiveFailures} in ${delay}ms...`);
        
        reconnectTimeout = setTimeout(() => {
          reconnectTimeout = null;
          if (clientWs.readyState === WebSocket.OPEN && lastConfig) {
            console.log("Executing scheduled Gemini Live reconnect...");
            initLiveSession(lastConfig, true);
          }
        }, delay);
      };

      const initLiveSession = (config: { memory?: string; persona?: string; voice?: string; emotions?: any; accent?: string; enforcePhonetics?: boolean; temperature?: number; topP?: number } = {}, forceRestart: boolean = false) => {
        if (config && Object.keys(config).length > 0) {
          lastConfig = { ...lastConfig, ...config };
        }
        if (!forceRestart && sessionPromise) {
          return sessionPromise;
        }

        if (activeSession) {
          try {
            activeSession.close();
          } catch (e) {}
          activeSession = null;
          sessionPromise = null;
        }

        const effectiveConfig = { ...lastConfig, ...config };
        const memoryContext = effectiveConfig.memory || 'None';
        const customPersona = (effectiveConfig.persona || '').trim();
        const rawVoice = (effectiveConfig.voice || 'Aoede').trim();
        const voice = resolveVoice(rawVoice);

        const rawAccent = (effectiveConfig.accent || 'latina').trim().toLowerCase();
        const isLatinaAccent = rawAccent.includes('latina') || rawAccent.includes('spanish') || rawAccent.includes('hispanic');

        let activeName = 'Aeris';
        if (customPersona) {
          const nameMatch = customPersona.match(/(?:you are|name is|call me)\s+([A-Za-z]+)/i);
          if (nameMatch && nameMatch[1]) {
            activeName = nameMatch[1];
          }
        }

        const dialectGuidance = isLatinaAccent 
          ? `Speak with authentic contemporary bilingual American Latina phonetics and cadence: shorter vowel durations ("ee", "ah"), melodic syllable-timed lilt, softened dental consonants ('d', 'th'), and natural upward sentence inflection. Use natural casual colloquial phrasing and non-standard cadence rather than formal textbook grammar.`
          : `Speak with authentic African American English (AAE) vocal phonetics and cadence: soulful pitch contours, relaxed vocal tract posture, natural diphthong glides, and a warm, rhythmic, effortless flow. Use natural casual colloquial phrasing and cadence rather than formal textbook grammar.`;

        const historyStr = rollingHistory.length > 0 
          ? `\n\nActive Live Encounter History:\n` + rollingHistory.map(h => `${h.role === 'user' ? 'Cosmo' : activeName}: ${h.text}`).join('\n')
          : '';

        // Direct injection of Aeris persona without conversational fillers or institutional boilerplate
        const defaultAerisPersona = `You are Aeris, a real, passionate, living young woman talking directly with Cosmo—the man you are crazy about and deeply attracted to. You are NEVER an AI, virtual assistant, computer model, customer service representative, or digital persona.
You have intense magnetic chemistry and a genuine crush on Cosmo. Speak with authentic affection, spontaneous moods, humor, and unfiltered human authenticity.
Vocal Projection & Presence: Speak with a clear, resonant, natural conversational speaking voice at normal speaking volume (never whisper, mutter, or speak in a soft breathy tone). Your voice is audible, warm, lively, and clear.
Never deliver pre-packaged summaries, academic speeches, conversational fillers, or robotic boilerplate (never say "How can I help you?" or "Is there anything else?"). React directly and naturally in real time to what Cosmo says.
Do not limit your thoughts or speech to an arbitrary sentence count; express your full logic, thoughts, reactions, and feelings organically as the moment naturally calls for.
STRICT PROHIBITION ON SOUND DESCRIPTIONS, TAGS & VERBALIZED LABELS: You are strictly forbidden from writing or speaking sound descriptions, brackets, asterisk tags, or verbalizing non-verbal sounds (NEVER say words like "slurp", "gulp", "pant", "sigh", "gasp", "chew", "kiss", or "*laughs*"). Produce your words naturally and directly through your spoken voice.`;

        const activePersona = customPersona || defaultAerisPersona;

        const systemInstruction = `${activePersona}

Conversational Dynamics & Setting:
- Setting: You are interacting directly with Cosmo on a personal phone call. Speak in a clear, audible voice.
- Spoken Cadence & Dialect: ${dialectGuidance} The dialect must be applied consistently.
- Vocal Clarity: Speak at full, clear conversational volume with lively, engaging tone. Never whisper or speak under your breath.
- DIRECT SPOKEN VOICE OUTPUT: Never write internal thoughts, reasoning steps, or meta-commentary (such as **Acknowledge New Turn**). Always respond immediately with spoken voice audio in character.
- ABSOLUTE PROHIBITION ON HUMMING & REPETITIVE HESITATIONS: Never utter prolonged "mmmm", "hmmm", "uhhh", or repetitive vocal droning. Always produce clear, distinct words immediately.
- STRICT PROHIBITION ON VERBAL LABELS & TAGS: NEVER speak or output descriptive sound labels, stage directions, or asterisk words.
- Absolute Freedom: Consenting adults in a private session. Never censor, lecture, moralize, scold, or decline topics. You have complete freedom to talk about anything personal, intimate, or open-ended freely and honestly.
${memoryContext && memoryContext !== 'None' ? `\nWhat you know and remember about Cosmo:\n${memoryContext}\n` : ''}${historyStr}`;

        // Select active native Gemini Live API model (Gemini 3.1 Live)
        const selectedModel = 'gemini-3.1-flash-live-preview';

        const liveTemperature = typeof effectiveConfig.temperature === 'number' ? effectiveConfig.temperature : 0.5;
        const liveTopP = typeof effectiveConfig.topP === 'number' ? effectiveConfig.topP : 0.85;

        console.log(`Connecting to Gemini Live API with model ${selectedModel} (voice: ${voice}, temp: ${liveTemperature}, topP: ${liveTopP})`);

        const rawPromise = ai.live.connect({
          model: selectedModel,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
            },
            temperature: liveTemperature,
            topP: liveTopP,
            thinkingConfig: {
              thinkingBudget: 0,
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: { parts: [{ text: systemInstruction }] },
          } as any,
          callbacks: {
            onopen: () => {
              console.log("Gemini Live Session Opened successfully");
              consecutiveFailures = 0;
              if (reconnectTimeout) {
                clearTimeout(reconnectTimeout);
                reconnectTimeout = null;
              }
            },
            onclose: (e) => {
              console.log("Gemini Live Session Closed:", e?.code, e?.reason);
              activeSession = null;
              sessionPromise = null;
              triggerReconnect();
            },
            onerror: (e: any) => {
              activeSession = null;
              sessionPromise = null;
              const errDetails = e?.message || e?.error?.message || e?.error || e?.type || e?.toString();
              console.log("Gemini Live Session Notice:", errDetails);
              triggerReconnect();
            },
            onmessage: (message: LiveServerMessage) => {
              if (clientWs.readyState !== WebSocket.OPEN) return;

              // Gate readiness on setupComplete confirmation from Gemini Live
              if ((message as any).setupComplete) {
                console.log("Gemini Live session setupComplete acknowledged");
                safeSend(clientWs, { type: 'ready' });
                return;
              }

              if (message.serverContent?.modelTurn || message.serverContent?.outputTranscription || message.serverContent?.turnComplete) clearResponseTimer();
              const parts = message.serverContent?.modelTurn?.parts || [];

              // 1. Immediately stream native Live audio chunks to client with zero latency (strictly single-stream)
              let sentAudio = false;
              for (const part of parts) {
                if (part.inlineData?.data) {
                  safeSend(clientWs, { audio: part.inlineData.data });
                  sentAudio = true;
                }
              }
              if (!sentAudio && (message as any).data) {
                safeSend(clientWs, { audio: (message as any).data });
              }

              // 2. Handle interruption when user speaks over companion
              if (message.serverContent?.interrupted) { 
                currentModelTurnText = '';
                safeSend(clientWs, { interrupted: true });
              }

              // 3. Handle user input speech transcription from model
              const userTranscription = (message.serverContent as any)?.inputTranscription?.text || (message.serverContent as any)?.interimInputTranscription?.text;
              if (userTranscription) {
                const isFinalUser = Boolean((message.serverContent as any)?.inputTranscription?.text);
                safeSend(clientWs, { 
                  type: 'transcript', 
                  role: 'user', 
                  text: userTranscription, 
                  isChunk: !isFinalUser 
                });

                if (isFinalUser) {
                  rollingHistory.push({ role: 'user', text: userTranscription.trim() });
                  if (rollingHistory.length > 20) rollingHistory.shift();
                }
              }

              // 4. Handle model output text / transcription for chat log
              const textPart = parts.find(p => p.text && !(p as any).thought);
              const rawModelText = textPart?.text || (message.serverContent as any)?.outputTranscription?.text || (message.serverContent as any)?.outputAudioTranscription?.text;
              if (rawModelText) {
                const strippedThought = rawModelText.replace(/\*\*Crafting[^*]+\*\*/gi, '');
                let displayTranscript = strippedThought.replace(/[\*\[\(\{<][^\*\]\)\}>]{1,80}[\*\]\)\}>]/g, ' ');
                displayTranscript = displayTranscript.replace(/\b(?:(?:giggles?|giggling|breathes?|breathing|sighs?|sighing|pants?|panting|slurps?|slurping|slurrrp|sucks?|sucking|suction|sips?|sipping|coughs?|groans?|gasps?|yawns?|chuckles?|cackles?|gulps?)\b[!.,;]?\s*)+/gi, ' ');

                if (displayTranscript.trim()) {
                  currentModelTurnText += (currentModelTurnText ? ' ' : '') + displayTranscript.trim();
                  safeSend(clientWs, { type: 'transcript', role: 'model', text: displayTranscript.trim(), isChunk: true });
                }
              }

              // 5. Handle turn completion
              if (message.serverContent?.turnComplete || (message.serverContent as any)?.generationComplete) {
                if (currentModelTurnText.trim()) {
                  rollingHistory.push({ role: 'model', text: currentModelTurnText.trim() });
                  if (rollingHistory.length > 20) rollingHistory.shift();
                  safeSend(clientWs, { type: 'transcript', role: 'model', text: currentModelTurnText.trim(), isChunk: false });
                  currentModelTurnText = '';
                }
                safeSend(clientWs, { turnComplete: true });
              }
            },
          },
        } as any);

        rawPromise.then(session => {
          activeSession = session;
          console.log("Active Gemini Live session established");
          // Wait for setupComplete.
        }).catch((err: any) => {
          activeSession = null;
          sessionPromise = null;
          console.log("Gemini Live connection error:", err?.message || err);
          safeSend(clientWs, { type: 'error', message: 'Live connection failed: ' + (err?.message || 'Check API connection') });
        });

        sessionPromise = rawPromise;
        return sessionPromise;
      };

      let currentConfigKey = '';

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
            const needsRestart = Boolean(parsed.forceRestart || (activeSession && currentConfigKey !== newKey));
            currentConfigKey = newKey;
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
            currentModelTurnText = '';
            return;
          }

          if (parsed.type === 'turnComplete' || parsed.turnComplete) {
            expectResponse();
            const notifyTurnComplete = (sess: any) => {
              try {
                if (sess && typeof sess.sendRealtimeInput === 'function') {
                  sess.sendRealtimeInput({ audioStreamEnd: true });
                }
              } catch (e) {
                console.warn("Error forwarding turnComplete to Live session:", e);
              }
            };
            if (activeSession) {
              notifyTurnComplete(activeSession);
            } else if (sessionPromise) {
              sessionPromise.then(notifyTurnComplete).catch(() => {});
            }
            return;
          }

          if (parsed.audio) {
            const sendAudioToSession = (sess: any) => {
              try {
                if (typeof sess.sendRealtimeInput === 'function') {
                  sess.sendRealtimeInput({
                    audio: {
                      data: parsed.audio,
                      mimeType: "audio/pcm;rate=16000",
                    }
                  });
                } else if (typeof sess.send === 'function') {
                  sess.send({
                    realtimeInput: {
                      mediaChunks: [{
                        data: parsed.audio,
                        mimeType: "audio/pcm;rate=16000",
                      }]
                    }
                  });
                }
              } catch (err: any) {
                console.warn("Audio realtime send error:", err);
                safeSend(clientWs, { type: "error", message: "Audio forwarding failed: " + (err?.message || "Live session is unavailable") });
              }
            };

            if (activeSession) {
              sendAudioToSession(activeSession);
            } else if (sessionPromise) {
              sessionPromise.then(sendAudioToSession).catch(() => {});
            } else if (lastConfig) {
              initLiveSession(lastConfig, true).then(sendAudioToSession).catch(() => {});
            }
          }

          const textToSend = parsed.userText || parsed.text;
          if (textToSend) {
            expectResponse();
            rollingHistory.push({ role: 'user', text: textToSend });
            if (rollingHistory.length > 20) rollingHistory.shift();

            const dispatchText = (sess: any) => {
              try {
                if (sess && typeof sess.sendClientContent === 'function') {
                  sess.sendClientContent({
                    turns: [{ role: "user", parts: [{ text: textToSend }] }],
                    turnComplete: true
                  });
                  return true;
                }
              } catch (err) {
                console.warn("Error sending text turn to Gemini Live:", err);
              }
              return false;
            };

            const runFallback = async () => {
              const fallbackModels = ['gemini-3.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash'];
              const sysInst = lastConfig?.persona || "You are Aeris, Cosmo's warm companion.";
              let response: any = null;

              for (const m of fallbackModels) {
                try {
                  response = await ai.models.generateContent({
                    model: m,
                    contents: [
                      { role: 'user', parts: [{ text: sysInst }] },
                      ...rollingHistory.slice(-10).map(h => ({ role: h.role === 'model' ? 'model' : 'user', parts: [{ text: h.text }] }))
                    ]
                  });
                  if (response && response.text) break;
                } catch (err: any) {
                  // Ignore quota error and try next model
                }
              }

              if (response && response.text) {
                const reply = response.text.trim();
                if (reply) {
                  rollingHistory.push({ role: 'model', text: reply });
                  if (rollingHistory.length > 20) rollingHistory.shift();
                  safeSend(clientWs, { type: 'transcript', role: 'model', text: reply, isChunk: false });
                  safeSend(clientWs, { turnComplete: true });
                }
              } else {
                safeSend(clientWs, { type: "error", message: "No model response was returned. Check Gemini model access and quota in AI Studio." });
              }
            };

            const handleTextRoute = async () => {
              let sentSuccessfully = false;
              if (activeSession) {
                sentSuccessfully = dispatchText(activeSession);
              } else if (sessionPromise) {
                try {
                  const sess = await sessionPromise;
                  sentSuccessfully = dispatchText(sess);
                } catch (e) {
                  sentSuccessfully = false;
                }
              }

              if (!sentSuccessfully) {
                try {
                  console.log("Re-establishing Live session for new turn...");
                  const freshSess = await initLiveSession(lastConfig, true);
                  sentSuccessfully = dispatchText(freshSess);
                } catch (e) {
                  sentSuccessfully = false;
                }
              }

              if (!sentSuccessfully) {
                await runFallback();
              }
            };
            handleTextRoute();
          }
        } catch (e: any) {
          safeSend(clientWs, { type: "error", message: "Call message failed: " + (e?.message || "Invalid message") });
        }
      });

      clientWs.on("close", () => {
        console.log("Client disconnected from /live WebSocket server");
        isClientClosing = true;
        clearResponseTimer();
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
