import React, { useState, useRef } from 'react';
import {
  X,
  Wand2,
  Image as ImageIcon,
  Film,
  Sparkles,
  Upload,
  Check,
  Download,
  RefreshCw,
  Play,
  Plus,
  AlertCircle,
} from 'lucide-react';
import { synthesizePromptDrivenVideo } from '../videoGenerator';

interface MediaStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentIdleImage: string | null;
  onApplyMediaFile: (file: File, target: 'idle' | 'talking') => Promise<void>;
  onAddTriggerFromFile: (file: File, keyword: string) => Promise<void>;
}

type StudioTab = 'image' | 'animate' | 'text2video';

export const MediaStudioModal: React.FC<MediaStudioModalProps> = ({
  isOpen,
  onClose,
  currentIdleImage,
  onApplyMediaFile,
  onAddTriggerFromFile,
}) => {
  const [activeTab, setActiveTab] = useState<StudioTab>('animate');

  // Image Creation & Editing State (gemini-nano-banana-2.1)
  const [imagePrompt, setImagePrompt] = useState('');
  const [sourceImageBase64, setSourceImageBase64] = useState<string | null>(null);
  const [imageAspectRatio, setImageAspectRatio] = useState<'9:16' | '16:9' | '1:1' | '3:4' | '4:3'>('9:16');
  const [imageSize, setImageSize] = useState<'1K' | '2K' | '4K'>('1K');
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [generatedImageDataUrl, setGeneratedImageDataUrl] = useState<string | null>(null);

  // Animate Image to Video & Text to Video State (gemini-omni-1.2-flash + keyless HD engine)
  const [animatePhotoBase64, setAnimatePhotoBase64] = useState<string | null>(null);
  const [animatePrompt, setAnimatePrompt] = useState(
    'Subtle natural breathing, gentle eye contact, realistic head movement and lifelike expression'
  );
  const [textVideoPrompt, setTextVideoPrompt] = useState('');
  const [videoAspectRatio, setVideoAspectRatio] = useState<'9:16' | '16:9'>('9:16');
  const [isGeneratingVideo, setIsGeneratingVideo] = useState(false);
  const [videoStatusText, setVideoStatusText] = useState('');
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string | null>(null);
  const [generatedVideoBlob, setGeneratedVideoBlob] = useState<Blob | null>(null);

  // Trigger assignment state
  const [triggerKeyword, setTriggerKeyword] = useState('');
  const [isApplying, setIsApplying] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const editImageInputRef = useRef<HTMLInputElement>(null);
  const animateImageInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFileToDataUrl = (file: File, callback: (dataUrl: string) => void) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        callback(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  /**
   * Converts any image URL (including blob:... or /uploads/...) into a base64 Data URL
   * so the server always receives valid inline base64 image data.
   */
  const ensureDataUrl = async (src: string): Promise<string> => {
    if (src.startsWith('data:')) return src;
    const res = await fetch(src);
    const blob = await res.blob();
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Failed to convert image to base64'));
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  };

  const dataUrlOrUrlToFile = async (
    src: string,
    existingBlob: Blob | null,
    filename: string,
    defaultMime: string
  ): Promise<File> => {
    if (existingBlob && existingBlob.size > 0) {
      return new File([existingBlob], filename, { type: existingBlob.type || defaultMime });
    }
    const res = await fetch(src);
    const blob = await res.blob();
    const mime = blob.type || defaultMime;
    return new File([blob], filename, { type: mime });
  };

  const handleGenerateOrEditImage = async () => {
    if (!imagePrompt.trim()) {
      setStatusBanner({ type: 'error', message: 'Please enter a prompt to create or edit an image.' });
      return;
    }
    setIsGeneratingImage(true);
    setStatusBanner(null);

    try {
      const encodedImage = sourceImageBase64 ? await ensureDataUrl(sourceImageBase64) : undefined;
      const response = await fetch('/api/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: imagePrompt.trim(),
          image: encodedImage,
          aspectRatio: imageAspectRatio,
          imageSize,
        }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        throw new Error(data.error || 'Failed to generate image');
      }
      if (data.imageUrl) {
        setGeneratedImageDataUrl(data.imageUrl);
        setStatusBanner({
          type: 'success',
          message: sourceImageBase64 ? 'Image edited and ready!' : 'Image created and ready!',
        });
      }
    } catch (err: any) {
      setStatusBanner({ type: 'error', message: err?.message || 'Image generation failed' });
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const pollVideoJob = async (
    jobId: string,
    promptToUse: string,
    localImageSource: string | null
  ): Promise<{ videoUrl: string; blob: Blob | null }> => {
    for (let attempt = 0; attempt < 90; attempt++) {
      await new Promise((r) => setTimeout(r, 1500));
      const res = await fetch(`/api/generate-video/${jobId}`);
      const data = await res.json();

      if (data.status === 'completed' && (data.videoUrl || data.video)) {
        return { videoUrl: data.videoUrl || data.video, blob: null };
      }

      if (data.status === 'fallback_client') {
        const frameSrc = data.fallbackImageUrl || localImageSource;
        if (!frameSrc) {
          throw new Error('No source frame available for video synthesis.');
        }
        setVideoStatusText('Synthesizing HD video frames...');
        const synthesized = await synthesizePromptDrivenVideo(frameSrc, {
          prompt: promptToUse,
          aspectRatio: videoAspectRatio,
          faceCenter: data.faceCenter,
          mouthRegion: data.mouthRegion,
          onProgress: (msg) => setVideoStatusText(msg),
        });
        return { videoUrl: synthesized.videoUrl, blob: synthesized.blob };
      }

      if (data.status === 'error' || data.status === 'failed') {
        if (localImageSource) {
          setVideoStatusText('Synthesizing HD video frames from your photo...');
          const synthesized = await synthesizePromptDrivenVideo(localImageSource, {
            prompt: promptToUse,
            aspectRatio: videoAspectRatio,
            onProgress: (msg) => setVideoStatusText(msg),
          });
          return { videoUrl: synthesized.videoUrl, blob: synthesized.blob };
        }
        throw new Error(data.error || 'Video generation failed');
      }

      setVideoStatusText(`Generating video... (${Math.round((attempt + 1) * 1.5)}s)`);
    }
    throw new Error('Video generation timed out. Please try again.');
  };

  const handleGenerateVideo = async (mode: 'animate' | 'text2video') => {
    const promptToUse = mode === 'animate' ? animatePrompt.trim() : textVideoPrompt.trim();
    const rawImageToUse = mode === 'animate' ? animatePhotoBase64 || currentIdleImage : null;

    if (mode === 'animate' && !rawImageToUse) {
      setStatusBanner({ type: 'error', message: 'Please upload a photo or use your current portrait to animate.' });
      return;
    }
    if (!promptToUse) {
      setStatusBanner({ type: 'error', message: 'Please enter a video prompt.' });
      return;
    }

    setIsGeneratingVideo(true);
    setStatusBanner(null);
    setVideoStatusText('Preparing video generation...');

    try {
      const encodedImage = rawImageToUse ? await ensureDataUrl(rawImageToUse) : undefined;

      const response = await fetch('/api/generate-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: promptToUse,
          instruction: promptToUse,
          image: encodedImage,
          aspectRatio: videoAspectRatio,
        }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        throw new Error(data.error || 'Failed to start video generation');
      }

      let finalVideoUrl = data.videoUrl || data.video || null;
      let finalBlob: Blob | null = null;

      if (!finalVideoUrl && data.jobId) {
        const result = await pollVideoJob(data.jobId, promptToUse, encodedImage || rawImageToUse);
        finalVideoUrl = result.videoUrl;
        finalBlob = result.blob;
      }

      if (finalVideoUrl) {
        setGeneratedVideoUrl(finalVideoUrl);
        setGeneratedVideoBlob(finalBlob);
        setStatusBanner({
          type: 'success',
          message: 'Video generated! Use the buttons below to set as Idle, Talking, or Triggered Video.',
        });
      }
    } catch (err: any) {
      setStatusBanner({ type: 'error', message: err?.message || 'Video generation failed' });
    } finally {
      setIsGeneratingVideo(false);
      setVideoStatusText('');
    }
  };

  const handleSetImageAsIdle = async () => {
    if (!generatedImageDataUrl) return;
    setIsApplying(true);
    setStatusBanner(null);
    try {
      const file = await dataUrlOrUrlToFile(generatedImageDataUrl, null, `idle_portrait_${Date.now()}.png`, 'image/png');
      await onApplyMediaFile(file, 'idle');
      setStatusBanner({ type: 'success', message: 'Saved & permanently persisted as Idle Portrait!' });
    } catch (err: any) {
      setStatusBanner({ type: 'error', message: err?.message || 'Failed to apply Idle Portrait' });
    } finally {
      setIsApplying(false);
    }
  };

  const handleSetVideoTarget = async (target: 'idle' | 'talking') => {
    if (!generatedVideoUrl) return;
    setIsApplying(true);
    setStatusBanner(null);
    try {
      const ext = generatedVideoBlob?.type?.includes('webm') ? 'webm' : 'mp4';
      const mime = generatedVideoBlob?.type || 'video/mp4';
      const file = await dataUrlOrUrlToFile(
        generatedVideoUrl,
        generatedVideoBlob,
        `${target}_video_${Date.now()}.${ext}`,
        mime
      );
      await onApplyMediaFile(file, target);
      setStatusBanner({
        type: 'success',
        message: `Saved & permanently persisted as ${target === 'idle' ? 'Idle Video' : 'Talking Video'}!`,
      });
    } catch (err: any) {
      setStatusBanner({ type: 'error', message: err?.message || 'Failed to save video' });
    } finally {
      setIsApplying(false);
    }
  };

  const handleSaveVideoAsTrigger = async () => {
    if (!generatedVideoUrl) return;
    const kw = triggerKeyword.trim().toLowerCase();
    if (!kw) {
      setStatusBanner({ type: 'error', message: 'Enter a trigger keyword (e.g. "smile", "wave", "wink") first.' });
      return;
    }
    setIsApplying(true);
    setStatusBanner(null);
    try {
      const ext = generatedVideoBlob?.type?.includes('webm') ? 'webm' : 'mp4';
      const mime = generatedVideoBlob?.type || 'video/mp4';
      const file = await dataUrlOrUrlToFile(
        generatedVideoUrl,
        generatedVideoBlob,
        `trigger_${kw}_${Date.now()}.${ext}`,
        mime
      );
      await onAddTriggerFromFile(file, kw);
      setTriggerKeyword('');
      setStatusBanner({
        type: 'success',
        message: `Saved & permanently persisted as Triggered Video for "${kw}"!`,
      });
    } catch (err: any) {
      setStatusBanner({ type: 'error', message: err?.message || 'Failed to add triggered video' });
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/15 bg-zinc-950 text-white shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 z-20 flex items-center justify-between border-b border-white/10 bg-zinc-950/95 px-6 py-4 backdrop-blur">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/20 border border-indigo-500/40 text-indigo-400">
              <Wand2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold tracking-tight">AI Media Studio</h2>
              <p className="text-xs text-zinc-400">
                Create & edit images • Animate photos into video • Generate video from text (No paid API key required)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-2 text-zinc-400 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-2 border-b border-white/10 bg-zinc-900/50 p-3">
          <button
            onClick={() => {
              setActiveTab('image');
              setStatusBanner(null);
            }}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs sm:text-sm font-medium transition-all ${
              activeTab === 'image'
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/25'
                : 'text-zinc-400 hover:bg-white/5 hover:text-white'
            }`}
          >
            <ImageIcon className="h-4 w-4" />
            <span>Create & Edit Image</span>
          </button>
          <button
            onClick={() => {
              setActiveTab('animate');
              setStatusBanner(null);
            }}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs sm:text-sm font-medium transition-all ${
              activeTab === 'animate'
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/25'
                : 'text-zinc-400 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            <span>Animate Photo to Video</span>
          </button>
          <button
            onClick={() => {
              setActiveTab('text2video');
              setStatusBanner(null);
            }}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs sm:text-sm font-medium transition-all ${
              activeTab === 'text2video'
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/25'
                : 'text-zinc-400 hover:bg-white/5 hover:text-white'
            }`}
          >
            <Film className="h-4 w-4" />
            <span>Text to Video</span>
          </button>
        </div>

        {/* Status Banner */}
        {statusBanner && (
          <div
            className={`mx-6 mt-4 flex items-center gap-2 rounded-xl border px-4 py-3 text-xs sm:text-sm ${
              statusBanner.type === 'success'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
            }`}
          >
            {statusBanner.type === 'success' ? (
              <Check className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{statusBanner.message}</span>
          </div>
        )}

        {/* Body Content */}
        <div className="p-6 space-y-6">
          {/* TAB 1: CREATE & EDIT IMAGE */}
          {activeTab === 'image' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <label className="block text-xs font-medium uppercase tracking-wider text-zinc-400">
                  Reference Image to Edit (Optional — leave empty to create from scratch)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    ref={editImageInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleFileToDataUrl(file, setSourceImageBase64);
                    }}
                  />
                  <button
                    onClick={() => editImageInputRef.current?.click()}
                    className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium hover:bg-white/10 transition-colors"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload Image to Edit</span>
                  </button>
                  {currentIdleImage && (
                    <button
                      onClick={() => setSourceImageBase64(currentIdleImage)}
                      className="flex items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-2 text-xs font-medium text-indigo-300 hover:bg-indigo-500/20 transition-colors"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      <span>Use Current Idle Portrait</span>
                    </button>
                  )}
                  {sourceImageBase64 && (
                    <button
                      onClick={() => setSourceImageBase64(null)}
                      className="text-xs text-rose-400 hover:underline"
                    >
                      Clear Reference Image
                    </button>
                  )}
                </div>

                {sourceImageBase64 && (
                  <div className="mt-2 flex items-center gap-3 rounded-xl border border-white/10 bg-zinc-900/60 p-2.5">
                    <img
                      src={sourceImageBase64}
                      alt="Reference"
                      className="h-16 w-16 rounded-lg object-cover border border-white/10"
                    />
                    <div className="text-xs text-zinc-300">
                      <p className="font-medium text-white">Editing Mode Active</p>
                      <p className="text-zinc-400">Your prompt will edit or transform this image.</p>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium uppercase tracking-wider text-zinc-400">
                  Image Prompt
                </label>
                <textarea
                  value={imagePrompt}
                  onChange={(e) => setImagePrompt(e.target.value)}
                  rows={3}
                  placeholder={
                    sourceImageBase64
                      ? 'Describe how to edit this photo (e.g., "Change outfit to a sleek leather jacket in a warm café")...'
                      : 'Describe the portrait or scene to create (e.g., "Photorealistic portrait, soft studio lighting, warm smile, looking at camera")...'
                  }
                  className="w-full rounded-xl border border-white/15 bg-zinc-900 px-4 py-3 text-sm text-white placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-zinc-400 mb-1.5">
                    Aspect Ratio
                  </label>
                  <select
                    value={imageAspectRatio}
                    onChange={(e) => setImageAspectRatio(e.target.value as any)}
                    className="w-full rounded-xl border border-white/15 bg-zinc-900 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="9:16">9:16 (Portrait)</option>
                    <option value="16:9">16:9 (Landscape)</option>
                    <option value="1:1">1:1 (Square)</option>
                    <option value="3:4">3:4 (Vertical)</option>
                    <option value="4:3">4:3 (Standard)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-zinc-400 mb-1.5">
                    Resolution
                  </label>
                  <select
                    value={imageSize}
                    onChange={(e) => setImageSize(e.target.value as any)}
                    className="w-full rounded-xl border border-white/15 bg-zinc-900 px-3 py-2.5 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="1K">1K (Fast)</option>
                    <option value="2K">2K (Sharp)</option>
                    <option value="4K">4K (Ultra HD)</option>
                  </select>
                </div>
              </div>

              <button
                onClick={handleGenerateOrEditImage}
                disabled={isGeneratingImage}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 px-4 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 transition-all"
              >
                {isGeneratingImage ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    <span>Generating Image...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="h-4 w-4" />
                    <span>{sourceImageBase64 ? 'Edit Image' : 'Create Image'}</span>
                  </>
                )}
              </button>

              {generatedImageDataUrl && (
                <div className="space-y-4 rounded-2xl border border-white/15 bg-zinc-900/70 p-4">
                  <div className="flex justify-center">
                    <img
                      src={generatedImageDataUrl}
                      alt="Generated result"
                      className="max-h-80 rounded-xl object-contain border border-white/10"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      onClick={handleSetImageAsIdle}
                      disabled={isApplying}
                      className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Set as Idle Portrait</span>
                    </button>
                    <button
                      onClick={() => {
                        setSourceImageBase64(generatedImageDataUrl);
                        setImagePrompt('');
                      }}
                      className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium hover:bg-white/10"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      <span>Edit This Image Further</span>
                    </button>
                    <button
                      onClick={() => {
                        setAnimatePhotoBase64(generatedImageDataUrl);
                        setActiveTab('animate');
                      }}
                      className="flex items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3.5 py-2 text-xs font-medium text-indigo-300 hover:bg-indigo-500/25"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Animate into Video</span>
                    </button>
                    <a
                      href={generatedImageDataUrl}
                      download={`companion_image_${Date.now()}.png`}
                      className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium hover:bg-white/10"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Download</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: ANIMATE PHOTO TO VIDEO */}
          {activeTab === 'animate' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <label className="block text-xs font-medium uppercase tracking-wider text-zinc-400">
                  Photo to Animate
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    ref={animateImageInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleFileToDataUrl(file, setAnimatePhotoBase64);
                    }}
                  />
                  <button
                    onClick={() => animateImageInputRef.current?.click()}
                    className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium hover:bg-white/10 transition-colors"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload Photo</span>
                  </button>
                  {currentIdleImage && (
                    <button
                      onClick={() => setAnimatePhotoBase64(currentIdleImage)}
                      className="flex items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-2 text-xs font-medium text-indigo-300 hover:bg-indigo-500/20 transition-colors"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      <span>Use Current Idle Portrait</span>
                    </button>
                  )}
                </div>

                {(animatePhotoBase64 || currentIdleImage) && (
                  <div className="mt-2 flex items-center gap-3 rounded-xl border border-white/10 bg-zinc-900/60 p-2.5">
                    <img
                      src={animatePhotoBase64 || currentIdleImage || ''}
                      alt="Photo to animate"
                      className="h-16 w-16 rounded-lg object-cover border border-white/10"
                    />
                    <div className="text-xs text-zinc-300">
                      <p className="font-medium text-white">Source Photo Ready</p>
                      <p className="text-zinc-400">This photo will be animated into a 9:16 or 16:9 HD video.</p>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium uppercase tracking-wider text-zinc-400">
                  Motion / Animation Prompt
                </label>
                <textarea
                  value={animatePrompt}
                  onChange={(e) => setAnimatePrompt(e.target.value)}
                  rows={3}
                  placeholder="Describe the movement (e.g., 'Talking naturally with warm smile', 'Winking playfully', 'Subtle breathing and nodding')..."
                  className="w-full rounded-xl border border-white/15 bg-zinc-900 px-4 py-3 text-sm text-white placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-zinc-400 mb-1.5">
                  Video Aspect Ratio
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setVideoAspectRatio('9:16')}
                    className={`rounded-xl border py-2.5 px-4 text-xs font-medium transition-all ${
                      videoAspectRatio === '9:16'
                        ? 'border-indigo-500 bg-indigo-500/20 text-white'
                        : 'border-white/15 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    9:16 Portrait (Vertical)
                  </button>
                  <button
                    type="button"
                    onClick={() => setVideoAspectRatio('16:9')}
                    className={`rounded-xl border py-2.5 px-4 text-xs font-medium transition-all ${
                      videoAspectRatio === '16:9'
                        ? 'border-indigo-500 bg-indigo-500/20 text-white'
                        : 'border-white/15 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    16:9 Landscape (Horizontal)
                  </button>
                </div>
              </div>

              <button
                onClick={() => handleGenerateVideo('animate')}
                disabled={isGeneratingVideo}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 px-4 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 transition-all"
              >
                {isGeneratingVideo ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    <span>{videoStatusText || 'Animating Photo...'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Animate Photo into Video</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* TAB 3: TEXT TO VIDEO */}
          {activeTab === 'text2video' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <label className="block text-xs font-medium uppercase tracking-wider text-zinc-400">
                  Video Description Prompt
                </label>
                <textarea
                  value={textVideoPrompt}
                  onChange={(e) => setTextVideoPrompt(e.target.value)}
                  rows={3}
                  placeholder="Describe the video scene you want to generate from text (e.g., 'Photorealistic young woman smiling and talking warmly in soft golden hour lighting')..."
                  className="w-full rounded-xl border border-white/15 bg-zinc-900 px-4 py-3 text-sm text-white placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-zinc-400 mb-1.5">
                  Video Aspect Ratio
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setVideoAspectRatio('9:16')}
                    className={`rounded-xl border py-2.5 px-4 text-xs font-medium transition-all ${
                      videoAspectRatio === '9:16'
                        ? 'border-indigo-500 bg-indigo-500/20 text-white'
                        : 'border-white/15 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    9:16 Portrait (Vertical)
                  </button>
                  <button
                    type="button"
                    onClick={() => setVideoAspectRatio('16:9')}
                    className={`rounded-xl border py-2.5 px-4 text-xs font-medium transition-all ${
                      videoAspectRatio === '16:9'
                        ? 'border-indigo-500 bg-indigo-500/20 text-white'
                        : 'border-white/15 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    16:9 Landscape (Horizontal)
                  </button>
                </div>
              </div>

              <button
                onClick={() => handleGenerateVideo('text2video')}
                disabled={isGeneratingVideo}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 px-4 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 transition-all"
              >
                {isGeneratingVideo ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    <span>{videoStatusText || 'Generating Video...'}</span>
                  </>
                ) : (
                  <>
                    <Film className="h-4 w-4" />
                    <span>Generate Video from Text</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* GENERATED VIDEO PREVIEW & PERSISTENT APPLY CONTROLS */}
          {(activeTab === 'animate' || activeTab === 'text2video') && generatedVideoUrl && (
            <div className="space-y-4 rounded-2xl border border-white/15 bg-zinc-900/70 p-4">
              <div className="flex justify-center">
                <video
                  src={generatedVideoUrl}
                  controls
                  autoPlay
                  loop
                  playsInline
                  className="max-h-80 rounded-xl border border-white/10"
                />
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  onClick={() => handleSetVideoTarget('idle')}
                  disabled={isApplying}
                  className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Set as Idle Video</span>
                </button>
                <button
                  onClick={() => handleSetVideoTarget('talking')}
                  disabled={isApplying}
                  className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Set as Talking Video</span>
                </button>
                <a
                  href={generatedVideoUrl}
                  download={`companion_video_${Date.now()}.webm`}
                  className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium hover:bg-white/10"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download Video</span>
                </a>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                <input
                  type="text"
                  value={triggerKeyword}
                  onChange={(e) => setTriggerKeyword(e.target.value)}
                  placeholder="Trigger word (e.g., smile, wave, wink)..."
                  className="flex-1 rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  onClick={handleSaveVideoAsTrigger}
                  disabled={isApplying}
                  className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Save as Triggered Video</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
