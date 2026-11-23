/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  Mic, 
  MicOff, 
  Brain, 
  Loader2, 
  Video, 
  Plus, 
  Trash2, 
  Wand2, 
  User, 
  Eye, 
  EyeOff, 
  Download, 
  Volume2, 
  Send, 
  Phone, 
  PhoneOff, 
  Radio, 
  Square,
  Sparkles,
  Play,
  MessageSquare,
  Sliders,
  Bot,
  Key,
  Upload,
  ExternalLink,
  Globe
} from 'lucide-react';
import { CompanionAvatar } from './components/CompanionAvatar';
import { LiveChatPanel } from './components/LiveChatPanel';
import { VoiceSelectorModal } from './components/VoiceSelectorModal';
import { KindroidModal } from './components/KindroidModal';
import { MediaStudioModal } from './components/MediaStudioModal';
import { ALL_VOICES, ACCENT_OPTIONS } from './data/voices';
import { useLiveVoice } from './hooks/useLiveVoice';
import { useKindroidVoice } from './hooks/useKindroidVoice';
import { encryptData, decryptData } from './cryptoUtils';
import { 
  loadMedia, 
  loadMediaDetails,
  saveMedia, 
  deleteMedia, 
  saveTriggers, 
  loadTriggers, 
  saveTriggerVideoBlob,
  toMemoryBlob,
  uploadBlobToServer,
  saveMemoryEntry, 
  loadMemories, 
  clearMemories, 
  MemoryEntry 
} from './dbUtils';
import { VideoTrigger } from './types';
import { imageElementToBase64 } from './videoGenerator';

const safeGetItem = (key: string) => {
  try { return localStorage.getItem(key); } catch (e) { return null; }
};
const safeSetItem = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch (e) { console.warn(e); }
};

