import React, { useEffect, useRef, useState } from 'react';

// Exact content crop derived from /technomold-slide-reveal.mp4 (1920x1080)
const CROP_X = 120;
const CROP_Y = 356;
const CROP_W = 1480;
const CROP_H = 356;
const CANVAS_W = 920;
const CANVAS_H = Math.round((CANVAS_W * CROP_H) / CROP_W); // 221px (~2x crisp DPR)

const clampByte = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

/**
 * Renders the animated Technomold brand slide-reveal video cleanly over any
 * ambient dashboard background (dark or light) by chroma-keying out the raw
 * navy video backdrop, cropping empty letterboxing, and adapting neutral
 * wordmark typography for light themes.
 */
export default function TechnomoldRevealLogo({ theme = 'dark', className = '' }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const themeRef = useRef(theme);
  const [hasPaintedFrame, setHasPaintedFrame] = useState(false);
  const [useStaticFallback, setUseStaticFallback] = useState(false);

  themeRef.current = theme;

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      setUseStaticFallback(true);
      return;
    }

    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      setUseStaticFallback(true);
      return;
    }

    let rafId = 0;
    let vfcId = 0;
    let stopped = false;
    let paintedOnce = false;

    const renderFrame = () => {
      if (stopped) return;
      if (video.readyState >= 2 && video.videoWidth > 0) {
        try {
          ctx.drawImage(video, CROP_X, CROP_Y, CROP_W, CROP_H, 0, 0, CANVAS_W, CANVAS_H);
          const img = ctx.getImageData(0, 0, CANVAS_W, CANVAS_H);
          const data = img.data;

          // Sample backdrop color from top-left pixel (always blank margin)
          const bgR = data[0];
          const bgG = data[1];
          const bgB = data[2];

          let minActiveX = CANVAS_W;
          const totalPixels = CANVAS_W * CANVAS_H;

          for (let i = 0, p = 0; p < totalPixels; p += 1, i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];

            const dr = r - bgR;
            const dg = g - bgG;
            const db = b - bgB;
            const dist = Math.sqrt(dr * dr + dg * dg + db * db);

            if (dist <= 16) {
              data[i + 3] = 0;
              continue;
            }

            if (dist < 54) {
              const t = (dist - 16) / 38;
              data[i + 3] = clampByte(t * 255);
              if (t > 0.08) {
                data[i] = clampByte((r - bgR * (1 - t)) / t);
                data[i + 1] = clampByte((g - bgG * (1 - t)) / t);
                data[i + 2] = clampByte((b - bgB * (1 - t)) / t);
              }
            }

            if (data[i + 3] > 48) {
              const x = p % CANVAS_W;
              if (x < minActiveX) minActiveX = x;
            }
          }

          // In Light theme, remap neutral white/slate wordmark text outside the
          // white emblem badge to crisp dark ink (#0f172a), keeping red intact.
          if (themeRef.current === 'light' && minActiveX < CANVAS_W) {
            const emblemBoundaryX = minActiveX + Math.round(CANVAS_W * 0.21);
            for (let y = 0; y < CANVAS_H; y += 1) {
              const rowOffset = y * CANVAS_W * 4;
              for (let x = emblemBoundaryX; x < CANVAS_W; x += 1) {
                const i = rowOffset + x * 4;
                if (data[i + 3] === 0) continue;

                const r = data[i];
                const g = data[i + 1];
                const b = data[i + 2];
                const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
                const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
                const chroma = maxC - minC;
                const redness = r - (g > b ? g : b);

                if (redness <= 26 && chroma < 55) {
                  // Neutral white/light-gray wordmark or tagline -> dark slate ink
                  const lum = maxC / 255;
                  data[i] = clampByte(15 + (1 - lum) * 18);
                  data[i + 1] = clampByte(23 + (1 - lum) * 24);
                  data[i + 2] = clampByte(42 + (1 - lum) * 32);
                }
              }
            }
          }

          ctx.putImageData(img, 0, 0);

          if (!paintedOnce && minActiveX < CANVAS_W) {
            paintedOnce = true;
            setHasPaintedFrame(true);
          }
        } catch {
          setUseStaticFallback(true);
          return;
        }
      }
    };

    const scheduleNext = () => {
      if (stopped) return;
      renderFrame();
      if (typeof video.requestVideoFrameCallback === 'function') {
        vfcId = video.requestVideoFrameCallback(scheduleNext);
      } else {
        rafId = window.requestAnimationFrame(scheduleNext);
      }
    };

    const startPlayback = () => {
      video.play().catch(() => {});
      scheduleNext();
    };

    video.addEventListener('loadeddata', startPlayback);
    if (video.readyState >= 2) {
      startPlayback();
    } else {
      video.play().catch(() => {});
      scheduleNext();
    }

    return () => {
      stopped = true;
      video.removeEventListener('loadeddata', startPlayback);
      if (rafId) window.cancelAnimationFrame(rafId);
      if (vfcId && typeof video.cancelVideoFrameCallback === 'function') {
        video.cancelVideoFrameCallback(vfcId);
      }
    };
  }, []);

  const fallbackLogo =
    theme === 'dark' ? '/technomold-logo-dark.png' : '/technomold-logo-light.png';

  return (
    <div
      className={`relative inline-flex items-center self-start select-none ${className}`}
      aria-label="Technomold IT Solutions Pvt Ltd"
    >
      {/* Hidden source video driving transparent canvas frames */}
      {!useStaticFallback && (
        <video
          ref={videoRef}
          src="/technomold-slide-reveal.mp4"
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          aria-hidden="true"
          className="absolute inset-0 w-px h-px opacity-[0.001] pointer-events-none"
        />
      )}

      {/* Initial static lockup shown cleanly until first video frame decodes */}
      {(!hasPaintedFrame || useStaticFallback) && (
        <img
          src={fallbackLogo}
          alt="Technomold IT Solutions Pvt Ltd"
          className="h-full w-auto object-contain block pointer-events-none"
        />
      )}

      {/* Transparent chroma-keyed animated canvas matching dashboard ambient backdrop */}
      {!useStaticFallback && (
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          aria-label="Technomold IT Solutions Pvt Ltd"
          style={
            theme === 'light'
              ? { filter: 'drop-shadow(0 1px 4px rgba(15, 23, 42, 0.14))' }
              : undefined
          }
          className={`h-full w-auto object-contain block pointer-events-none transition-opacity duration-200 ${
            hasPaintedFrame ? 'opacity-100' : 'opacity-0 absolute inset-0'
          }`}
        />
      )}
    </div>
  );
}
