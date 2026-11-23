/**
 * Generates lightweight sample animated reaction videos using Canvas and MediaRecorder
 * for instant testing when the user doesn't have an external video file ready.
 */
export async function generateSampleReactionVideo(type: 'sip' | 'laugh' | 'wink'): Promise<string> {
  return new Promise((resolve, reject) => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 640;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('Canvas 2D context not available'));

      const stream = canvas.captureStream(30);
      let mimeType = 'video/webm';
      if (!MediaRecorder.isTypeSupported('video/webm')) {
        if (MediaRecorder.isTypeSupported('video/mp4')) {
          mimeType = 'video/mp4';
        }
      }

      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: Blob[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType });
        const reader = new FileReader();
        reader.onloadend = () => {
          resolve(reader.result as string);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      };

      recorder.start();

      let frame = 0;
      const totalFrames = 60; // 2 seconds at 30 fps

      const render = () => {
        // Gradient background
        const bgGrad = ctx.createLinearGradient(0, 0, 0, 640);
        bgGrad.addColorStop(0, '#180e29');
        bgGrad.addColorStop(1, '#090514');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, 480, 640);

        const progress = frame / totalFrames;
        const wave = Math.sin(progress * Math.PI * 2);

        // Ambient glow
        ctx.save();
        const glow = ctx.createRadialGradient(240, 320, 10, 240, 320, 260);
        glow.addColorStop(0, type === 'sip' ? 'rgba(56, 189, 248, 0.25)' : 'rgba(216, 180, 254, 0.3)');
        glow.addColorStop(1, 'transparent');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(240, 320, 260, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Stylized character head/body silhouette
        ctx.save();
        ctx.fillStyle = '#f5d0c5';
        const bounce = type === 'laugh' ? Math.sin(frame * 0.8) * 8 : Math.sin(frame * 0.2) * 3;
        
        // Head
        ctx.beginPath();
        ctx.arc(240, 280 + bounce, 90, 0, Math.PI * 2);
        ctx.fill();

        // Hair
        ctx.fillStyle = '#26142c';
        ctx.beginPath();
        ctx.arc(240, 270 + bounce, 98, Math.PI, Math.PI * 2);
        ctx.lineTo(340, 380 + bounce);
        ctx.lineTo(310, 380 + bounce);
        ctx.lineTo(310, 290 + bounce);
        ctx.lineTo(170, 290 + bounce);
        ctx.lineTo(170, 380 + bounce);
        ctx.lineTo(140, 380 + bounce);
        ctx.closePath();
        ctx.fill();

        // Eyes
        ctx.fillStyle = '#1e112a';
        if (type === 'wink' && frame > 15 && frame < 45) {
          // Left eye winking curve
          ctx.lineWidth = 4;
          ctx.strokeStyle = '#1e112a';
          ctx.beginPath();
          ctx.arc(205, 275 + bounce, 12, 0.2, Math.PI - 0.2);
          ctx.stroke();

          // Right eye open
          ctx.beginPath();
          ctx.arc(275, 275 + bounce, 7, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Both eyes open with animated blink
          const eyeScaleY = (frame > 25 && frame < 30) ? 0.2 : 1;
          ctx.save();
          ctx.translate(205, 275 + bounce);
          ctx.scale(1, eyeScaleY);
          ctx.beginPath();
          ctx.arc(0, 0, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          ctx.save();
          ctx.translate(275, 275 + bounce);
          ctx.scale(1, eyeScaleY);
          ctx.beginPath();
          ctx.arc(0, 0, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Blush
        ctx.fillStyle = 'rgba(244, 114, 182, 0.45)';
        ctx.beginPath();
        ctx.arc(190, 300 + bounce, 14, 0, Math.PI * 2);
        ctx.arc(290, 300 + bounce, 14, 0, Math.PI * 2);
        ctx.fill();

        // Mouth reaction
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#e11d48';
        ctx.fillStyle = '#e11d48';

        if (type === 'sip') {
          // Sipping straw and cup
          ctx.beginPath();
          ctx.arc(240, 318 + bounce, 6, 0, Math.PI * 2);
          ctx.fill();

          // Iced drink cup
          const cupY = 370 + Math.sin(frame * 0.15) * 5;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.beginPath();
          ctx.roundRect ? ctx.roundRect(210, cupY, 60, 80, 10) : ctx.rect(210, cupY, 60, 80);
          ctx.fill();

          // Beverage inside
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.roundRect ? ctx.roundRect(214, cupY + 20, 52, 56, 8) : ctx.rect(214, cupY + 20, 52, 56);
          ctx.fill();

          // Straw
          ctx.strokeStyle = '#f43f5e';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(240, 318 + bounce);
          ctx.lineTo(245, cupY + 40);
          ctx.stroke();
        } else if (type === 'laugh') {
          // Open laughing mouth
          const mouthOpen = 10 + Math.abs(Math.sin(frame * 0.7)) * 14;
          ctx.beginPath();
          ctx.ellipse(240, 318 + bounce, 18, mouthOpen, 0, 0, Math.PI * 2);
          ctx.fill();
          // Teeth
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.rect(230, 318 + bounce - mouthOpen * 0.8, 20, mouthOpen * 0.4);
          ctx.fill();
        } else {
          // Cheerful smile
          ctx.beginPath();
          ctx.arc(240, 305 + bounce, 20, 0.2, Math.PI - 0.2);
          ctx.stroke();
        }

        // Action text banner at bottom
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.font = '600 20px system-ui, sans-serif';
        ctx.textAlign = 'center';
        const label = type === 'sip' ? '🥤 Sip Drink' : type === 'laugh' ? '😂 Laugh Reaction' : '✨ Wink Reaction';
        ctx.fillText(label, 240, 570);

        ctx.restore();

        frame++;
        if (frame < totalFrames) {
          requestAnimationFrame(render);
        } else {
          recorder.stop();
        }
      };

      render();
    } catch (err) {
      reject(err);
    }
  });
}

