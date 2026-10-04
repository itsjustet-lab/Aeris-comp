import React, { useState, useRef } from 'react';
import { Volume2, Check, X, Play, Square, Loader2, Music, Crown } from 'lucide-react';
import { ALL_VOICES, VoiceOption } from '../data/voices';

interface VoiceSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedVoice: string;
  onSelectVoice: (voiceId: string) => void;
  isConnected: boolean;
}

export const VoiceSelectorModal: React.FC<VoiceSelectorModalProps> = ({
  isOpen,
  onClose,
  selectedVoice,
  onSelectVoice,
  isConnected,
}) => {
  const [previewingVoice, setPreviewingVoice] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  if (!isOpen) return null;

  const voices = ALL_VOICES;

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
      const greetingText = `Hey Cosmo, this is ${v.name}. How are you doing? I'm right here with you.`;

      const res = await fetch('/api/elevenlabs/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: greetingText,
          voiceId: v.id,
          format: 'mp3',
        }),
      });

      if (!res.ok) throw new Error('ElevenLabs preview unavailable right now.');
      const data = await res.json();
      const audioBase64 = data.audio;

      if (!audioBase64) {
        throw new Error('No audio returned for preview');
      }

      const audio = new Audio(`data:audio/mp3;base64,${audioBase64}`);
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
        className="bg-zinc-900 border border-white/10 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-scaleUp"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
              <Volume2 size={20} />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                Voice Studio
                <span className="text-xs px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-500/20 to-purple-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1 font-medium">
                  <Crown size={11} className="text-amber-400" />
                  ElevenLabs Female Voices
                </span>
              </h2>
              <p className="text-xs text-zinc-400">
                Ultra-realistic female voices used across both Gemini and Kindroid engines.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onClose();
            }}
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Current Voice Banner & Call Status */}
        <div className="px-6 py-3 bg-purple-950/20 border-b border-purple-500/20 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-zinc-300">
            <span className="text-zinc-400">Active Female Voice:</span>
            <span className="font-semibold text-purple-300">{currentOption.name}</span>
            <span className="text-zinc-500">•</span>
            <span className="text-amber-400 font-medium flex items-center gap-1">
              <Crown size={11} /> ElevenLabs Human
            </span>
            <span className="text-zinc-500">•</span>
            <span className="text-zinc-400">{currentOption.style}</span>
          </div>
          {isConnected && (
            <div className="flex items-center gap-1.5 text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>Live Call Active — updates immediately!</span>
            </div>
          )}
        </div>

        {/* Voice Count Header */}
        <div className="px-6 py-2.5 border-b border-white/5 flex items-center justify-between bg-zinc-900/50 text-xs text-zinc-400">
          <span>Available Female Voices ({voices.length}):</span>
          <span className="text-[11px] text-zinc-500">Click any voice card to select</span>
        </div>

        {/* Error Notification */}
        {previewError && (
          <div className="mx-6 mt-3 px-3 py-2 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 text-xs flex items-center justify-between">
            <span>{previewError}</span>
            <button type="button" onClick={() => setPreviewError(null)} className="text-amber-400 hover:text-white">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Voice Cards Grid */}
        <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 md:grid-cols-2 gap-3.5 custom-scrollbar">
          {voices.map((v) => {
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
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white text-base">{v.name}</span>
                      <span className="flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-medium border border-amber-500/30">
                        <Crown size={9} />
                        ElevenLabs
                      </span>
                      {v.recommended && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30 font-medium">
                          Featured
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => handlePreview(v, e)}
                        disabled={isLoading}
                        className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium transition-all ${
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
                    <Music size={11} className="text-purple-400" />
                    {v.style} • {v.timbre}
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
          })}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-white/10 bg-white/[0.02] flex items-center justify-between text-xs text-zinc-400">
          <div>
            Active: <strong className="text-purple-300">{currentOption.name}</strong> ({currentOption.style})
          </div>
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onClose();
            }}
            className="px-4 py-1.5 bg-purple-600 hover:bg-purple-500 text-white font-medium rounded-xl transition-all shadow-sm"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
