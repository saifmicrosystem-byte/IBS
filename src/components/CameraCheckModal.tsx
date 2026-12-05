import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, ExternalLink, Info, X, XCircle } from 'lucide-react';
import { STAGE_I18N, type LangCode } from '../lib/i18n';
import {
  acquireFrontCameraStream,
  formatCameraErrorMessage,
  isInsideIframe,
} from './QuizStagePaper';

interface CameraCheckModalProps {
  open: boolean;
  lang: LangCode;
  onClose: () => void;
}

interface CheckStep {
  status: 'ok' | 'fail' | 'info' | 'wait';
  text: string;
}

export function CameraCheckModal({ open, lang, onClose }: CameraCheckModalProps) {
  const t = STAGE_I18N[lang];
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fdIntervalRef = useRef<number | null>(null);

  const [steps, setSteps] = useState<CheckStep[]>([]);
  const [running, setRunning] = useState(false);

  function stopCamera() {
    if (fdIntervalRef.current) {
      window.clearInterval(fdIntervalRef.current);
      fdIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }

  useEffect(() => {
    if (!open) {
      stopCamera();
      setSteps([]);
      setRunning(false);
    }
    return () => stopCamera();
  }, [open]);

  if (!open) return null;

  async function runCameraTest() {
    stopCamera();
    setRunning(true);
    const nextSteps: CheckStep[] = [];
    const hasSupport = Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    nextSteps.push({
      status: hasSupport ? 'ok' : 'fail',
      text: hasSupport
        ? 'Browser supports camera capture'
        : 'Camera capture is not supported in this browser.',
    });
    setSteps([...nextSteps]);
    if (!hasSupport) {
      setRunning(false);
      return;
    }

    try {
      const stream = await acquireFrontCameraStream();
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => undefined);
      }

      nextSteps.push({ status: 'ok', text: 'Camera permission granted' });
      const track = stream.getVideoTracks()[0];
      const settings = track?.getSettings ? track.getSettings() : {};
      nextSteps.push({
        status: 'ok',
        text: `Camera stream active${settings.width && settings.height ? ` (${settings.width}×${settings.height})` : ''}`,
      });

      const win = window as unknown as {
        FaceDetector?: new (opts: { fastMode?: boolean }) => {
          detect: (video: HTMLVideoElement) => Promise<Array<unknown>>;
        };
      };

      if (win.FaceDetector) {
        const detector = new win.FaceDetector({ fastMode: true });
        const faceStepIdx = nextSteps.length;
        nextSteps.push({ status: 'wait', text: 'Checking face framing...' });
        setSteps([...nextSteps]);

        fdIntervalRef.current = window.setInterval(() => {
          if (!videoRef.current) return;
          detector
            .detect(videoRef.current)
            .then((faces) => {
              setSteps((prev) =>
                prev.map((s, idx) =>
                  idx === faceStepIdx
                    ? faces.length > 0
                      ? { status: 'ok', text: 'Face detected in frame' }
                      : { status: 'fail', text: 'No face detected — sit centered in front of camera' }
                    : s
                )
              );
            })
            .catch(() => {
              // ignore frame skip
            });
        }, 900);
      } else {
        nextSteps.push({
          status: 'info',
          text: 'Face detection API unavailable on this browser (camera video still works cleanly)',
        });
        setSteps([...nextSteps]);
      }
    } catch (err) {
      nextSteps.push({ status: 'fail', text: 'Camera permission blocked or unavailable' });
      nextSteps.push({
        status: 'info',
        text: formatCameraErrorMessage(err, 'Camera Check'),
      });
      setSteps([...nextSteps]);
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#050a3a]/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="stage-card w-full max-w-lg p-5 sm:p-6 space-y-4 max-h-[92dvh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3">
          <h2 className="stage-heading font-display text-xl sm:text-2xl font-black flex items-center gap-2">
            <Camera className="w-5 h-5 text-[#f5c542]" />
            <span>{t.camTitle}</span>
          </h2>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close camera check"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/10 border border-[#f5c542]/40 text-white hover:bg-white/20"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative w-full aspect-[4/3] max-h-[40vh] rounded-2xl overflow-hidden border-2 border-[#f5c542] bg-black/80 flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="w-full h-full object-cover -scale-x-100"
          />
          {!streamRef.current && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-[#b9c3ff] text-xs px-6 text-center pointer-events-none">
              <Camera className="w-10 h-10 text-[#f5c542]/70 mb-2" />
              <span>Tap "{t.camStart}" below to verify your front camera before proctored exams.</span>
            </div>
          )}
        </div>

        {steps.length > 0 && (
          <div className="space-y-2.5 stage-subcard p-3.5">
            <ul className="space-y-2 text-sm">
              {steps.map((step, i) => (
                <li key={i} className="flex items-start gap-2.5 text-xs sm:text-sm leading-snug">
                  {step.status === 'ok' && <CheckCircle2 className="w-4 h-4 text-[#4ade80] shrink-0 mt-0.5" />}
                  {step.status === 'fail' && <XCircle className="w-4 h-4 text-[#ff7b8a] shrink-0 mt-0.5" />}
                  {(step.status === 'info' || step.status === 'wait') && (
                    <Info className="w-4 h-4 text-[#ffd45a] shrink-0 mt-0.5" />
                  )}
                  <span className="text-white/95">{step.text}</span>
                </li>
              ))}
            </ul>
            {steps.some((s) => s.status === 'fail') && isInsideIframe() && typeof window !== 'undefined' && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 border border-[#ffd45a]/70 text-xs text-[#ffd45a] font-bold"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open App in New Tab (Enable Camera)
              </a>
            )}
          </div>
        )}

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            disabled={running}
            onClick={runCameraTest}
            className="stage-btn-gold w-full min-h-[48px] px-4 py-3 text-sm sm:text-base"
          >
            {running ? 'Starting Camera...' : t.camStart}
          </button>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="stage-btn w-full min-h-[46px] px-4 py-2.5 text-sm"
          >
            {t.back}
          </button>
        </div>
      </div>
    </div>
  );
}