export interface AnimatedPersonaResult {
  idleVideoUrl: string;
  talkingVideoUrl: string;
  idleBlob: Blob;
  talkingBlob: Blob;
}

export interface AnimationOptions {
  onProgress?: (status: string) => void;
  faceCenter?: [number, number]; // [x%, y%]
  mouthRegion?: [number, number, number, number]; // [ymin%, xmin%, ymax%, xmax%]
}

/**
 * Loads an image from a URL, data URL, or Blob cleanly.
 */
function loadImageSource(src: string | Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let urlToRevoke: string | null = null;
    
    if (src instanceof Blob) {
      urlToRevoke = URL.createObjectURL(src);
      img.src = urlToRevoke;
    } else {
      img.src = src;
    }

    img.onload = () => {
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke);
      resolve(img);
    };
    img.onerror = (err) => {
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke);
      reject(new Error('Failed to load image for animation: ' + String(err)));
    };
  });
}

/**
 * Converts an HTMLImageElement to clean JPEG base64 for vision processing.
 */
export function imageElementToBase64(img: HTMLImageElement): string {
  try {
    const canvas = document.createElement('canvas');
    const maxDim = 512;
    let w = img.naturalWidth || 480;
    let h = img.naturalHeight || 640;
    if (w > maxDim || h > maxDim) {
      if (w > h) {
        h = Math.round((h * maxDim) / w);
        w = maxDim;
      } else {
        w = Math.round((w * maxDim) / h);
        h = maxDim;
      }
    }
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.85);
  } catch (e) {
    console.warn('Failed to extract base64 from image:', e);
    return '';
  }
}

/**
 * Helper to record canvas frames using MediaRecorder at a fixed frame rate.
 */
function recordCanvasFrames(
  canvas: HTMLCanvasElement,
  renderFrame: (ctx: CanvasRenderingContext2D, frame: number) => void,
  totalFrames: number,
  fps: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    let mimeType = 'video/webm;codecs=vp8';
    if (!MediaRecorder.isTypeSupported(mimeType)) {
      mimeType = 'video/webm';
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = 'video/mp4';
      }
    }
    const stream = canvas.captureStream(fps);
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2500000 });
    const chunks: Blob[] = [];

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeType });
      resolve(blob);
    };

    recorder.onerror = (e) => reject(e);

    recorder.start();

    const ctx = canvas.getContext('2d');
    if (!ctx) return reject(new Error('Canvas 2D context unavailable'));

    let frame = 0;
    const interval = 1000 / fps;
    const intervalId = setInterval(() => {
      try {
        renderFrame(ctx, frame);
        frame++;
        if (frame >= totalFrames) {
          clearInterval(intervalId);
          setTimeout(() => {
            if (recorder.state !== 'inactive') {
              recorder.stop();
            }
          }, 150);
        }
      } catch (err) {
        clearInterval(intervalId);
        reject(err);
      }
    }, interval);
  });
}