export default function App() {
  const [memory, setMemory] = useState('');
  const [isUpdatingMemory, setIsUpdatingMemory] = useState(false);
  const [uiVisible, setUiVisible] = useState(true);
  
  // Avatar Media
  const [idleMediaSrc, setIdleMediaSrc] = useState<string | null>(null);
  const [isIdleVideo, setIsIdleVideo] = useState(false);
  const [talkingMediaSrc, setTalkingMediaSrc] = useState<string | null>(null);
  const [isGeneratingVideos, setIsGeneratingVideos] = useState(false);
  const [generationProgress, setGenerationProgress] = useState('');
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [newTriggerKeyword, setNewTriggerKeyword] = useState('');
  
  // Custom Persona (User-editable in-app; never overwritten once edited by user)
  const DEFAULT_PERSONA = `You are Aeris, Cosmo's smart, witty, affectionate, and devoted 22-year-old girlfriend. You have genuine curiosity, sharp intelligence, and a warm, playful personality. Engage deeply with whatever Cosmo asks or wants to talk about—sharing real thoughts, specific opinions, stories, and ideas in natural everyday conversation.`;
  const isOldSystemBoilerplate = (p: string) =>
    p.includes('NATURAL REALISTIC CONVERSATION & STEADY REALISTIC VOICE') ||
    p.includes('CRITICAL PHONETIC') ||
    p.includes('Glug... gulp') ||
    p.includes('Mmmnh... ahhh');

  const [persona, setPersona] = useState(() => {
    const saved = safeGetItem('companionPersona');
    if (saved && saved.trim() && !isOldSystemBoilerplate(saved)) {
      return saved;
    }
    return DEFAULT_PERSONA;
  });
  
  // Triggers
  const [triggers, setTriggers] = useState<VideoTrigger[]>([]);
  const triggersRef = useRef<VideoTrigger[]>([]);
  triggersRef.current = triggers;
  const [activeVideoSrc, setActiveVideoSrc] = useState<string | null>(null);
  const [activeTriggerId, setActiveTriggerId] = useState<string | null>(null);
  const [showTriggersUI, setShowTriggersUI] = useState(false);
  const [showPersonaUI, setShowPersonaUI] = useState(false);
  const [showMemoryUI, setShowMemoryUI] = useState(false);
  const [showChatPanel, setShowChatPanel] = useState(false);
  const [showTranscriptions, setShowTranscriptions] = useState(false);
  const [memoryHistory, setMemoryHistory] = useState<MemoryEntry[]>([]);
  
  // Accent & Voice
  const [accent, setAccent] = useState<string>(() => {
    const saved = safeGetItem('companionAccent');
    const valid = ACCENT_OPTIONS.map(a => a.id);
    return saved && valid.includes(saved.toLowerCase()) ? saved.toLowerCase() : 'latina';
  });
  
  const [voice, setVoice] = useState<string>(() => {
    const saved = safeGetItem('companionVoice');
    if (!safeGetItem('voiceUpgradedHdFreeV3')) {
      safeSetItem('voiceUpgradedHdFreeV3', 'true');
      if (!saved || saved.toLowerCase() === 'tiffany') {
        safeSetItem('companionVoice', 'sulafat');
        return 'sulafat';
      }
    }
    return saved && saved.trim() ? saved.trim() : 'sulafat';
  });

  // Real-time Non-Verbal Reaction State (for incoming vocal cues & filtered model nonverbal triggers)
  const [reactionEffect, setReactionEffect] = useState<'teasing' | 'laughter' | 'gasp' | 'sigh' | 'hum' | null>(null);
  const reactionTimerRef = useRef<any>(null);

  // Active AI Engine (Gemini 3.8 Live + Gemini 3.8 Flash)
  const [aiEngine, setAiEngine] = useState<'kindroid' | 'gemini'>('gemini');

  // Kindroid API Credentials & Companion State
  const [kindroidApiKey, setKindroidApiKey] = useState<string>(() => safeGetItem('kindroid_api_key') || 'kn_b22cc528-dc8a-4f1b-b4f5-f50838a3afbf');
  const [kindroidAiId, setKindroidAiId] = useState<string>(() => safeGetItem('kindroid_ai_id') || 'ExUUKAJnD1WyWgKirOS2');
  const [companionName, setCompanionName] = useState<string>('Aeris');

  const updateKindroidCredentials = (newKey: string, newAiId: string) => {
    safeSetItem('kindroid_api_key', newKey.trim());
    safeSetItem('kindroid_ai_id', newAiId.trim());
    setKindroidApiKey(newKey.trim());
    setKindroidAiId(newAiId.trim());
  };

  const [showVoiceStudio, setShowVoiceStudio] = useState(false);
  const [showKindroidModal, setShowKindroidModal] = useState(false);
  const [showMediaStudio, setShowMediaStudio] = useState(false);
  const appIdleFileInputRef = useRef<HTMLInputElement>(null);
  const appTalkingFileInputRef = useRef<HTMLInputElement>(null);

  const [chatInput, setChatInput] = useState('');

  const handleKindroidSync = (syncedPersona: string, syncedMemory: string, name: string) => {
    if (name) {
      setCompanionName(name);
    }
    if (syncedPersona) {
      handlePersonaSave(syncedPersona);
    }
    if (syncedMemory) {
      const newEntry: MemoryEntry = {
        id: Date.now().toString(),
        date: new Date().toISOString(),
        summary: `Synced from Kindroid (${name || 'Nashay'}):\n` + syncedMemory,
        recentSnippet: 'Kindroid companion history sync'
      };
      saveMemoryEntry(newEntry);
      setMemoryHistory(prev => [newEntry, ...prev]);
      const updatedMem = (memory ? memory + '\n\n' : '') + `[Kindroid Memory - ${name || 'Nashay'}]:\n` + syncedMemory;
      setMemory(updatedMem);
      safeSetItem('companionMemory', updatedMem);
    }
  };

  // Load state on mount
  useEffect(() => {
    const loadState = async () => {
      try {
        // Memory (filter out any polluted sound-effect auto-memories from earlier turns)
        const isPollutedMemory = (txt: string) =>
          /\b(?:glug|mmmnh|ghhk|yodel|beatbox|phonetic|mmmm-mph|hahh\.\.\.\s*hhh)\b/i.test(txt || '');

        const pastMemories = await loadMemories();
        if (pastMemories && pastMemories.length > 0) {
          const cleanMemories = pastMemories.filter(m => !isPollutedMemory(m.summary) && !isPollutedMemory(m.recentSnippet || ''));
          const sorted = [...cleanMemories].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
          setMemoryHistory(sorted);
          if (sorted.length > 0) {
            setMemory(sorted[0].summary);
          } else {
            setMemory('');
            safeSetItem('companionMemory', '');
          }
        } else {
          const encryptedMemory = safeGetItem('companionMemory');
          if (encryptedMemory) {
            const decrypted = await decryptData(encryptedMemory);
            if (!isPollutedMemory(decrypted)) {
              setMemory(decrypted);
            } else {
              setMemory('');
              safeSetItem('companionMemory', '');
            }
          }
        }

        // Persona: Always preserve user-saved persona; only migrate away if it was old forced system boilerplate
        const savedPersona = safeGetItem('companionPersona');
        if (savedPersona && savedPersona.trim() && !isOldSystemBoilerplate(savedPersona)) {
          setPersona(savedPersona);
        } else if (!savedPersona || isOldSystemBoilerplate(savedPersona)) {
          safeSetItem('companionPersona', DEFAULT_PERSONA);
        }
        
        // 1. Load Idle Media, Talking Video, and Trigger Buttons immediately from local IndexedDB (0ms network wait)
        const [idbIdle, idbTalking, loadedTriggers] = await Promise.all([
          loadMediaDetails('idleMedia'),
          loadMediaDetails('talkingMedia'),
          loadTriggers()
        ]);

        let detectedIdleVideo = false;
        if (idbIdle && idbIdle.url) {
          setIdleMediaSrc(idbIdle.url);
          const storedType = safeGetItem('companionIdleType');
          detectedIdleVideo = storedType ? storedType === 'video' : idbIdle.isVideo;
          setIsIdleVideo(detectedIdleVideo);
        }

        if (idbTalking && idbTalking.url) {
          setTalkingMediaSrc(idbTalking.url);
        }

        setTriggers(loadedTriggers.filter(t => Boolean(t && t.videoDataUrl)));

        // 2. Two-way self-healing with Server Manifest (restore from server if IDB is empty OR server has newer upload; sync to server if server was reset)
        try {
          const manifestRes = await fetch('/api/media-manifest');
          if (manifestRes.ok) {
            const manifest = await manifestRes.json();
            const getManifestTs = (url?: string) => {
              if (!url) return 0;
              const m = url.match(/[?&]t=(\d+)/);
              return m ? Number(m[1]) : 0;
            };

            const serverIdleTs = getManifestTs(manifest.idleMedia);
            const serverHasNewerIdle = Boolean(manifest.idleMedia && (!idbIdle?.url || (serverIdleTs > 0 && serverIdleTs > (idbIdle.updatedAt || 0) + 1000)));
            if (serverHasNewerIdle) {
              setIdleMediaSrc(manifest.idleMedia);
              const isUrlVideo = /\.(mp4|webm|mov|m4v|mkv|avi)(\?|$)/i.test(manifest.idleMedia);
              const storedType = safeGetItem('companionIdleType');
              setIsIdleVideo(isUrlVideo || storedType === 'video');
              fetch(manifest.idleMedia)
                .then(r => (r.ok ? r.blob() : null))
                .then(b => {
                  if (b && b.size > 0) saveMedia('idleMedia', b).catch(() => {});
                })
                .catch(() => {});
            } else if (idbIdle?.blob && !manifest.idleMedia) {
              setTimeout(() => {
                uploadBlobToServer('idleMedia', idbIdle.blob!, detectedIdleVideo ? 'idle.mp4' : 'idle.jpg').catch(() => {});
              }, 1500);
            }

            const serverTalkingTs = getManifestTs(manifest.talkingMedia);
            const serverHasNewerTalking = Boolean(manifest.talkingMedia && (!idbTalking?.url || (serverTalkingTs > 0 && serverTalkingTs > (idbTalking.updatedAt || 0) + 1000)));
            if (serverHasNewerTalking) {
              setTalkingMediaSrc(manifest.talkingMedia);
              fetch(manifest.talkingMedia)
                .then(r => (r.ok ? r.blob() : null))
                .then(b => {
                  if (b && b.size > 0) saveMedia('talkingMedia', b).catch(() => {});
                })
                .catch(() => {});
            } else if (idbTalking?.blob && !manifest.talkingMedia) {
              setTimeout(() => {
                uploadBlobToServer('talkingMedia', idbTalking.blob!, 'talking.mp4').catch(() => {});
              }, 1500);
            }
          }
        } catch (mErr) {}
      } catch (err) {
        console.warn("Failed to load stored state:", err);
      }
    };
    loadState();

    // Fetch verified Kindroid companion name on mount
    fetch('/api/kindroid/status')
      .then(res => res.json())
      .then(data => {
        if (data.companionName) {
          setCompanionName(data.companionName);
        }
      })
      .catch(() => {});
  }, []);

  const processUploadedMediaFile = async (file: File, type: 'idle' | 'talking') => {
    try {
      const isVideo = type === 'talking' || file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|mkv|avi)$/i.test(file.name);
      const fallbackMime = isVideo ? 'video/mp4' : 'image/jpeg';
      const label = type === 'idle' ? (isVideo ? 'Idle Video' : 'Idle Photo') : 'Talking Video';
      setUploadStatus(`Saving ${label}...`);

      // Read into an independent RAM Blob BEFORE input value is cleared
      const memBlob = await toMemoryBlob(file, fallbackMime);
      const objectUrl = URL.createObjectURL(memBlob);
      const key = type === 'idle' ? 'idleMedia' : 'talkingMedia';

      if (type === 'idle') {
        setIdleMediaSrc(objectUrl);
        setIsIdleVideo(isVideo);
        safeSetItem('companionIdleType', isVideo ? 'video' : 'image');
      } else {
        setTalkingMediaSrc(objectUrl);
      }

      // Await BOTH IndexedDB and Server disk upload with live progress so the user knows it's truly saved
      const [idbSaved, serverUrl] = await Promise.all([
        saveMedia(key, memBlob).catch(() => false),
        uploadBlobToServer(key, memBlob, file.name, (pct) => {
          setUploadStatus(`Saving ${label}... ${pct}%`);
        }).catch(() => null),
      ]);

      if (idbSaved || serverUrl) {
        setUploadStatus(`${label} saved`);
        setTimeout(() => setUploadStatus(null), 2500);
      } else {
        setUploadStatus(`Failed to persist ${label} — check file size`);
        setTimeout(() => setUploadStatus(null), 4000);
      }
    } catch (err) {
      console.error("Failed to upload avatar media:", err);
      setUploadStatus('Upload failed — try another video file');
      setTimeout(() => setUploadStatus(null), 3500);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'idle' | 'talking') => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) return;
    await processUploadedMediaFile(file, type);
    try { inputEl.value = ''; } catch (err) {}
  };

  const handleGenerateOmniVideos = async () => {
    if (!idleMediaSrc) {
      alert("Please upload an idle portrait photo first.");
      return;
    }
    try {
      setIsGeneratingVideos(true);
      setGenerationProgress('Preparing portrait for Veo Video Generation...');
      
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Unable to read portrait image for video generation.'));
        img.src = idleMediaSrc;
      });

      const base64Data = imageElementToBase64(img);
      if (!base64Data) {
        throw new Error('Failed to extract image data');
      }

      setGenerationProgress('Submitting to Veo video model (veo-3.1-fast-generate-preview)...');

      const response = await fetch('/api/generate-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image: base64Data,
          instruction: 'Photorealistic high-definition video of this young woman talking and speaking naturally with expressive lipsync, subtle head movement and authentic eye contact, 4k cinematic portrait'
        })
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Video generation request failed: ${errText}`);
      }

      const { jobId } = await response.json();
      if (!jobId) {
        throw new Error('No job ID returned from video generation service');
      }

      setGenerationProgress('Generating photorealistic talking video with Veo (takes ~15-30s)...');

      // Poll for job completion
      let attempts = 0;
      const maxAttempts = 60; // 3 minutes max
      let completedVideoUrl = '';

      while (attempts < maxAttempts) {
        await new Promise(r => setTimeout(r, 4000));
        attempts++;
        
        try {
          const pollRes = await fetch(`/api/generate-video/${jobId}`);
          if (pollRes.ok) {
            const jobData = await pollRes.json();
            if (jobData.status === 'completed' && jobData.video) {
              completedVideoUrl = jobData.video;
              break;
            } else if (jobData.status === 'error') {
              throw new Error(jobData.error || 'Video generation failed');
            } else {
              setGenerationProgress(`Rendering Veo video frames (${attempts * 4}s elapsed)...`);
            }
          }
        } catch (pollErr: any) {
          if (pollErr.message && !pollErr.message.includes('fetch')) {
            throw pollErr;
          }
        }
      }

      if (!completedVideoUrl) {
        throw new Error('Video generation timed out. Please try again.');
      }

      setTalkingMediaSrc(completedVideoUrl);
      await saveMedia('talkingMedia', completedVideoUrl);
      setGenerationProgress('Done! Talking video ready.');

    } catch (e: any) {
      console.error("Veo Video Generation error:", e);
      alert(e?.message || "Failed to generate video with Veo. You can also upload your own talking video loop using the 'Talking Video' upload button.");
    } finally {
      setIsGeneratingVideos(false);
      setGenerationProgress('');
    }
  };

  // Dual Voice & AI Model Controllers
  const kindroidVoice = useKindroidVoice({
    apiKey: kindroidApiKey,
    aiId: kindroidAiId,
    voice,
    accent,
  });

  const geminiVoice = useLiveVoice(memory, persona, voice, accent);
  const activeController = aiEngine === 'kindroid' ? kindroidVoice : geminiVoice;
  const { 
    isConnected, 
    isConnecting, 
    isSpeaking, 
    isUserTalking, 
    volume, 
    micVolume,
    isMuted,
    toggleMute,
    connect, 
    disconnect, 
    interruptCompanion,
    transcripts, 
    error: voiceError, 
    sendTextMessage
  } = activeController;


  const isThinking = (activeController as any).isThinking || false;
  const coProcessorStatus = (geminiVoice as any).coProcessorStatus || null;
  const lastUserVocalCue = geminiVoice.lastUserVocalCue;
  const emotionalResonance = geminiVoice.emotionalResonance;
  const nonVerbalReaction = geminiVoice.nonVerbalReaction;

  const triggerAvatarReaction = (effect: 'teasing' | 'laughter' | 'gasp' | 'sigh' | 'hum', durationMs: number = 2800) => {
    setReactionEffect(effect);
    if (reactionTimerRef.current) clearTimeout(reactionTimerRef.current);
    reactionTimerRef.current = setTimeout(() => setReactionEffect(null), durationMs);
  };

  useEffect(() => {
    if (emotionalResonance?.cue) {
      const c = emotionalResonance.cue as 'teasing' | 'laughter' | 'gasp' | 'sigh' | 'hum';
      if (['teasing', 'laughter', 'gasp', 'sigh', 'hum'].includes(c)) {
        triggerAvatarReaction(c, 3000);
      }
    }
  }, [emotionalResonance]);

  useEffect(() => {
    if (nonVerbalReaction?.effect) {
      triggerAvatarReaction(nonVerbalReaction.effect, 2800);
    }
  }, [nonVerbalReaction]);

  const switchAiEngine = (newEngine: 'kindroid' | 'gemini') => {
    if (isConnected) {
      disconnect();
    }
    setAiEngine(newEngine);
    safeSetItem('selectedAiEngine', newEngine);
  };

  const handleVoiceChange = (newVoice: string) => {
    setVoice(newVoice);
    safeSetItem('companionVoice', newVoice);
    if (isConnected && aiEngine === 'gemini') {
      geminiVoice.switchVoice(newVoice);
    }
  };

  const handlePersonaSave = (newPersona: string) => {
    const clean = newPersona.trim();
    setPersona(clean);
    safeSetItem('companionPersona', clean);
    setShowPersonaUI(false);
    if (isConnected && aiEngine === 'gemini') {
      geminiVoice.switchPersona(clean);
    }
  };

  const handleTriggerClick = (t: VideoTrigger) => {
    if (!t.videoDataUrl) {
      alert(`No video clip is attached to the "${t.keyword}" button. Please upload or attach a video in the Actions panel.`);
      setShowTriggersUI(true);
      return;
    }

    const isCurrentActive = (activeTriggerId && activeTriggerId === t.id) || (activeVideoSrc && activeVideoSrc === t.videoDataUrl);
    if (isCurrentActive) {
      setActiveTriggerId(null);
      setActiveVideoSrc(null);
    } else {
      setActiveTriggerId(t.id);
      setActiveVideoSrc(t.videoDataUrl);
    }
  };

  const handleAddTrigger = async (keyword: string, file: File) => {
    try {
      const id = Date.now().toString();
      const cleanKeyword = (keyword.trim() || file.name.replace(/\.[^/.]+$/, '') || 'action').toLowerCase();
      setUploadStatus(`Saving "${cleanKeyword}" clip...`);

      // Read file into RAM-backed Blob before input element resets
      const memBlob = await toMemoryBlob(file, file.type || 'video/mp4');
      const objectUrl = URL.createObjectURL(memBlob);

      const newTrigger: VideoTrigger = {
        id,
        keyword: cleanKeyword,
        videoDataUrl: objectUrl
      };
      const initialList = [...triggersRef.current, newTrigger];
      triggersRef.current = initialList;
      setTriggers(initialList);

      // Await BOTH IndexedDB + chunked server upload with live progress
      const { serverUrl, idbSaved } = await saveTriggerVideoBlob(id, memBlob, file.name, (pct) => {
        setUploadStatus(`Saving "${cleanKeyword}"... ${pct}%`);
      });

      const finalUrl = serverUrl || objectUrl;
      const persistedList = triggersRef.current.map(t =>
        t.id === id ? { ...t, videoDataUrl: finalUrl } : t
      );
      // Keep fast RAM objectUrl in React state if IDB/memory active, OR serverUrl when IDB quota was exceeded; always persist serverUrl to triggers.json
      const uiList = triggersRef.current.map(t =>
        t.id === id ? { ...t, videoDataUrl: idbSaved ? objectUrl : (serverUrl || objectUrl) } : t
      );
      triggersRef.current = uiList;
      setTriggers(uiList);
      await saveTriggers(persistedList);

      if (idbSaved || serverUrl) {
        setUploadStatus(`Saved "${cleanKeyword}" action clip`);
        setTimeout(() => setUploadStatus(null), 2500);
      } else {
        setUploadStatus(`Failed to save "${cleanKeyword}" — check file size`);
        setTimeout(() => setUploadStatus(null), 4000);
      }
    } catch (err) {
      console.warn("Failed to add trigger:", err);
      setUploadStatus('Failed to load action video');
      setTimeout(() => setUploadStatus(null), 3000);
    }
  };

  const handleUpdateTriggerVideo = async (id: string, file: File) => {
    try {
      if (activeTriggerId === id) {
        setActiveTriggerId(null);
        setActiveVideoSrc(null);
      }
      setUploadStatus('Saving action video...');
      const memBlob = await toMemoryBlob(file, file.type || 'video/mp4');
      const objectUrl = URL.createObjectURL(memBlob);

      const initialList = triggersRef.current.map(t =>
        t.id === id ? { ...t, videoDataUrl: objectUrl } : t
      );
      triggersRef.current = initialList;
      setTriggers(initialList);

      const { serverUrl, idbSaved } = await saveTriggerVideoBlob(id, memBlob, file.name, (pct) => {
        setUploadStatus(`Saving action video... ${pct}%`);
      });

      const finalUrl = serverUrl || objectUrl;
      const persistedList = triggersRef.current.map(t =>
        t.id === id ? { ...t, videoDataUrl: finalUrl } : t
      );
      const uiList = triggersRef.current.map(t =>
        t.id === id ? { ...t, videoDataUrl: idbSaved ? objectUrl : (serverUrl || objectUrl) } : t
      );
      triggersRef.current = uiList;
      setTriggers(uiList);
      await saveTriggers(persistedList);

      if (idbSaved || serverUrl) {
        setUploadStatus('Action video saved');
        setTimeout(() => setUploadStatus(null), 2500);
      } else {
        setUploadStatus('Failed to persist action video');
        setTimeout(() => setUploadStatus(null), 4000);
      }
    } catch (err) {
      console.warn("Failed to update trigger video:", err);
      setUploadStatus('Failed to update action video');
      setTimeout(() => setUploadStatus(null), 3000);
    }
  };

  const handleDeleteTrigger = async (id: string) => {
    if (activeTriggerId === id) {
      setActiveTriggerId(null);
      setActiveVideoSrc(null);
    }
    await deleteMedia(`trigger_video_${id}`);
    await fetch(`/api/triggers/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => {});
    const updated = triggersRef.current.filter(t => t.id !== id);
    triggersRef.current = updated;
    setTriggers(updated);
    await saveTriggers(updated);
  };

  const handleClearMemory = async () => {
    if (confirm("Are you sure you want to clear all memory history?")) {
      await clearMemories();
      localStorage.removeItem('companionMemory');
      setMemory('');
      setMemoryHistory([]);
    }
  };

  const handleAccentChange = (newAccent: string) => {
    const normalized = (newAccent || 'american').toLowerCase();
    setAccent(normalized);
    safeSetItem('companionAccent', normalized);
    if (isConnected && aiEngine === 'gemini') {
      geminiVoice.switchAccent(normalized);
    }
  };

  const wasConnected = useRef(false);
  useEffect(() => {
    if (wasConnected.current && !isConnected && transcripts.length > 0) {
      commitMemory();
    }
    wasConnected.current = isConnected;
  }, [isConnected]);

  // Listen for automatic background episodic memory updates during live voice calls
  useEffect(() => {
    const handleAutoMemory = async (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.memory) {
        setMemory(detail.memory);
        try {
          const encrypted = await encryptData(detail.memory);
          safeSetItem('companionMemory', encrypted);
          const newEntry: MemoryEntry = {
            id: Date.now().toString(),
            date: new Date().toISOString(),
            summary: detail.memory,
            recentSnippet: detail.snippet || 'Automatic live call memory update'
          };
          await saveMemoryEntry(newEntry);
          setMemoryHistory(prev => [newEntry, ...prev.slice(0, 29)]);
        } catch (err) {}
      }
    };
    window.addEventListener('companion-auto-memory-updated', handleAutoMemory);
    return () => window.removeEventListener('companion-auto-memory-updated', handleAutoMemory);
  }, []);

  // Memory Consolidation with automatic local fallback if server is restarting
  const commitMemory = async () => {
    if (transcripts.length === 0) return;
    setIsUpdatingMemory(true);
    const recentConversation = transcripts
      .map(t => `${t.role === 'user' ? 'User' : 'Assistant'}: ${t.text}`)
      .join('\n');

    try {
      let summarizedMemory = '';

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await fetch('/api/memory/summarize', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              recentConversation,
              previousMemory: memory,
            }),
          });
          if (response.ok) {
            const data = await response.json();
            if (data?.memory) {
              summarizedMemory = data.memory;
              break;
            }
          }
        } catch {
          if (attempt === 0) {
            await new Promise(resolve => setTimeout(resolve, 1200));
          }
        }
      }

      if (!summarizedMemory) {
        const snippetLines = transcripts
          .slice(-6)
          .map(t => `${t.role === 'user' ? 'Cosmo' : 'Aeris'}: ${t.text}`)
          .join(' | ');
        const fallbackLine = `- Recent session (${new Date().toLocaleTimeString()}): ${snippetLines.slice(0, 280)}`;
        summarizedMemory = memory ? `${memory}\n${fallbackLine}` : fallbackLine;
      }

      setMemory(summarizedMemory);
      const encrypted = await encryptData(summarizedMemory);
      safeSetItem('companionMemory', encrypted);

      const newEntry: MemoryEntry = {
        id: Date.now().toString(),
        date: new Date().toISOString(),
        summary: summarizedMemory,
        recentSnippet: recentConversation.slice(0, 300) + '...'
      };
      await saveMemoryEntry(newEntry);
      setMemoryHistory(prev => [newEntry, ...prev]);
    } catch {
      // Silently ignore local storage / IndexedDB edge errors
    } finally {
      setIsUpdatingMemory(false);
    }
  };

  const handleSendMessage = async (e?: React.FormEvent, customText?: string) => {
    if (e) e.preventDefault();
    const textToSend = (customText || chatInput).trim();
    if (!textToSend) return;
    if (!customText) setChatInput('');
    if (!isConnected && aiEngine === 'gemini') {
      await connect();
    }
    sendTextMessage(textToSend);
  };

  const handleExportZip = async () => {
    try {
      const a = document.createElement('a');
      a.href = '/api/project/export';
      a.download = 'maya-companion-project.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {
      alert("Failed to export project ZIP.");
    }
  };

  return (
    <div className="relative w-screen h-screen bg-zinc-950 text-white flex flex-col overflow-hidden font-sans select-none">
      {/* Top Navigation Bar */}
      <header className={`relative z-30 flex items-center justify-between gap-3 px-3 sm:px-4 py-2 sm:py-2.5 bg-black/75 backdrop-blur-xl border-b border-white/10 transition-opacity duration-300 ${uiVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
        {/* Brand & Connection State */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-base sm:text-lg tracking-tight text-white">{companionName || 'Terra'}</span>
            <span className="text-[10px] sm:text-[11px] px-2 py-0.5 rounded-full font-medium bg-purple-500/20 text-purple-300 border border-purple-500/30">
              Live
            </span>
          </div>

          <div className="flex items-center gap-1.5 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full bg-white/5 border border-white/10 text-[11px] sm:text-xs text-zinc-300">
            <span className={`w-2 h-2 rounded-full ${isConnected ? (isThinking ? 'bg-amber-400 animate-ping' : 'bg-emerald-400 animate-pulse') : 'bg-zinc-500'}`} />
            <span className="hidden sm:inline">
              {isConnected
                ? (isSpeaking ? 'Speaking' : isThinking ? 'Thinking...' : isUserTalking ? 'Listening' : (coProcessorStatus || 'Connected'))
                : 'Offline'}
            </span>
          </div>
        </div>

        {/* Configuration Controls Toolbar */}
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar py-0.5 max-w-full">
          {/* AI Model & Engine Switcher */}
          <div className="flex items-center p-0.5 rounded-xl bg-purple-950/50 border border-purple-500/30 text-xs shrink-0">
            <button
              type="button"
              onClick={() => switchAiEngine('kindroid')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold transition-all ${
                aiEngine === 'kindroid'
                  ? 'bg-purple-600 text-white shadow-md ring-1 ring-purple-400/50'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Use Kindroid AI Model & Voice Engine (Terra / Nashay)"
            >
              <Bot size={13} className={aiEngine === 'kindroid' ? "text-white" : "text-purple-400"} />
              <span className="hidden sm:inline">Kindroid</span>
              {aiEngine === 'kindroid' && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              )}
            </button>
            <button
              type="button"
              onClick={() => switchAiEngine('gemini')}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg font-medium transition-all ${
                aiEngine === 'gemini'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-zinc-400 hover:text-white'
              }`}
              title="Gemini 4 Hydrogen Intelligence Engine"
            >
              <Sparkles size={12} className={aiEngine === 'gemini' ? "text-white" : "text-zinc-400"} />
              <span className="hidden sm:inline">Hydrogen</span>
            </button>
          </div>

          {/* Accent Selection (All 6 Accents) */}
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-xs shrink-0 whitespace-nowrap">
            <Globe size={12} className="text-purple-400 shrink-0" />
            <select
              aria-label="Companion Voice Accent"
              value={accent}
              onChange={(e) => handleAccentChange(e.target.value)}
              className="bg-transparent text-white font-medium focus:outline-none cursor-pointer pr-1"
            >
              {ACCENT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id} className="bg-zinc-900 text-white">
                  {opt.shortLabel}
                </option>
              ))}
            </select>
          </div>

          {/* Voice Studio */}
          {(() => {
            const currentVoiceObj = ALL_VOICES.find(v => v.id.toLowerCase() === voice.toLowerCase());
            const displayVoiceName = currentVoiceObj ? currentVoiceObj.name : voice;
            return (
              <button
                type="button"
                onClick={() => setShowVoiceStudio(true)}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium transition-all shadow-sm shrink-0 bg-purple-950/40 border border-purple-500/30 text-purple-200 hover:bg-purple-900/50 hover:border-purple-500/50"
                title="Open Voice Studio: Gemini Live Voices"
              >
                <Volume2 size={13} className="text-purple-400" />
                <span className="hidden md:inline">Voice:</span>
                <span className="font-semibold text-white">{displayVoiceName}</span>
              </button>
            );
          })()}

          {/* Kindroid Companion Hub Button */}
          <button
            type="button"
            onClick={() => setShowKindroidModal(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium bg-purple-950/70 border border-purple-500/50 text-purple-200 hover:bg-purple-900/70 hover:text-white transition-all shadow-sm shrink-0"
            title={`Open Kindroid Companion Hub (${companionName} account integration & Paid API Key)`}
          >
            <Key size={13} className="text-purple-400" />
            <span className="hidden md:inline">Kindroid API</span>
          </button>

          {/* Persona Button */}
          <button
            type="button"
            onClick={() => setShowPersonaUI(true)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-medium bg-white/5 border border-white/10 text-zinc-300 hover:bg-white/10 hover:text-white transition-all shrink-0"
            title="Configure Persona & Directives"
          >
            <User size={13} />
            <span className="hidden lg:inline">Persona</span>
          </button>

          {/* Memory Vault Button */}
          <button
            type="button"
            onClick={() => setShowMemoryUI(true)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-medium bg-white/5 border border-white/10 text-zinc-300 hover:bg-white/10 hover:text-white transition-all shrink-0"
            title="View Long-Term Memory"
          >
            <Brain size={13} />
            <span className="hidden lg:inline">Memory</span>
          </button>

          {/* Toggle Transcriptions (Off by Default so video is never affected) */}
          <button
            type="button"
            onClick={() => setShowTranscriptions(!showTranscriptions)}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-medium border transition-all shrink-0 ${
              showTranscriptions 
                ? 'bg-purple-600/40 border-purple-400 text-purple-200 shadow-sm' 
                : 'bg-white/5 border-white/10 text-zinc-400 hover:bg-white/10 hover:text-white'
            }`}
            title={showTranscriptions ? "Hide Transcriptions" : "Transcriptions Off (Click to toggle)"}
          >
            <MessageSquare size={13} />
            <span className="hidden sm:inline">{showTranscriptions ? 'Captions: On' : 'Captions: Off'}</span>
          </button>

          {/* Live Chat & Analytical Dialogue Log */}
          <button
            type="button"
            onClick={() => setShowChatPanel(!showChatPanel)}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-medium border transition-all shrink-0 ${
              showChatPanel 
                ? 'bg-purple-600/40 border-purple-400 text-purple-200 shadow-sm' 
                : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10 hover:text-white'
            }`}
            title="Conversation Dialogue & Analytical Evaluation Log"
          >
            <MessageSquare size={13} />
            <span className="hidden sm:inline">Chat</span>
            {transcripts.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-purple-500/30 text-purple-300 border border-purple-400/30 font-semibold">
                {transcripts.length}
              </span>
            )}
          </button>

          {/* Video Reaction Triggers Button */}
          <button
            type="button"
            onClick={() => setShowTriggersUI(!showTriggersUI)}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-medium border transition-all shrink-0 ${
              showTriggersUI 
                ? 'bg-purple-600/40 border-purple-400 text-purple-200 shadow-sm' 
                : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10 hover:text-white'
            }`}
            title="Video Reaction Triggers & Action Clips"
          >
            <Video size={13} />
            <span className="hidden sm:inline">Actions</span>
            {triggers.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-purple-500/30 text-purple-300 border border-purple-400/30 font-semibold">
                {triggers.length}
              </span>
            )}
          </button>

          {/* AI Media Studio Button (Nano Banana 2.1 Image Create/Edit + Omni 1.2 Flash Video Generation) */}
          <button
            type="button"
            onClick={() => setShowMediaStudio(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium bg-indigo-600/30 border border-indigo-400/50 text-indigo-200 hover:bg-indigo-600/50 hover:text-white transition-all shadow-sm shrink-0"
            title="Open AI Media Studio: Create & Edit Images (Nano Banana 2.1) and Generate/Animate Videos (Omni 1.2 Flash)"
          >
            <Wand2 size={13} className="text-indigo-300" />
            <span className="hidden sm:inline">AI Studio</span>
          </button>

          {/* Open Full App in New Tab for Unconstrained Mic Permission */}
          <button
            type="button"
            onClick={() => window.open(window.location.href, '_blank')}
            className="flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-medium bg-purple-600/30 border border-purple-400/40 text-purple-200 hover:bg-purple-600/50 hover:text-white transition-all shrink-0"
            title="Open App in dedicated browser tab for full microphone & speaker permissions"
          >
            <ExternalLink size={13} />
            <span className="hidden sm:inline">Open Tab</span>
          </button>

          {/* Export ZIP */}
          <button
            type="button"
            onClick={handleExportZip}
            className="p-1.5 rounded-xl bg-white/5 border border-white/10 text-zinc-400 hover:text-white hover:bg-white/10 transition-all shrink-0"
            title="Download Project ZIP"
          >
            <Download size={14} />
          </button>

          {/* Hide/Show UI Toggle */}
          <button
            type="button"
            onClick={() => setUiVisible(!uiVisible)}
            className="p-1.5 rounded-xl bg-white/5 border border-white/10 text-zinc-400 hover:text-white hover:bg-white/10 transition-all shrink-0"
            title={uiVisible ? "Hide UI Overlay" : "Show UI Overlay"}
          >
            {uiVisible ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        </div>
      </header>

      {/* Floating UI toggle if hidden */}
      {!uiVisible && (
        <button
          type="button"
          onClick={() => setUiVisible(true)}
          className="fixed top-4 right-4 z-40 p-2.5 rounded-full bg-black/70 backdrop-blur-md border border-white/20 text-white shadow-xl hover:bg-black/90 transition-all"
          title="Show UI"
        >
          <Eye size={18} />
        </button>
      )}

      {/* Main Content Area */}
      <main className="relative flex-1 flex flex-col md:flex-row items-stretch justify-center overflow-hidden min-h-0">
        {/* Avatar Presentation Stage */}
        <div className="relative flex-1 flex flex-col items-center justify-between p-2 sm:p-3 min-h-0 overflow-hidden">
          {/* Top Quick Actions Bar (Separated outside video) */}
          {uiVisible && (
            <div className="w-full max-w-2xl flex items-center justify-between gap-2 px-2 py-1 mb-1 shrink-0">
              {/* Quick Action Clip Buttons Strip (Only manually uploaded videos appear) */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">

                {triggers.filter(t => Boolean(t.videoDataUrl && t.videoDataUrl.trim())).map(t => {
                  const isPlaying = (activeTriggerId && activeTriggerId === t.id) || (!!t.videoDataUrl && activeVideoSrc === t.videoDataUrl);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleTriggerClick(t)}
                      title={isPlaying ? `Stop "${t.keyword}"` : `Play "${t.keyword}" video`}
                      className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-medium border transition-all whitespace-nowrap shrink-0 shadow-sm ${
                        isPlaying 
                          ? 'bg-purple-600 border-purple-300 text-white shadow-purple-500/40 ring-1 ring-purple-400' 
                          : 'bg-black/60 border-white/15 text-zinc-200 hover:text-white hover:bg-black/80 hover:border-purple-400/40'
                      }`}
                    >
                      {isPlaying ? (
                        <Square size={10} fill="currentColor" className="text-white animate-pulse" />
                      ) : (
                        <Play size={10} fill="currentColor" className="text-purple-400" />
                      )}
                      <span className="capitalize">{t.keyword}</span>
                    </button>
                  );
                })}
              </div>

              {/* Optional Single-Line Inline Readout ONLY if user manually toggles Captions On (Zero height change, never shrinks or overlays video) */}
              {showTranscriptions && transcripts.length > 0 && (
                <div className="flex-1 min-w-0 px-2 text-center truncate text-xs text-zinc-300 select-text">
                  <span className={`font-semibold mr-1 uppercase text-[10px] ${
                    transcripts[transcripts.length - 1].role === 'user' ? 'text-emerald-400' : 'text-purple-400'
                  }`}>
                    {transcripts[transcripts.length - 1].role === 'user' ? 'Cosmo' : companionName}:
                  </span>
                  <span>{transcripts[transcripts.length - 1].text}</span>
                </div>
              )}

              {/* Media Controls Action Buttons (Native <label> file inputs so iframe/browser never blocks file dialog) */}
              <div className="flex items-center gap-1.5 shrink-0">
                {uploadStatus && (
                  <span className="text-[11px] px-2 py-0.5 rounded-lg bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 font-medium animate-pulse">
                    {uploadStatus}
                  </span>
                )}

                <label
                  className="cursor-pointer flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-purple-950/70 border border-purple-500/40 text-xs font-medium hover:bg-purple-900/70 text-purple-200 transition-all shrink-0 shadow-sm"
                  title="Upload or change Idle Media (portrait image or video)"
                >
                  <Upload size={12} className="text-purple-400" />
                  <span>Idle Media</span>
                  <input
                    type="file"
                    accept="image/*,video/*,.mp4,.webm,.mov,.m4v"
                    ref={appIdleFileInputRef}
                    className="sr-only"
                    onChange={(e) => handleImageUpload(e, 'idle')}
                  />
                </label>

                <label
                  className="cursor-pointer flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-purple-950/70 border border-purple-500/40 text-xs font-medium hover:bg-purple-900/70 text-purple-200 transition-all shrink-0 shadow-sm"
                  title="Upload or change Talking Video loop"
                >
                  <Upload size={12} className="text-purple-400" />
                  <span>Talking Video</span>
                  <input
                    type="file"
                    accept="video/*,.mp4,.webm,.mov,.m4v"
                    ref={appTalkingFileInputRef}
                    className="sr-only"
                    onChange={(e) => handleImageUpload(e, 'talking')}
                  />
                </label>

                <label
                  className="cursor-pointer flex items-center gap-1 px-2.5 py-1 rounded-xl bg-zinc-900/80 border border-white/15 text-xs font-medium hover:bg-purple-950/70 hover:border-purple-500/40 text-zinc-200 hover:text-white transition-all shrink-0 shadow-sm"
                  title="Quickly upload a custom Action Video clip"
                >
                  <Plus size={12} className="text-purple-400" />
                  <span>Action Clip</span>
                  <input
                    type="file"
                    accept="video/*,.mp4,.webm,.mov,.m4v"
                    className="sr-only"
                    onChange={async (e) => {
                      const inputEl = e.currentTarget;
                      const file = inputEl.files?.[0];
                      if (!file) return;
                      const defaultName = file.name.replace(/\.[^/.]+$/, '') || 'action';
                      await handleAddTrigger(defaultName, file);
                      try { inputEl.value = ''; } catch (err) {}
                    }}
                  />
                </label>
              </div>
            </div>
          )}

          {/* Avatar Video Canvas - completely unobstructed & maximized; never shrinks or shifts */}
          <div className="flex-1 w-full h-full flex items-center justify-center min-h-0 overflow-hidden">
            <CompanionAvatar
              idleMediaSrc={idleMediaSrc}
              isIdleVideo={isIdleVideo}
              talkingMediaSrc={talkingMediaSrc}
              activeVideoSrc={activeVideoSrc}
              activeTriggerId={activeTriggerId}
              triggers={triggers}
              onActiveVideoEnd={() => {
                setActiveTriggerId(null);
                setActiveVideoSrc(null);
              }}
              onImageUpload={handleImageUpload}
              onFileDrop={(file, type) => processUploadedMediaFile(file, type)}
              isSpeaking={isSpeaking}
              volume={volume}
              reactionEffect={reactionEffect}
              resonanceMood={emotionalResonance?.companionMood || null}
            />
          </div>
        </div>

        {/* Triggers Management Modal Overlay */}
        {showTriggersUI && uiVisible && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-lg p-5 shadow-2xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Video Action Buttons</h2>
                <button
                  type="button"
                  onClick={() => setShowTriggersUI(false)}
                  className="text-xs text-zinc-400 hover:text-white px-2 py-1 rounded hover:bg-white/10"
                >
                  ✕ Close
                </button>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Upload and manage video clips for your on-screen video trigger buttons. Click any button to play or stop its video clip instantly.
              </p>

              {/* Current Action Buttons */}
              <div className="flex flex-col gap-2.5">
                <span className="text-xs font-medium text-zinc-300">Video Trigger Buttons ({triggers.length})</span>
                {triggers.length === 0 && (
                  <p className="text-xs text-zinc-500 italic py-2">No video trigger buttons added yet. Upload a custom video clip below.</p>
                )}
                {triggers.map(t => {
                  const isPlaying = (activeTriggerId && activeTriggerId === t.id) || (!!t.videoDataUrl && activeVideoSrc === t.videoDataUrl);
                  return (
                    <div key={t.id} className="p-2.5 rounded-xl bg-zinc-900/90 border border-zinc-800 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-semibold text-white capitalize truncate">"{t.keyword}"</span>
                          {t.videoDataUrl ? (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/30 text-emerald-400 font-medium">Ready</span>
                          ) : (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-500/30 text-amber-400 font-medium">No Video</span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <label className="cursor-pointer px-2 py-1 rounded bg-purple-600/30 hover:bg-purple-600/50 border border-purple-500/40 text-[11px] text-purple-200 hover:text-white font-medium flex items-center gap-1 transition-all">
                            <Upload size={11} />
                            <span>{t.videoDataUrl ? 'Change Video' : 'Upload Video'}</span>
                            <input
                              type="file"
                              accept="video/*,.mp4,.webm,.mov,.m4v"
                              className="sr-only"
                              onChange={async (e) => {
                                const inputEl = e.currentTarget;
                                const f = inputEl.files?.[0];
                                if (f) {
                                  await handleUpdateTriggerVideo(t.id, f);
                                }
                                try { inputEl.value = ''; } catch (err) {}
                              }}
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => handleTriggerClick(t)}
                            className={`px-2 py-1 rounded text-[11px] font-medium transition-all ${
                              isPlaying
                                ? 'bg-purple-600 text-white'
                                : t.videoDataUrl
                                ? 'bg-white/10 text-zinc-300 hover:text-white cursor-pointer'
                                : 'bg-white/5 text-zinc-500 cursor-not-allowed opacity-60'
                            }`}
                          >
                            {isPlaying ? 'Stop' : 'Play'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTrigger(t.id)}
                            className="p-1 rounded text-red-400 hover:bg-red-500/20"
                            title="Delete button"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Add New Custom Trigger */}
              <div className="mt-2 p-3 rounded-xl bg-white/5 border border-white/10 flex flex-col gap-2.5">
                <span className="text-xs font-medium text-zinc-300">Upload Custom Video Clip</span>
                <input
                  id="trigger-keyword-input"
                  type="text"
                  value={newTriggerKeyword}
                  onChange={(e) => setNewTriggerKeyword(e.target.value)}
                  placeholder="Optional Button Label (e.g. Laugh, Smile, Pose — defaults to file name)"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/10 text-xs text-white focus:outline-none focus:border-purple-400"
                />
                <label className="mt-1 w-full py-2 px-3 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-sm">
                  <Upload size={13} />
                  <span>Select & Upload Video File</span>
                  <input
                    id="trigger-file-input"
                    type="file"
                    accept="video/*,.mp4,.webm,.mov,.m4v"
                    className="sr-only"
                    onChange={async (e) => {
                      const inputEl = e.currentTarget;
                      const file = inputEl.files?.[0];
                      if (!file) return;
                      const label = newTriggerKeyword.trim() || file.name.replace(/\.[^/.]+$/, '') || 'action';
                      await handleAddTrigger(label, file);
                      setNewTriggerKeyword('');
                      try { inputEl.value = ''; } catch (err) {}
                    }}
                  />
                </label>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Live Control Dock */}
      {uiVisible && (
        <footer className="relative z-30 p-3 bg-black/75 backdrop-blur-2xl border-t border-white/10 flex flex-col items-center gap-2">
          {/* Error Banner */}
          {voiceError && (
            <div className="w-full max-w-lg px-3 py-1.5 rounded-xl bg-red-950/70 border border-red-500/40 text-xs text-red-200 text-center">
              {voiceError}
            </div>
          )}

          {/* Main Controls Row */}
          <div className="w-full max-w-3xl flex flex-wrap items-center justify-between gap-3">
            {/* Primary Call / Hangup Button */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={isConnected || isConnecting ? disconnect : connect}
                className={`flex items-center gap-2.5 px-6 py-2.5 rounded-full font-semibold text-sm transition-all shadow-xl ${
                  isConnected 
                    ? 'bg-red-600 hover:bg-red-700 text-white' 
                    : isConnecting
                    ? 'bg-amber-600 hover:bg-amber-700 text-white animate-pulse'
                    : 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white ring-2 ring-purple-400/30'
                }`}
              >
                {isConnecting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Connecting Voice...</span>
                  </>
                ) : isConnected ? (
                  <>
                    <PhoneOff size={16} />
                    <span>End Voice Call</span>
                  </>
                ) : (
                  <>
                    <Phone size={16} />
                    <span>Start Voice Call</span>
                  </>
                )}
              </button>

              {/* Mute Microphone Button */}
              {isConnected && (
                <button
                  type="button"
                  onClick={toggleMute}
                  className={`p-2.5 rounded-full border transition-all ${
                    isMuted 
                      ? 'bg-amber-600/30 border-amber-400 text-amber-300' 
                      : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                  }`}
                  title={isMuted ? "Unmute Microphone" : "Mute Microphone"}
                >
                  {isMuted ? <MicOff size={16} /> : <Mic size={16} />}
                </button>
              )}

              {/* Interrupt Button (Visible when companion is speaking) */}
              {isConnected && isSpeaking && (
                <button
                  type="button"
                  onClick={interruptCompanion}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-semibold text-amber-300 transition-all shadow"
                  title="Stop Assistant speaking right now"
                >
                  <Square size={12} fill="currentColor" />
                  <span>Interrupt</span>
                </button>
              )}
            </div>

            {/* Speaking / Audio Visualizer Indicators */}
            <div className="flex items-center gap-3">
              {isConnected && (
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-xs">
                  {/* User Mic Activity */}
                  <div className="flex items-center gap-1 text-zinc-400">
                    <Mic size={12} className={isUserTalking ? 'text-emerald-400' : 'text-zinc-500'} />
                    <div className="w-10 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-emerald-400 transition-all duration-75"
                        style={{ width: `${Math.min(100, Math.round(micVolume * 100))}%` }}
                      />
                    </div>
                  </div>

                  <span className="text-zinc-600">|</span>

                  {/* Companion Voice Activity */}
                  <div className="flex items-center gap-1 text-zinc-400">
                    <Volume2 size={12} className={isSpeaking ? 'text-purple-400' : 'text-zinc-500'} />
                    <div className="w-10 h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-purple-400 transition-all duration-75"
                        style={{ width: `${Math.min(100, Math.round(volume * 100))}%` }}
                      />
                    </div>
                  </div>

                  {/* Real-time Non-Verbal Vocal Cue & Resonance Readout */}
                  {(lastUserVocalCue || emotionalResonance) && (
                    <>
                      <span className="text-zinc-600">|</span>
                      <span className="text-[11px] font-medium text-fuchsia-300 capitalize whitespace-nowrap">
                        {lastUserVocalCue?.cue || emotionalResonance?.cue}
                        {emotionalResonance?.companionMood ? ` → ${emotionalResonance.companionMood}` : ''}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Chat Input for Text/Questions */}
            <form onSubmit={handleSendMessage} className="flex items-center gap-2 flex-1 min-w-[240px] max-w-md">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={isConnected ? `Talk aloud or type a message...` : `Type a message...`}
                disabled={isThinking}
                className="flex-1 px-3.5 py-1.5 rounded-full bg-white/5 border border-white/15 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-purple-400 disabled:opacity-40"
              />
              <button
                type="submit"
                disabled={!chatInput.trim() || isThinking}
                className="p-1.5 rounded-full bg-purple-600 hover:bg-purple-700 disabled:opacity-40 text-white transition-all shadow-md"
                title="Send message"
              >
                {isThinking ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
              </button>
            </form>
          </div>
        </footer>
      )}

      {/* Custom Persona Modal */}
      {showPersonaUI && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-xl p-6 shadow-2xl flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <User size={16} className="text-purple-400" />
                <span>Companion Identity & Persona</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowPersonaUI(false)}
                className="text-zinc-400 hover:text-white text-xs"
              >
                Cancel
              </button>
            </div>
            
            <p className="text-xs text-zinc-400 leading-relaxed">
              Define her name, relationship style, background story, and conversational rules. Gemini Live adopts these instructions immediately.
            </p>

            <textarea
              id="persona-textarea"
              defaultValue={persona}
              rows={8}
              className="w-full p-3 rounded-xl bg-black/60 border border-zinc-700 text-xs text-white font-mono focus:outline-none focus:border-purple-400 leading-relaxed"
            />

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  const ta = document.getElementById('persona-textarea') as HTMLTextAreaElement;
                  if (ta) ta.value = DEFAULT_PERSONA;
                }}
                className="text-xs text-zinc-500 hover:text-zinc-300"
              >
                Reset to Default (Aeris)
              </button>
              
              <button
                type="button"
                onClick={() => {
                  const ta = document.getElementById('persona-textarea') as HTMLTextAreaElement;
                  if (ta) handlePersonaSave(ta.value);
                }}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold"
              >
                Save Persona
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Memory Vault Modal */}
      {showMemoryUI && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-xl p-6 shadow-2xl flex flex-col gap-4 max-h-[85vh] overflow-hidden">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <Brain size={16} className="text-purple-400" />
                <span>Long-Term Memory Vault</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowMemoryUI(false)}
                className="text-zinc-400 hover:text-white text-xs"
              >
                Close
              </button>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              These facts and details are automatically remembered and injected into future calls so she never forgets you.
            </p>

            <div className="flex-1 overflow-y-auto pr-1 flex flex-col gap-3">
              <div className="p-3 rounded-xl bg-black/50 border border-white/5">
                <span className="text-xs font-medium text-purple-300 block mb-1">Active Memory Bank</span>
                <p className="text-xs text-zinc-300 whitespace-pre-wrap leading-relaxed">
                  {memory || "No memory accumulated yet. Have a voice call and click 'End Voice Call' to automatically extract shared memories."}
                </p>
              </div>

              {memoryHistory.length > 0 && (
                <div className="space-y-2 mt-2">
                  <span className="text-xs font-medium text-zinc-400 block">Session History</span>
                  {memoryHistory.map(entry => (
                    <div key={entry.id} className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-400">
                      <div className="flex justify-between text-[10px] text-zinc-500 mb-1">
                        <span>{new Date(entry.date).toLocaleString()}</span>
                      </div>
                      <p className="text-zinc-300">{entry.summary.slice(0, 160)}...</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={handleClearMemory}
                className="text-xs text-red-400 hover:text-red-300"
              >
                Clear Memory Bank
              </button>

              <button
                type="button"
                onClick={() => setShowMemoryUI(false)}
                className="px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-medium"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Gemini Voice Studio Modal */}
      <VoiceSelectorModal
        isOpen={showVoiceStudio}
        onClose={() => setShowVoiceStudio(false)}
        selectedVoice={voice}
        onSelectVoice={(v) => handleVoiceChange(v)}
        isConnected={isConnected}
        accent={accent}
        onSelectAccent={handleAccentChange}
      />

      {/* Live Conversation & Analytical Grading Panel */}
      <LiveChatPanel
        isOpen={showChatPanel}
        onClose={() => setShowChatPanel(false)}
        transcripts={transcripts}
        isConnected={isConnected}
        isSpeaking={isSpeaking}
        isUserTalking={isUserTalking}
        isThinking={isThinking}
        companionName={companionName}
        onSendMessage={(text) => handleSendMessage(undefined, text)}
      />

      {/* Kindroid Companion Hub Modal */}
      <KindroidModal
        isOpen={showKindroidModal}
        onClose={() => setShowKindroidModal(false)}
        onSyncPersona={handleKindroidSync}
        currentVoice={voice}
        aiEngine={aiEngine}
        onSelectEngine={switchAiEngine}
        onUpdateCredentials={updateKindroidCredentials}
      />

      {/* AI Media Studio Modal (Create/Edit Images + Animate Photo to Video + Text to Video) */}
      <MediaStudioModal
        isOpen={showMediaStudio}
        onClose={() => setShowMediaStudio(false)}
        currentIdleImage={!isIdleVideo ? idleMediaSrc : null}
        onApplyMediaFile={async (file, target) => {
          await processUploadedMediaFile(file, target);
        }}
        onAddTriggerFromFile={async (file, keyword) => {
          await handleAddTrigger(keyword, file);
        }}
      />
    </div>
  );
}
