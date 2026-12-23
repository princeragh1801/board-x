import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n';
import { Dialog } from '../../ui/Dialog';
import { Icon } from '../../ui/icons';
import type { Answer } from './marker';
import { FrameScanner } from './frameScanner';
import type { DetectedCard } from './detect';

/** Biggest frame side sent to the detector (more pixels = slower, not more accurate at 1080p). */
const MAX_FRAME = 1920;
/** Time between camera reads (ms). */
const SCAN_INTERVAL = 150;

type CameraState = 'starting' | 'on' | 'unavailable';

function frameSize(w: number, h: number) {
  const scale = Math.min(1, MAX_FRAME / Math.max(w, h));
  return { width: Math.round(w * scale), height: Math.round(h * scale) };
}

/**
 * Point the panel's or phone's camera at the class: every card held up is read (number and
 * answer) and counted for the running question. A photo can be scanned instead.
 */
export function CardScanner({
  scannedIds,
  total,
  roster,
  onScan,
  onClose,
  title,
  help,
}: {
  /** Instead of "Scan answer cards" and its help (e.g. for taking attendance) */
  title?: string;
  help?: string;
  /** Card numbers already counted for this question */
  scannedIds: ReadonlySet<number>;
  /** How many cards to show in the checklist */
  total: number;
  roster: readonly string[];
  /** Count one card's answer; false if it isn't a valid choice for this question */
  onScan: (id: number, answer: Answer) => boolean;
  onClose: () => void;
}) {
  const t = useT();
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState<CameraState>('starting');
  const [invalid, setInvalid] = useState<number[]>([]);
  const onScanRef = useRef(onScan);
  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  const handle = (cards: DetectedCard[]) => {
    const bad: number[] = [];
    for (const card of cards) if (!onScanRef.current(card.id, card.answer)) bad.push(card.id);
    setInvalid((prev) => (bad.length || prev.length ? bad : prev));
  };

  // Camera: read a frame every SCAN_INTERVAL ms while the scanner is open
  useEffect(() => {
    const scanner = new FrameScanner();
    const grab = document.createElement('canvas');
    let stream: MediaStream | null = null;
    let raf = 0;
    let last = 0;
    let stopped = false;

    const drawBoxes = (cards: DetectedCard[], sx: number, sy: number) => {
      const overlay = overlayRef.current;
      const video = videoRef.current;
      if (!overlay || !video) return;
      overlay.width = video.videoWidth;
      overlay.height = video.videoHeight;
      const ctx = overlay.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, overlay.width, overlay.height);
      ctx.lineWidth = Math.max(3, overlay.width / 300);
      ctx.strokeStyle = '#2fbf4a';
      ctx.fillStyle = '#2fbf4a';
      ctx.font = `bold ${Math.round(overlay.width / 40)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const c of cards) {
        ctx.beginPath();
        c.corners.forEach((p, i) =>
          i ? ctx.lineTo(p.x * sx, p.y * sy) : ctx.moveTo(p.x * sx, p.y * sy),
        );
        ctx.closePath();
        ctx.stroke();
        ctx.save();
        ctx.lineWidth = Math.max(4, overlay.width / 200);
        ctx.strokeStyle = '#000';
        ctx.strokeText(String(c.id), c.center.x * sx, c.center.y * sy);
        ctx.fillText(String(c.id), c.center.x * sx, c.center.y * sy);
        ctx.restore();
      }
    };

    const tick = async (now: number) => {
      if (stopped) return;
      raf = requestAnimationFrame((n) => void tick(n));
      const video = videoRef.current;
      if (!video || video.readyState < 2 || scanner.busy || now - last < SCAN_INTERVAL) return;
      last = now;
      const { width, height } = frameSize(video.videoWidth, video.videoHeight);
      grab.width = width;
      grab.height = height;
      const ctx = grab.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, width, height);
      const cards = await scanner.scan(ctx.getImageData(0, 0, width, height).data, width, height);
      if (stopped) return;
      drawBoxes(cards, video.videoWidth / width, video.videoHeight / height);
      handle(cards);
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (stopped) return stream.getTracks().forEach((tr) => tr.stop());
        const video = videoRef.current!;
        video.srcObject = stream;
        await video.play().catch(() => undefined);
        setCamera('on');
        raf = requestAnimationFrame((n) => void tick(n));
      } catch {
        if (!stopped) setCamera('unavailable');
      }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((tr) => tr.stop());
      scanner.dispose();
    };
  }, []);

  const scanPhoto = async (file: File | undefined) => {
    if (!file) return;
    const bitmap = await createImageBitmap(file);
    const { width, height } = frameSize(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const scanner = new FrameScanner(false);
    handle(await scanner.scan(ctx.getImageData(0, 0, width, height).data, width, height));
  };

  const ids = Array.from({ length: total }, (_, i) => i + 1);
  return (
    <Dialog title={title ?? t('cards.scanTitle')} testId="card-scanner" onClose={onClose}>
      <div className="bx-scan">
        <div className="bx-scan__view">
          <video
            ref={videoRef}
            muted
            playsInline
            className="bx-scan__video"
            data-testid="scan-video"
          />
          <canvas ref={overlayRef} className="bx-scan__overlay" aria-hidden="true" />
          {camera !== 'on' && (
            <p className="bx-scan__message" role="status">
              {t(camera === 'starting' ? 'cards.cameraStarting' : 'cards.cameraUnavailable')}
            </p>
          )}
        </div>
        <div className="bx-scan__side">
          <p className="bx-live-status is-live" role="status" data-testid="scan-count">
            <span className="bx-live-dot" aria-hidden="true" />
            {t('cards.read', { n: scannedIds.size, total })}
          </p>
          <p className="bx-share__help">{help ?? t('cards.scanHelp')}</p>
          <ul className="bx-scan__grid" aria-label={t('cards.checklist')}>
            {ids.map((id) => (
              <li
                key={id}
                className={scannedIds.has(id) ? 'is-done' : ''}
                title={roster[id - 1]}
                data-testid="scan-chip"
                data-done={scannedIds.has(id)}
              >
                {id}
                <span className="bx-sr-only">
                  {roster[id - 1] ? ` ${roster[id - 1]}` : ''}
                  {scannedIds.has(id) ? ` ${t('cards.done')}` : ''}
                </span>
              </li>
            ))}
          </ul>
          {invalid.length > 0 && (
            <p className="bx-scan__invalid" role="alert">
              {t('cards.invalid', { cards: invalid.join(', ') })}
            </p>
          )}
          <button className="bx-btn bx-btn--text" onClick={() => fileRef.current?.click()}>
            <Icon name="image" />
            {t('cards.scanPhoto')}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            data-testid="scan-photo-input"
            onChange={(e) => {
              void scanPhoto(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      </div>
    </Dialog>
  );
}