/**
 * Transforms any static companion portrait image into lifelike, seamlessly looping
 * Idle (breathing/micro-tilt/blink) and Talking (conversational cadence/mouth articulation) videos.
 */
export async function generateAnimatedPersonaVideos(
  imageSource: string | Blob,
  options?: AnimationOptions
): Promise<AnimatedPersonaResult> {
  options?.onProgress?.('Loading portrait for animation...');
  const img = await loadImageSource(imageSource);

  // Calculate target dimensions (even dimensions required by video encoders)
  let width = Math.min(540, img.naturalWidth || 480);
  let height = Math.round((width * (img.naturalHeight || 640)) / (img.naturalWidth || 480));
  width = width - (width % 2);
  height = height - (height % 2);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const cx = width * 0.5;
  const cy = height * 0.55;

  const fps = 24;
  const totalFrames = 60; // 2.5 seconds loop

  // 1. Generate Idle Video (Lifelike breathing, organic micro-tilt, eye blink)
  options?.onProgress?.('Synthesizing lifelike idle breathing loop...');
  const idleBlob = await recordCanvasFrames(
    canvas,
    (ctx, frame) => {
      const t = frame / totalFrames;
      const phase = t * 2 * Math.PI;

      // Breathing movement (subtle vertical displacement and scaling)
      const breathY = Math.sin(phase) * (height * 0.007);
      const breathScale = 1 + 0.008 * Math.sin(phase);
      const tilt = Math.sin(phase) * 0.006;

      ctx.clearRect(0, 0, width, height);

      // Draw base portrait
      ctx.save();
      ctx.translate(cx, cy + breathY);
      ctx.rotate(tilt);
      ctx.scale(breathScale, breathScale);
      ctx.drawImage(img, -cx, -cy, width, height);
      ctx.restore();

      // Natural eye blink around frame 30 (frames 28 to 32)
      if (frame >= 28 && frame <= 32) {
        const blinkProgress = Math.sin(((frame - 28) / 4) * Math.PI);
        const eyeCenterY = height * (options?.faceCenter ? options.faceCenter[1] / 100 - 0.05 : 0.41);
        const eyeCenterX = width * (options?.faceCenter ? options.faceCenter[0] / 100 : 0.50);
        const eyeW = width * 0.34;
        const eyeH = height * 0.06;

        ctx.save();
        ctx.fillStyle = `rgba(25, 15, 25, ${blinkProgress * 0.52})`;
        ctx.beginPath();
        ctx.ellipse(eyeCenterX, eyeCenterY + breathY, eyeW * 0.5, eyeH * 0.5 * blinkProgress, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Ambient dynamic lighting pulse
      ctx.save();
      const glow = ctx.createRadialGradient(width * 0.5, height * 0.45, 15, width * 0.5, height * 0.45, width * 0.65);
      glow.addColorStop(0, `rgba(255, 255, 255, ${0.03 + 0.02 * Math.sin(phase)})`);
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    },
    totalFrames,
    fps
  );

  // 2. Generate Talking Video (Conversational nodding, tilt, dynamic jaw/mouth speech cadence)
  options?.onProgress?.('Synthesizing conversational speech loop...');
  const talkingBlob = await recordCanvasFrames(
    canvas,
    (ctx, frame) => {
      const t = frame / totalFrames;
      const phase = t * 2 * Math.PI;

      // Conversational head nod and tilt cadence
      const nodY = (Math.sin(phase * 2) * 0.6 + Math.cos(phase * 4) * 0.4) * (height * 0.007);
      const nodTilt = Math.sin(phase * 3) * 0.012;

      // Speech cadence with smooth boundary feathering so loop is 100% seamless
      const syllable = Math.max(0, Math.sin(frame * 0.65) * 0.7 + Math.sin(frame * 1.3) * 0.3);
      const loopFeather = Math.sin(t * Math.PI);
      const speechIntensity = syllable * loopFeather;

      ctx.clearRect(0, 0, width, height);

      ctx.save();
      ctx.translate(cx, cy + nodY);
      ctx.rotate(nodTilt);
      ctx.drawImage(img, -cx, -cy, width, height);

      // Mouth and jaw articulation
      if (speechIntensity > 0.08) {
        const mouthY = height * (options?.mouthRegion ? (options.mouthRegion[0] + options.mouthRegion[2]) / 200 : 0.64);
        const mouthX = width * (options?.mouthRegion ? (options.mouthRegion[1] + options.mouthRegion[3]) / 200 : 0.50);
        const mouthW = width * 0.26;
        const mouthH = height * 0.14;
        const jawShift = speechIntensity * (height * 0.012);

        // Subtle oral cavity depth
        ctx.save();
        ctx.fillStyle = `rgba(32, 16, 20, ${speechIntensity * 0.62})`;
        ctx.beginPath();
        ctx.ellipse(mouthX - cx, mouthY - cy + jawShift * 0.35, mouthW * 0.35, mouthH * 0.28 * speechIntensity, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Lower lip and chin displacement slice
        const chinSrcY = Math.round(mouthY + mouthH * 0.15);
        const chinSrcH = Math.round(height - chinSrcY);
        const chinSrcX = Math.max(0, Math.round(mouthX - mouthW * 0.7));
        const chinSrcW = Math.min(width - chinSrcX, Math.round(mouthW * 1.4));

        if (chinSrcH > 5 && chinSrcW > 5) {
          ctx.save();
          ctx.drawImage(
            img,
            chinSrcX, chinSrcY, chinSrcW, chinSrcH,
            chinSrcX - cx, chinSrcY - cy + jawShift, chinSrcW, chinSrcH
          );
          ctx.restore();
        }
      }

      // Blinking during speech around frame 22-26
      if (frame >= 22 && frame <= 26) {
        const blinkProgress = Math.sin(((frame - 22) / 4) * Math.PI);
        const eyeCenterY = height * (options?.faceCenter ? options.faceCenter[1] / 100 - 0.05 : 0.41);
        const eyeCenterX = width * (options?.faceCenter ? options.faceCenter[0] / 100 : 0.50);
        const eyeW = width * 0.34;
        const eyeH = height * 0.06;

        ctx.save();
        ctx.fillStyle = `rgba(25, 15, 25, ${blinkProgress * 0.5})`;
        ctx.beginPath();
        ctx.ellipse(eyeCenterX - cx, eyeCenterY - cy + nodY, eyeW * 0.5, eyeH * 0.5 * blinkProgress, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    },
    totalFrames,
    fps
  );

  options?.onProgress?.('Finalizing animated persona...');

  return {
    idleVideoUrl: URL.createObjectURL(idleBlob),
    talkingVideoUrl: URL.createObjectURL(talkingBlob),
    idleBlob,
    talkingBlob,
  };
}

export interface PromptVideoOptions {
  prompt: string;
  aspectRatio: '9:16' | '16:9';
  faceCenter?: [number, number];
  mouthRegion?: [number, number, number, number];
  onProgress?: (status: string) => void;
}

/**
 * Generates a 9:16 or 16:9 prompt-driven animated video from an image source
 * using Canvas2D + MediaRecorder so video generation works even without a paid API key.
 */
export async function synthesizePromptDrivenVideo(
  imageSource: string | Blob,
  options: PromptVideoOptions
): Promise<{ videoUrl: string; blob: Blob }> {
  options.onProgress?.('Preparing high-definition frame buffer...');
  const img = await loadImageSource(imageSource);

  const isLandscape = options.aspectRatio === '16:9';
  const width = isLandscape ? 864 : 540;
  const height = isLandscape ? 486 : 960;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const promptLower = (options.prompt || '').toLowerCase();
  const isTalkingPrompt = /\b(talk|talking|speak|speaking|say|chat|sing|singing|lip|voice|explain)\b/.test(promptLower);
  const isWinkPrompt = /\b(wink|flirt|tease|playful)\b/.test(promptLower);
  const isLaughOrSmile = /\b(laugh|giggle|chuckle|smile|grin|happy|joy)\b/.test(promptLower);
  const isDanceOrBounce = /\b(dance|dancing|bounce|sway|groove|vibe|move|nod)\b/.test(promptLower);

  // Calculate cover crop so the source image fills the target 9:16 or 16:9 canvas cleanly
  const imgW = img.naturalWidth || 540;
  const imgH = img.naturalHeight || 960;
  const scaleCover = Math.max(width / imgW, height / imgH);
  const drawW = imgW * scaleCover;
  const drawH = imgH * scaleCover;
  const offsetX = (width - drawW) * 0.5;
  const offsetY = (height - drawH) * 0.35; // Favor upper/face region slightly

  const cx = width * 0.5;
  const cy = height * 0.52;

  const fps = 24;
  const totalFrames = 96; // 4.0 seconds smooth loop

  options.onProgress?.('Rendering motion frames (9:16 / 16:9 HD)...');

  const blob = await recordCanvasFrames(
    canvas,
    (ctx, frame) => {
      const t = frame / totalFrames;
      const phase = t * 2 * Math.PI;

      // Prompt-responsive motion amplitudes
      const verticalAmp = isDanceOrBounce ? height * 0.014 : isLaughOrSmile ? height * 0.01 : height * 0.0065;
      const tiltAmp = isDanceOrBounce ? 0.018 : isTalkingPrompt ? 0.011 : 0.007;
      const scalePulse = isDanceOrBounce ? 0.018 : 0.01;

      const moveY =
        Math.sin(phase * (isDanceOrBounce ? 2 : 1)) * verticalAmp +
        (isLaughOrSmile ? Math.sin(phase * 4) * (height * 0.003) : 0);
      const moveX = isDanceOrBounce ? Math.sin(phase) * (width * 0.01) : Math.sin(phase) * (width * 0.003);
      const tilt = Math.sin(phase * (isTalkingPrompt ? 2 : 1)) * tiltAmp;
      const zoom = 1 + scalePulse * Math.sin(phase * 0.5);

      ctx.clearRect(0, 0, width, height);

      ctx.save();
      ctx.translate(cx + moveX, cy + moveY);
      ctx.rotate(tilt);
      ctx.scale(zoom, zoom);
      ctx.drawImage(img, offsetX - cx, offsetY - cy, drawW, drawH);

      // Talking / Lip-sync articulation if prompt asks for talking/speaking/laughing
      if (isTalkingPrompt || isLaughOrSmile) {
        const syllable = Math.max(0, Math.sin(frame * 0.7) * 0.65 + Math.sin(frame * 1.35) * 0.35);
        const loopFeather = Math.sin(t * Math.PI);
        const intensity = syllable * loopFeather;

        if (intensity > 0.07) {
          const mouthY = height * (options.mouthRegion ? (options.mouthRegion[0] + options.mouthRegion[2]) / 200 : 0.58);
          const mouthX = width * (options.mouthRegion ? (options.mouthRegion[1] + options.mouthRegion[3]) / 200 : 0.5);
          const mouthW = width * 0.22;
          const mouthH = height * 0.11;
          const jawShift = intensity * (height * 0.011);

          ctx.save();
          ctx.fillStyle = `rgba(30, 14, 20, ${intensity * 0.55})`;
          ctx.beginPath();
          ctx.ellipse(
            mouthX - cx,
            mouthY - cy + jawShift * 0.35,
            mouthW * 0.32,
            mouthH * 0.25 * intensity,
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();
          ctx.restore();
        }
      }

      // Natural Eye Blink (or Wink if prompt specifies wink/flirt)
      const blinkWindows = [
        [24, 28],
        [68, 72],
      ];
      for (const [startF, endF] of blinkWindows) {
        if (frame >= startF && frame <= endF) {
          const blinkProgress = Math.sin(((frame - startF) / (endF - startF)) * Math.PI);
          const eyeCenterY = height * (options.faceCenter ? options.faceCenter[1] / 100 - 0.05 : 0.39);
          const eyeCenterX = width * (options.faceCenter ? options.faceCenter[0] / 100 : 0.5);
          const eyeW = isWinkPrompt ? width * 0.16 : width * 0.32;
          const eyeH = height * 0.05;
          const targetX = isWinkPrompt ? eyeCenterX - width * 0.07 : eyeCenterX;

          ctx.save();
          ctx.fillStyle = `rgba(22, 14, 22, ${blinkProgress * 0.48})`;
          ctx.beginPath();
          ctx.ellipse(
            targetX - cx,
            eyeCenterY - cy,
            eyeW * 0.5,
            eyeH * 0.5 * blinkProgress,
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();
          ctx.restore();
        }
      }

      ctx.restore();

      // Subtle cinematic lighting shimmer
      ctx.save();
      const grad = ctx.createRadialGradient(
        width * (0.5 + 0.08 * Math.sin(phase)),
        height * (0.4 + 0.05 * Math.cos(phase)),
        20,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.75
      );
      grad.addColorStop(0, `rgba(255, 245, 238, ${0.035 + 0.02 * Math.sin(phase)})`);
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    },
    totalFrames,
    fps
  );

  return {
    videoUrl: URL.createObjectURL(blob),
    blob,
  };
}

