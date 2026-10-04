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
  isSpeaking: boolean;
  volume: number;
}

export const CompanionAvatar: React.FC<CompanionAvatarProps> = ({ 
  idleMediaSrc, 
  isIdleVideo,
  talkingMediaSrc, 
  activeVideoSrc,
  activeTriggerId,
  onActiveVideoEnd,
  onImageUpload, 
  isSpeaking, 
  volume
}) => {
  const idleFileInputRef = useRef<HTMLInputElement>(null);
  const talkingFileInputRef = useRef<HTMLInputElement>(null);
  const activeActionVideoRef = useRef<HTMLVideoElement>(null);

  const idleVideoRef = useRef<HTMLVideoElement>(null);
  const talkingVideoRef = useRef<HTMLVideoElement>(null);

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
  const [showOverlay, setShowOverlay] = useState(false);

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

    window.addEventListener('click', handleUnlock, { once: false });
    window.addEventListener('touchstart', handleUnlock, { once: false });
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

  // Handle active action video cleanup
  useEffect(() => {
    if (!activeVideoSrc && activeActionVideoRef.current) {
      activeActionVideoRef.current.pause();
    }
  }, [activeVideoSrc]);

  return (
    <div className="relative w-full h-full flex items-center justify-center min-h-0 min-w-0 p-1 sm:p-2">
      {/* Main Avatar Presentation Frame */}
      <div 
        className="relative w-full h-full max-h-full max-w-full flex items-center justify-center rounded-2xl sm:rounded-3xl overflow-hidden border border-white/10 shadow-2xl bg-zinc-950 z-10 group"
        onMouseEnter={() => setShowOverlay(true)}
        onMouseLeave={() => setShowOverlay(false)}
      >
        {/* Placeholder if No Media Loaded */}
        {!hasAnyMedia && (
          <div className="flex flex-col items-center justify-center p-6 text-center text-zinc-500">
            <ImagePlus size={48} className="mb-4 text-zinc-600 animate-pulse" />
            <p className="text-sm font-semibold mb-1 text-zinc-200">No Companion Visual Loaded</p>
            <p className="text-xs mb-4 text-zinc-400 max-w-xs">Upload your photorealistic idle photo or video, and talking video loop</p>
            
            <div className="flex flex-wrap gap-2.5 justify-center">
              <button 
                type="button"
                onClick={() => idleFileInputRef.current?.click()}
                className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold flex items-center gap-2 shadow-lg shadow-purple-900/40 transition-all"
              >
                <Upload size={14} />
                <span>Upload Idle Photo or Video</span>
              </button>

              <button 
                type="button"
                onClick={() => talkingFileInputRef.current?.click()}
                className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-white text-xs font-semibold flex items-center gap-2 border border-white/10 shadow-lg transition-all"
              >
                <Upload size={14} />
                <span>Upload Talking Video</span>
              </button>
            </div>
          </div>
        )}

        {/* Layer 1: Idle Base Media (100% authentic photorealistic image or idle video) */}
        {idleMediaSrc && (
          isIdleVideo ? (
            <video 
              ref={idleVideoRef}
              src={idleMediaSrc} 
              preload="auto"
              className={`absolute inset-0 w-full h-full object-contain transition-opacity duration-300 ease-in-out ${(showTalking || showActive) ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
              autoPlay 
              playsInline 
              loop 
              muted
            />
          ) : (
            <img 
              src={idleMediaSrc} 
              alt="Companion" 
              className={`absolute inset-0 w-full h-full object-contain transition-opacity duration-300 ease-in-out ${(showTalking || showActive) ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
            />
          )
        )}

        {/* Layer 2: Talking Video Loop (Seamless crossfade during speech) */}
        {talkingMediaSrc && (
          <video 
            ref={talkingVideoRef}
            src={talkingMediaSrc} 
            preload="auto"
            className={`absolute inset-0 w-full h-full object-contain transition-opacity duration-300 ease-in-out ${(!showActive && showTalking) ? 'opacity-100 z-10' : 'opacity-0 pointer-events-none'}`}
            autoPlay 
            playsInline 
            loop 
            muted
          />
        )}

        {/* Layer 3: Dedicated Action Video Player (0 lag instant reaction) */}
        {activeVideoSrc && activeVideoSrc.trim() !== '' && (
          <video 
            ref={activeActionVideoRef}
            key={activeVideoSrc}
            src={activeVideoSrc} 
            preload="auto"
            playsInline 
            autoPlay
            loop
            muted
            className="absolute inset-0 w-full h-full object-contain transition-opacity duration-200 ease-in-out opacity-100 z-20"
            onCanPlay={(e) => {
              const video = e.currentTarget;
              video.play().catch(() => {});
            }}
            onError={() => {
              onActiveVideoEnd?.();
            }}
          />
        )}

        {/* Top-Right: Quick Change Media Controls */}
        {hasAnyMedia && (
          <div className={`absolute top-2.5 right-2.5 z-30 flex items-center gap-1.5 transition-opacity duration-200 ${showOverlay ? 'opacity-100' : 'opacity-0 sm:opacity-40 group-hover:opacity-100'}`}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                idleFileInputRef.current?.click();
              }}
              title="Change Idle Photo or Video"
              className="px-2.5 py-1.5 rounded-xl bg-black/75 hover:bg-black/90 border border-white/20 hover:border-purple-400/50 text-zinc-200 hover:text-white text-xs font-medium flex items-center gap-1.5 backdrop-blur-md shadow-lg transition-all"
            >
              <Upload size={12} className="text-purple-400" />
              <span>Change Idle</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                talkingFileInputRef.current?.click();
              }}
              title="Change Talking Video"
              className="px-2.5 py-1.5 rounded-xl bg-black/75 hover:bg-black/90 border border-white/20 hover:border-purple-400/50 text-zinc-200 hover:text-white text-xs font-medium flex items-center gap-1.5 backdrop-blur-md shadow-lg transition-all"
            >
              <Upload size={12} className="text-purple-400" />
              <span>Change Talking</span>
            </button>
          </div>
        )}
      </div>

      {/* Hidden File Inputs */}
      <input 
        type="file" 
        accept="image/*,video/*"
        ref={idleFileInputRef}
        className="hidden"
        onClick={(e) => {
          (e.target as HTMLInputElement).value = '';
        }}
        onChange={(e) => onImageUpload(e, 'idle')}
      />
      <input 
        type="file" 
        accept="video/*"
        ref={talkingFileInputRef}
        className="hidden"
        onClick={(e) => {
          (e.target as HTMLInputElement).value = '';
        }}
        onChange={(e) => onImageUpload(e, 'talking')}
      />
    </div>
  );
};
