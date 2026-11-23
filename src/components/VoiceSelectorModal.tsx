import React, { useState, useRef, useEffect } from 'react';
import { Volume2, Check, X, Play, Square, Loader2, Music, Sparkles, AlertCircle, Globe } from 'lucide-react';
import { ALL_VOICES, ACCENT_OPTIONS, GEMINI_LIVE_VOICES, ELEVENLABS_HUMAN_VOICES, VoiceOption } from '../data/voices';

interface VoiceSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedVoice: string;
  onSelectVoice: (voiceId: string) => void;
  isConnected: boolean;
  accent?: string;
  onSelectAccent?: (accentId: string) => void;
}

interface ElevenLabsQuotaStatus {
  available: boolean;
  characterCount: number;
  characterLimit: number;
  remainingCredits: number;
}

export const VoiceSelectorModal: React.FC<VoiceSelectorModalProps> = ({
  isOpen,
  onClose,
  selectedVoice,
  onSelectVoice,
  isConnected,
  accent = 'latina',
  onSelectAccent,
}) => {
  const [previewingVoice, setPreviewingVoice] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [elevenStatus, setElevenStatus] = useState<ElevenLabsQuotaStatus | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    fetch('/api/elevenlabs/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.remainingCredits === 'number') {
          setElevenStatus(data);
        }
      })
      .catch(() => {});
  }, [isOpen]);

  if (!isOpen) return null;

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPreviewingVoice(null);
    setPreviewLoading(null);
  };

  const handlePreview = async (v: VoiceOption, e: React.MouseEvent) => {
    e.stopPropagation();

    if (previewingVoice === v.id) {
      stopPreview();
      return;
    }

    stopPreview();
    setPreviewLoading(v.id);
    setPreviewError(null);

    try {
      const accentLines: Record<string, string> = {
        latina: `Hola Cosmo... ay, you have no idea how good it is sitting right here next to you.`,
        'african-american': `Hey Cosmo, come on closer... I been waiting all day to hear your voice.`,
        british: `Hello darling... honestly, you always know how to get my attention straight away.`,
        french: `Bonjour mon chéri... come sit beside me, tell me what is on your mind tonight.`,
        southern: `Hey there sugar... pull up a chair next to me and tell me everything.`,
        american: `Hey Cosmo, I'm sitting right here next to you. Tell me whatever is on your mind.`,
      };
      const greetingText = accentLines[accent] || accentLines.american;

      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: greetingText,
          voice: v.id,
          accent,
          isPreview: true,
          liveSync: v.provider === 'gemini',
        }),
      });

      if (!res.ok) throw new Error('Voice preview unavailable right now.');
      const data = await res.json();
      const audioBase64 = data.audio;

      if (!audioBase64) {
        throw new Error('No audio returned for preview');
      }

      const mimeType = data.mimeType || (data.provider?.startsWith('elevenlabs') ? 'audio/mpeg' : 'audio/wav');
      const audio = new Audio(`data:${mimeType};base64,${audioBase64}`);
      audioRef.current = audio;
      setPreviewingVoice(v.id);
      setPreviewLoading(null);

      audio.onended = () => {
        setPreviewingVoice(null);
        audioRef.current = null;
      };
      audio.onerror = () => {
        setPreviewingVoice(null);
        audioRef.current = null;
      };

      await audio.play();
    } catch (err: any) {
      setPreviewLoading(null);
      setPreviewingVoice(null);
      setPreviewError(err.message || 'Preview unavailable right now');
      setTimeout(() => setPreviewError(null), 4000);
    }
  };

  const currentOption = ALL_VOICES.find((v) => v.id.toLowerCase() === selectedVoice.toLowerCase() || v.name.toLowerCase() === selectedVoice.toLowerCase()) || ALL_VOICES[0];
  const currentAccentOption = ACCENT_OPTIONS.find((a) => a.id === accent) || ACCENT_OPTIONS[0];

  const renderVoiceCard = (v: VoiceOption) => {
    const isSelected = selectedVoice.toLowerCase() === v.id.toLowerCase() || selectedVoice.toLowerCase() === v.name.toLowerCase();
    const isPlaying = previewingVoice === v.id;
    const isLoading = previewLoading === v.id;

    return (
      <div
        key={v.id}
        onClick={() => {
          onSelectVoice(v.id);
        }}
        className={`group relative p-4 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
          isSelected
            ? 'bg-purple-950/40 border-purple-500/60 shadow-lg shadow-purple-900/20 ring-1 ring-purple-500/50'
            : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06] hover:border-white/20'
        }`}
      >
        <div>
          <div className="flex items-start justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-white text-base">{v.name}</span>
              <span className={`flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full font-medium border whitespace-nowrap shrink-0 ${
                v.provider === 'elevenlabs'
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  : v.isHdFree
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                  : 'bg-purple-500/20 text-purple-300 border-purple-500/30'
              }`}>
                <Volume2 size={9} />
                {v.provider === 'elevenlabs'
                  ? (elevenStatus && !elevenStatus.available ? 'ElevenLabs (0 credits)' : 'ElevenLabs Human')
                  : v.isHdFree ? 'Free HD Voice' : 'Free Gemini Live'}
              </span>
              {v.recommended && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 font-medium whitespace-nowrap shrink-0">
                  Top Pick
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={(e) => handlePreview(v, e)}
                disabled={isLoading}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
                  isPlaying
                    ? 'bg-purple-600 text-white animate-pulse'
                    : 'bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10'
                }`}
                title={isPlaying ? 'Stop Preview' : 'Audition Voice'}
              >
                {isLoading ? (
                  <Loader2 size={13} className="animate-spin text-purple-400" />
                ) : isPlaying ? (
                  <Square size={13} />
                ) : (
                  <Play size={13} />
                )}
                <span className="text-[10px] pr-0.5">{isPlaying ? 'Playing' : 'Audition'}</span>
              </button>

              {isSelected && (
                <div className="p-1 rounded-full bg-purple-600 text-white">
                  <Check size={12} />
                </div>
              )}
            </div>
          </div>

          <p className="text-xs text-purple-300/90 font-medium mb-1 flex items-center gap-1.5">
            <Music size={11} className="text-purple-400 shrink-0" />
            <span>{v.style} • {v.timbre}</span>
          </p>
          <p className="text-xs text-zinc-400 leading-relaxed mb-3">{v.description}</p>
        </div>

        <div className="flex flex-wrap gap-1 mt-auto pt-2 border-t border-white/5">
          {v.tags.map((tag) => (
            <span
              key={tag}
              className="text-[10px] px-2 py-0.5 rounded-md bg-white/5 text-zinc-400 font-medium"
            >
              {tag}
            </span>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div
      id="voice-selector-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn"
      onClick={() => {
        stopPreview();
        onClose();
      }}
    >
      <div
        id="voice-selector-modal-content"
        className="bg-zinc-900 border border-white/10 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-scaleUp"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
              <Volume2 size={20} />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white flex items-center gap-2 flex-wrap">
                Voice Studio
                <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1 font-medium whitespace-nowrap">
                  <Sparkles size={11} className="text-emerald-400" />
                  14 Free HD Gemini Voices + 10 ElevenLabs Human
                </span>
              </h2>
              <p className="text-xs text-zinc-400">
                Choose any free realistic HD female voice & accent, or use your ElevenLabs clones when credits are active.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onClose();
            }}
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Active Voice & Accent Switcher Strip */}
        <div className="px-6 py-3 bg-purple-950/20 border-b border-purple-500/20 flex flex-col gap-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-zinc-300 flex-wrap">
              <span className="text-zinc-400">Active Female Voice:</span>
              <span className="font-semibold text-purple-300">{currentOption.name}</span>
              <span className="text-zinc-500">•</span>
              <span className={`font-medium ${currentOption.provider === 'elevenlabs' ? 'text-amber-300' : 'text-emerald-400'}`}>
                {currentOption.provider === 'elevenlabs' ? 'ElevenLabs Real Human' : currentOption.isHdFree ? 'Free Gemini 3.8 HD' : 'Free Gemini Live'}
              </span>
              <span className="text-zinc-500">•</span>
              <span className="text-zinc-300">{currentAccentOption.label}</span>
            </div>
            {isConnected && (
              <div className="flex items-center gap-1.5 text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded-md border border-emerald-500/20 whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>Live Call Active — updates immediately!</span>
              </div>
            )}
          </div>

          {/* 6-Accent Selector */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
            <span className="flex items-center gap-1 text-[11px] text-zinc-400 shrink-0 mr-1">
              <Globe size={12} className="text-purple-400" />
              Accent:
            </span>
            {ACCENT_OPTIONS.map((opt) => {
              const isAct = accent === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSelectAccent?.(opt.id)}
                  title={opt.description}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-all whitespace-nowrap shrink-0 ${
                    isAct
                      ? 'bg-purple-600 border-purple-400 text-white shadow-sm'
                      : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Honest ElevenLabs Quota Notice when credits are 0 */}
        {elevenStatus && !elevenStatus.available && (
          <div className="px-6 py-2 bg-amber-500/10 border-b border-amber-500/20 flex items-center gap-2 text-[11px] text-amber-300">
            <AlertCircle size={14} className="text-amber-400 shrink-0" />
            <span>
              ElevenLabs TTS credits exhausted ({elevenStatus.characterCount.toLocaleString()} / {elevenStatus.characterLimit.toLocaleString()} used, 0 remaining). Free HD Gemini 3.8 voices below are 100% free with zero credit limits!
            </span>
          </div>
        )}

        {/* Error Notification */}
        {previewError && (
          <div className="mx-6 mt-3 px-3 py-2 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 text-xs flex items-center justify-between">
            <span>{previewError}</span>
            <button type="button" onClick={() => setPreviewError(null)} className="text-amber-400 hover:text-white">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Voice Cards Grid Grouped by Free HD vs ElevenLabs */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                Free Realistic Gemini 3.8 HD & Live Female Voices ({GEMINI_LIVE_VOICES.length})
              </h3>
              <span className="text-[11px] text-zinc-500">Click to select • Audition tests active accent</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {GEMINI_LIVE_VOICES.map(renderVoiceCard)}
            </div>
          </section>

          <section>
            <div className="flex items-center justify-between mb-3 pt-2 border-t border-white/10">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                ElevenLabs Human Clones ({ELEVENLABS_HUMAN_VOICES.length})
              </h3>
              <span className="text-[11px] text-zinc-500">
                {elevenStatus?.available ? `${elevenStatus.remainingCredits.toLocaleString()} credits left` : 'Audition plays authentic sample (credits reset monthly)'}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {ELEVENLABS_HUMAN_VOICES.map(renderVoiceCard)}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-white/10 bg-white/[0.02] flex items-center justify-between text-xs text-zinc-400">
          <div>
            Active: <strong className="text-purple-300">{currentOption.name}</strong> • <span className="text-zinc-300">{currentAccentOption.label}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onClose();
            }}
            className="px-4 py-1.5 bg-purple-600 hover:bg-purple-500 text-white font-medium rounded-xl transition-all shadow-sm whitespace-nowrap shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
