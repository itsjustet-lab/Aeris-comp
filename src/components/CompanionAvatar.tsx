import React, { useRef, useState, useEffect } from 'react';
import { Upload, ImagePlus } from 'lucide-react';
import { VideoTrigger } from '../types';

interface CompanionAvatarProps {
  idleMediaSrc: string | null;
  isIdleVideo: boolean;
  talkingMediaSrc: string | null;
  activeVideoSrc?: string | null;
  activeTriggerId?: string | null;
  triggers?: VideoTrigger[];
  onActiveVideoEnd?: () => void;
  onImageUpload: (e: React.ChangeEvent<HTMLInputElement>, type: 'idle' | 'talking') => void;
  onFileDrop?: (file: File, type: 'idle' | 'talking') => void;
  isSpeaking: boolean;
  volume: number;
  reactionEffect?: 'teasing' | 'laughter' | 'gasp' | 'sigh' | 'hum' | null;
  resonanceMood?: string | null;
}

export const CompanionAvatar: React.FC<CompanionAvatarProps> = ({ 
  idleMediaSrc, 
  isIdleVideo,
  talkingMediaSrc, 
  activeVideoSrc,
  activeTriggerId,
  onActiveVideoEnd,
  onImageUpload, 
  onFileDrop,
  isSpeaking,
  volume,
  reactionEffect = null,
  resonanceMood = null,
}) => {
  const activeActionVideoRef = useRef<HTMLVideoElement>(null);
  const idleVideoRef = useRef<HTMLVideoElement>(null);
  const talkingVideoRef = useRef<HTMLVideoElement>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  // Speech visual smoothing / hysteresis
  const [visualSpeaking, setVisualSpeaking] = useState(isSpeaking);
  const speakingTimeoutRef = useRef<any>(null);

  useEffect(() => {
    if (isSpeaking) {
      if (speakingTimeoutRef.current) {
        clearTimeout(speakingTimeoutRef.current);
        speakingTimeoutRef.current = null;
      }
      setVisualSpeaking(true);
    } else {
      speakingTimeoutRef.current = setTimeout(() => {
        setVisualSpeaking(false);
      }, 250);
    }
    return () => {
      if (speakingTimeoutRef.current) {
        clearTimeout(speakingTimeoutRef.current);
      }
    };
  }, [isSpeaking]);

  const showActive = !!activeVideoSrc || !!activeTriggerId;
  const showTalking = visualSpeaking && !showActive && !!talkingMediaSrc;
  const hasAnyMedia = !!idleMediaSrc || !!talkingMediaSrc;

  // Pre-warm and unlock videos on user interaction
  useEffect(() => {
    const handleUnlock = () => {
      if (idleVideoRef.current && isIdleVideo) {
        idleVideoRef.current.muted = true;
        idleVideoRef.current.play().catch(() => {});
      }
      if (talkingVideoRef.current && talkingMediaSrc) {
        talkingVideoRef.current.muted = true;
        talkingVideoRef.current.play().catch(() => {});
      }
    };

    window.addEventListener('click', handleUnlock, { once: true });
    window.addEventListener('touchstart', handleUnlock, { once: true });
    return () => {
      window.removeEventListener('click', handleUnlock);
      window.removeEventListener('touchstart', handleUnlock);
    };
  }, [isIdleVideo, talkingMediaSrc]);

  useEffect(() => {
    if (talkingVideoRef.current && talkingMediaSrc) {
      talkingVideoRef.current.muted = true;
      talkingVideoRef.current.play().catch(() => {});
    }
  }, [talkingMediaSrc]);

  useEffect(() => {
    if (idleVideoRef.current && isIdleVideo) {
      idleVideoRef.current.muted = true;
      idleVideoRef.current.play().catch(() => {});
    }
  }, [idleMediaSrc, isIdleVideo]);

  // Handle active action video playback and cleanup
  useEffect(() => {
    const video = activeActionVideoRef.current;
    if (!video) return;
    if (activeVideoSrc && activeVideoSrc.trim() !== '') {
      video.muted = true;
      try {
        video.currentTime = 0;
      } catch (e) {}
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [activeVideoSrc, activeTriggerId]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file && onFileDrop) {
      onFileDrop(file, !idleMediaSrc ? 'idle' : 'talking');
    }
  };

  const reactionAnimClass =
    reactionEffect === 'teasing'
      ? 'animate-companion-teasing'
      : reactionEffect === 'laughter'
      ? 'animate-companion-laughter'
      : reactionEffect === 'gasp'
      ? 'animate-companion-gasp'
      : reactionEffect === 'sigh'
      ? 'animate-companion-sigh'
      : reactionEffect === 'hum'
      ? 'animate-companion-hum'
      : '';

  const resonanceGlowClass =
    reactionEffect === 'teasing' || resonanceMood === 'playful'
      ? 'border-fuchsia-400/50 ring-2 ring-fuchsia-500/25'
      : reactionEffect === 'laughter' || resonanceMood === 'amused'
      ? 'border-amber-400/50 ring-2 ring-amber-400/25'
      : reactionEffect === 'gasp' || resonanceMood === 'excited'
      ? 'border-purple-400/60 ring-2 ring-purple-400/30'
      : reactionEffect === 'sigh' || resonanceMood === 'intimate'
      ? 'border-rose-400/50 ring-2 ring-rose-400/25'
      : '';

  return (
    <div className="relative w-full h-full flex items-center justify-center min-h-0 min-w-0 p-1 sm:p-2">
      {/* Main Avatar Presentation Frame */}
      <div 
        className={`relative w-full h-full max-h-full max-w-full flex items-center justify-center rounded-2xl sm:rounded-3xl overflow-hidden border shadow-2xl bg-zinc-950 z-10 group transition-all duration-300 ${
          isDraggingOver
            ? 'border-purple-400 bg-purple-950/20'
            : resonanceGlowClass || 'border-white/10'
        }`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {/* Placeholder if No Media Loaded */}
        {!hasAnyMedia && (
          <div className="flex flex-col items-center justify-center p-6 text-center text-zinc-500 z-30">
            <ImagePlus size={48} className="mb-4 text-zinc-600 animate-pulse" />
            <p className="text-sm font-semibold mb-1 text-zinc-200">No Companion Visual Loaded</p>
            <p className="text-xs mb-4 text-zinc-400 max-w-xs">Upload your photorealistic idle photo or video, and talking video loop (or drag & drop a video here)</p>
            
            <div className="flex flex-wrap gap-2.5 justify-center">
              <label className="cursor-pointer px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center gap-2 shadow-lg shadow-purple-900/40 transition-all">
                <Upload size={14} />
                <span>Upload Idle Photo or Video</span>
                <input 
                  type="file" 
                  accept="image/*,video/*,video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,.m4v,.mkv"
                  className="sr-only"
                  onChange={(e) => onImageUpload(e, 'idle')}
                />
              </label>

              <label className="cursor-pointer px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-white text-xs font-semibold flex items-center gap-2 border border-white/10 shadow-lg transition-all">
                <Upload size={14} />
                <span>Upload Talking Video</span>
                <input 
                  type="file" 
                  accept="video/*,video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,.m4v,.mkv"
                  className="sr-only"
                  onChange={(e) => onImageUpload(e, 'talking')}
                />
              </label>
            </div>
          </div>
        )}

        {/* Layer 1: Idle Base Media (100% authentic photorealistic image or idle video) */}
        {idleMediaSrc && (
          isIdleVideo ? (
            <video 
              ref={idleVideoRef}
              key={idleMediaSrc}
              src={idleMediaSrc} 
              preload="auto"
              className={`absolute inset-0 w-full h-full object-contain transition-opacity duration-300 ease-in-out will-change-transform ${reactionAnimClass} ${(showTalking || showActive) ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
              autoPlay 
              playsInline 
              loop 
              muted
              onCanPlay={(e) => {
                e.currentTarget.play().catch(() => {});
              }}
            />
          ) : (
            <div
              className={`absolute inset-0 w-full h-full transition-opacity duration-300 ease-in-out will-change-transform ${reactionAnimClass} ${(showTalking || showActive) ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
            >
              {(visualSpeaking || reactionEffect) && (
                <div
                  className="absolute inset-8 pointer-events-none bg-purple-500/15 blur-3xl rounded-full transition-opacity duration-200"
                  style={{ opacity: Math.min(0.85, 0.25 + (volume || (reactionEffect ? 0.35 : 0)) * 0.8) }}
                />
              )}
              <img 
                src={idleMediaSrc} 
                alt="Companion" 
                className="w-full h-full object-contain transition-transform duration-100 ease-out will-change-transform"
                style={{
                  transform: visualSpeaking
                    ? `scale(${(1 + Math.min(0.025, (volume || 0) * 0.032)).toFixed(4)}) translateY(${(-Math.min(3, (volume || 0) * 4)).toFixed(2)}px)`
                    : 'scale(1) translateY(0px)',
                }}
              />
            </div>
          )
        )}

        {/* Layer 2: Talking Video Loop (Seamless crossfade during speech) */}
        {talkingMediaSrc && (
          <video 
            ref={talkingVideoRef}
            key={talkingMediaSrc}
            src={talkingMediaSrc} 
            preload="auto"
            className={`absolute inset-0 w-full h-full object-contain transition-opacity duration-300 ease-in-out will-change-transform ${reactionAnimClass} ${(!showActive && showTalking) ? 'opacity-100 z-10' : 'opacity-0 pointer-events-none'}`}
            autoPlay 
            playsInline 
            loop 
            muted
            onCanPlay={(e) => {
              e.currentTarget.play().catch(() => {});
            }}
          />
        )}

        {/* Layer 3: Dedicated Action Video Player (0 lag instant reaction) */}
        {activeVideoSrc && activeVideoSrc.trim() !== '' && (
          <video 
            ref={activeActionVideoRef}
            key={`${activeTriggerId || 'action'}-${activeVideoSrc}`}
            src={activeVideoSrc} 
            preload="auto"
            playsInline 
            autoPlay
            loop
            muted
            className="absolute inset-0 w-full h-full object-contain transition-opacity duration-200 ease-in-out opacity-100 z-20"
            onLoadedMetadata={(e) => {
              const video = e.currentTarget;
              video.muted = true;
              video.play().catch(() => {});
            }}
            onCanPlay={(e) => {
              const video = e.currentTarget;
              video.muted = true;
              video.play().catch(() => {});
            }}
          />
        )}
      </div>
    </div>
  );
};
