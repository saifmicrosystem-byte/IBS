import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Award,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Download,
  QrCode,
  ShieldCheck,
  Ticket,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import type { AdmitCardData, CertificateData } from '../types';

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = text.split(/\s+/);
  let line = '';
  let currY = y;
  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && line) {
      ctx.fillText(line, x, currY);
      line = words[i];
      currY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currY);
    currY += lineHeight;
  }
  return currY;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function downloadCertificatePng(cert: CertificateData, qrDataUrl: string) {
  const w = 1400;
  const h = 980;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Royal Navy Gradient Background
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#071149');
  bg.addColorStop(0.5, '#0b1c6d');
  bg.addColorStop(1, '#050a3a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle decorative stars
  ctx.fillStyle = 'rgba(255, 212, 90, 0.25)';
  for (let i = 0; i < 36; i++) {
    const sx = ((i * 193) % (w - 160)) + 80;
    const sy = ((i * 131) % (h - 160)) + 80;
    ctx.beginPath();
    ctx.arc(sx, sy, (i % 3) + 1.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outer Gold Border & Inner Border
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 10;
  ctx.strokeRect(36, 36, w - 72, h - 72);
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(56, 56, w - 112, h - 112);

  // Header
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd34d';
  ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
  ctx.fillText("INDIA'S BEST SCHOLARSHIP · NATIONAL QUIZ PLATFORM", w / 2, 132);

  // Tricolor Accent Bar
  ctx.fillStyle = '#ff9933';
  ctx.fillRect(w / 2 - 180, 152, 120, 5);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(w / 2 - 60, 152, 120, 5);
  ctx.fillStyle = '#138808';
  ctx.fillRect(w / 2 + 60, 152, 120, 5);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 54px Georgia, serif';
  ctx.fillText(
    cert.mode === 'scholarship' ? 'CERTIFICATE OF SCHOLARSHIP MERIT' : 'CERTIFICATE OF ACADEMIC PRACTICE',
    w / 2,
    236
  );

  ctx.fillStyle = '#bfdbfe';
  ctx.font = '500 24px system-ui, -apple-system, sans-serif';
  ctx.fillText('THIS OFFICIAL QR-VERIFIED CREDENTIAL IS PROUDLY PRESENTED TO', w / 2, 294);

  // Student Name
  ctx.fillStyle = '#ffd34d';
  ctx.font = 'bold 60px Georgia, serif';
  ctx.fillText(cert.holderName, w / 2, 384);

  // Underline
  ctx.strokeStyle = 'rgba(255, 211, 77, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 310, 408);
  ctx.lineTo(w / 2 + 310, 408);
  ctx.stroke();

  ctx.fillStyle = '#dbeafe';
  ctx.font = '600 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${cert.institution} · ${cert.state}`, w / 2, 452);

  // Assessment Title
  ctx.fillStyle = '#e0e7ff';
  ctx.font = '500 26px system-ui, -apple-system, sans-serif';
  drawWrappedText(
    ctx,
    `For successfully completing "${cert.title}" (${cert.subject}) with high speed and accuracy.`,
    w / 2,
    512,
    1020,
    38
  );

  // 4-Metric Boxes
  const boxes = [
    { label: 'SCORE', value: `${cert.score} / ${cert.maxScore}` },
    { label: 'ACCURACY', value: `${cert.accuracy}% (${cert.correctCount}/${cert.totalQuestions})` },
    {
      label: cert.rank ? `LEVEL ${cert.level} RANK` : 'CORRECT',
      value: cert.rank ? `#${cert.rank}` : `${cert.correctCount}/${cert.totalQuestions}`,
    },
    {
      label: cert.scholarshipAwardInr > 0 ? 'SCHOLARSHIP PRIZE' : 'STATUS',
      value: cert.scholarshipAwardInr > 0 ? `₹${cert.scholarshipAwardInr.toLocaleString('en-IN')}` : 'VERIFIED MERIT',
    },
  ];
  const boxW = 270;
  const gap = 24;
  const startX = (w - (boxes.length * boxW + (boxes.length - 1) * gap)) / 2;
  boxes.forEach((b, i) => {
    const bx = startX + i * (boxW + gap);
    const by = 610;
    ctx.fillStyle = 'rgba(13, 28, 122, 0.85)';
    ctx.fillRect(bx, by, boxW, 112);
    ctx.strokeStyle = i === 3 && cert.scholarshipAwardInr > 0 ? '#4ade80' : '#5a9bff';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, boxW, 112);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#93c5fd';
    ctx.font = 'bold 17px system-ui, -apple-system, sans-serif';
    ctx.fillText(b.label, bx + boxW / 2, by + 40);

    ctx.fillStyle = i === 3 && cert.scholarshipAwardInr > 0 ? '#4ade80' : '#ffd34d';
    ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
    ctx.fillText(b.value, bx + boxW / 2, by + 84);
  });

  // Footer: Issuer, Cert Code & QR
  ctx.textAlign = 'left';
  ctx.fillStyle = '#bfdbfe';
  ctx.font = '600 20px monospace';
  ctx.fillText(`Certificate ID: ${cert.certCode}`, 92, 825);
  ctx.fillStyle = '#93c5fd';
  ctx.font = '500 19px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `Issued: ${new Date(cert.issuedAt).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })} · Scan QR to verify online`,
    92,
    862
  );
  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('Authorized Signature · IBS National Examination Board', 92, 902);

  if (qrDataUrl) {
    try {
      const qrImg = await loadImage(qrDataUrl);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(w - 246, 756, 156, 156);
      ctx.drawImage(qrImg, w - 238, 764, 140, 140);
    } catch {
      // ignore image draw failure
    }
  }

  const pngUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = pngUrl;
  a.download = `${cert.certCode}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

async function downloadAdmitCardPng(admit: AdmitCardData, qrDataUrl: string) {
  const w = 1280;
  const h = 820;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#071149');
  bg.addColorStop(1, '#050a3a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 8;
  ctx.strokeRect(28, 28, w - 56, h - 56);

  // Header strip
  ctx.fillStyle = '#0d1c7a';
  ctx.fillRect(36, 36, w - 72, 128);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd34d';
  ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
  ctx.fillText("INDIA'S BEST SCHOLARSHIP · OFFICIAL EXAM HALL TICKET", 72, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 36px system-ui, -apple-system, sans-serif';
  ctx.fillText(admit.contestTitle, 72, 134);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 22px monospace';
  ctx.fillText(`TICKET: ${admit.ticketNo}`, w - 72, 92);
  ctx.fillStyle = '#bfdbfe';
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(`STATUS: ${admit.statusLabel}`, w - 72, 132);

  // Candidate Grid
  const rows = [
    ['CANDIDATE NAME', admit.candidateName],
    ['EMAIL / ID', admit.candidateEmail],
    ['STATE / SCHOOL', `${admit.state} · ${admit.institution}`],
    ['EXAM LEVEL & BATCH', `Level ${admit.level} · Batch #${admit.batchNumber} · Seat #${admit.seatNumber}`],
    ['PACKAGE & POOL', `₹${admit.entryFeeInr} Fee · ₹${admit.prizePoolInr.toLocaleString('en-IN')} Pool`],
    ['LIVE EXAM SCHEDULE', admit.liveExamAt || 'Daily · 08:00 PM IST'],
  ];

  ctx.textAlign = 'left';
  rows.forEach(([label, val], idx) => {
    const ry = 225 + idx * 72;
    ctx.fillStyle = '#93c5fd';
    ctx.font = 'bold 17px system-ui, -apple-system, sans-serif';
    ctx.fillText(label, 72, ry);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 25px system-ui, -apple-system, sans-serif';
    ctx.fillText(val, 72, ry + 32);
  });

  // Notice Box
  ctx.fillStyle = 'rgba(20, 83, 45, 0.55)';
  ctx.fillRect(72, 668, 860, 86);
  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 2;
  ctx.strokeRect(72, 668, 860, 86);
  ctx.fillStyle = '#b9ffd2';
  ctx.font = '600 20px system-ui, -apple-system, sans-serif';
  drawWrappedText(ctx, `Exam Hall Instructions: ${admit.liveExamNotice}`, 92, 704, 820, 28);

  if (qrDataUrl) {
    try {
      const qrImg = await loadImage(qrDataUrl);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(w - 290, 230, 210, 210);
      ctx.drawImage(qrImg, w - 280, 240, 190, 190);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd34d';
      ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
      ctx.fillText('VERIFIED HALL QR', w - 185, 472);
    } catch {
      // ignore
    }
  }

  const pngUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = pngUrl;
  a.download = `${admit.ticketNo}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function DigitalCertificateModal({
  attemptId,
  initialCert,
  onClose,
}: {
  attemptId: string | null;
  initialCert?: CertificateData | null;
  onClose: () => void;
}) {
  const [cert, setCert] = useState<CertificateData | null>(initialCert ?? null);
  const [qrUrl, setQrUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const open = Boolean(attemptId || initialCert);

  useEffect(() => {
    if (initialCert) {
      setCert(initialCert);
      setError('');
      return;
    }
    if (!attemptId) {
      setCert(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    api.studyHub
      .getAttemptCertificate(attemptId)
      .then((res) => {
        if (!cancelled) setCert(res.certificate);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load certificate');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [attemptId, initialCert]);

  useEffect(() => {
    if (!cert) {
      setQrUrl('');
      return;
    }
    const verifyUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/?cert=${encodeURIComponent(cert.certCode)}`
        : cert.certCode;
    void QRCode.toDataURL(verifyUrl, {
      width: 240,
      margin: 1,
      color: { dark: '#050a3a', light: '#ffffff' },
    }).then(setQrUrl);
  }, [cert]);

  if (!open) return null;

  const verifyUrl =
    cert && typeof window !== 'undefined'
      ? `${window.location.origin}/?cert=${encodeURIComponent(cert.certCode)}`
      : '';

  async function copyVerifyLink() {
    if (!verifyUrl) return;
    try {
      await navigator.clipboard.writeText(verifyUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="QR Verified Digital Certificate"
      className="fixed inset-0 z-50 bg-[#050a3a]/88 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div className="stage-card w-full max-w-2xl p-4 sm:p-6 space-y-4 my-auto">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Award className="w-5 h-5 text-[#ffd34d] shrink-0" />
            <h2 className="stage-heading font-display text-base sm:text-xl font-black truncate">
              QR-Verified Digital Certificate
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close certificate"
            className="min-w-[40px] min-h-[40px] rounded-full bg-white/10 hover:bg-white/20 grid place-items-center text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs sm:text-sm text-[#bfdbfe]">
            Generating QR-signed certificate...
          </div>
        ) : error ? (
          <div className="p-4 rounded-xl bg-[#e03144]/25 border border-[#e03144] text-xs sm:text-sm text-white font-semibold">
            {error}
          </div>
        ) : cert ? (
          <>
            {/* Framed Digital Certificate Card */}
            <div className="rounded-2xl border-2 border-[#ffd34d] bg-gradient-to-br from-[#09145a] via-[#0e2085] to-[#060c3d] p-4 sm:p-6 space-y-4 shadow-[0_0_28px_rgba(255,211,77,0.22)]">
              <div className="text-center space-y-1.5">
                <p className="text-[10px] sm:text-xs font-extrabold tracking-widest text-[#ffd34d] uppercase">
                  India&apos;s Best Scholarship · National Examination Board
                </p>
                <div className="mx-auto flex h-[3px] w-40 overflow-hidden rounded-full">
                  <span className="flex-1 bg-[#ff9933]" />
                  <span className="flex-1 bg-white" />
                  <span className="flex-1 bg-[#138808]" />
                </div>
                <h3 className="font-display text-lg sm:text-2xl font-black text-white pt-1">
                  {cert.mode === 'scholarship'
                    ? 'Certificate of Scholarship Merit'
                    : 'Certificate of Academic Practice'}
                </h3>
                <p className="text-[11px] text-[#bfdbfe]">Proudly awarded to</p>
                <p className="font-display text-2xl sm:text-3xl font-black text-[#ffd34d] tracking-tight">
                  {cert.holderName}
                </p>
                <p className="text-xs text-[#93c5fd]">
                  {cert.institution} · {cert.state}
                </p>
              </div>

              <div className="rounded-xl bg-[#050a3a]/75 border border-[#5a9bff]/45 p-3 text-center space-y-1">
                <p className="text-xs sm:text-sm font-bold text-white">{cert.title}</p>
                <p className="text-[11px] text-[#bfdbfe]">{cert.subject}</p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="stage-subcard p-2.5">
                  <p className="text-[10px] text-[#93c5fd]">Score</p>
                  <p className="font-mono text-sm sm:text-base font-black text-[#ffd34d] tabular-nums">
                    {cert.score}/{cert.maxScore}
                  </p>
                </div>
                <div className="stage-subcard p-2.5">
                  <p className="text-[10px] text-[#93c5fd]">Accuracy</p>
                  <p className="font-mono text-sm sm:text-base font-black text-[#4ade80] tabular-nums">
                    {cert.accuracy}%
                  </p>
                </div>
                <div className="stage-subcard p-2.5">
                  <p className="text-[10px] text-[#93c5fd]">
                    {cert.rank ? `Level ${cert.level} Rank` : 'Correct'}
                  </p>
                  <p className="font-mono text-sm sm:text-base font-black text-white tabular-nums">
                    {cert.rank ? `#${cert.rank}` : `${cert.correctCount}/${cert.totalQuestions}`}
                  </p>
                </div>
                <div className="stage-subcard p-2.5">
                  <p className="text-[10px] text-[#93c5fd]">
                    {cert.scholarshipAwardInr > 0 ? 'Scholarship' : 'Verification'}
                  </p>
                  <p className="font-mono text-sm sm:text-base font-black text-[#4ade80] tabular-nums">
                    {cert.scholarshipAwardInr > 0
                      ? `₹${cert.scholarshipAwardInr.toLocaleString('en-IN')}`
                      : 'Verified'}
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-white/15">
                <div className="space-y-1 text-center sm:text-left">
                  <p className="font-mono text-xs font-bold text-[#ffd34d]">{cert.certCode}</p>
                  <p className="text-[11px] text-[#bfdbfe]">
                    Issued on{' '}
                    {new Date(cert.issuedAt).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </p>
                  <p className="text-[11px] font-bold text-[#4ade80] inline-flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>QR Authenticity Signed</span>
                  </p>
                </div>
                {qrUrl && (
                  <div className="p-1.5 rounded-xl bg-white shrink-0">
                    <img src={qrUrl} alt={`QR verification for ${cert.certCode}`} className="w-20 h-20 block" />
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void downloadCertificatePng(cert, qrUrl)}
                className="stage-btn-gold min-h-[46px] px-4 py-2.5 text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Download PNG Certificate</span>
              </button>
              <button
                type="button"
                onClick={() => void copyVerifyLink()}
                className="stage-btn min-h-[46px] px-4 py-2.5 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {copied ? <Check className="w-4 h-4 text-[#4ade80] shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
                <span>{copied ? 'Verify Link Copied' : 'Copy Verify Link'}</span>
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

export function DigitalAdmitCardModal({
  contestId,
  onClose,
}: {
  contestId: string | null;
  onClose: () => void;
}) {
  const [admit, setAdmit] = useState<AdmitCardData | null>(null);
  const [qrUrl, setQrUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!contestId) {
      setAdmit(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    api.studyHub
      .getAdmitCard(contestId)
      .then((res) => {
        if (!cancelled) setAdmit(res.admitCard);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load admit card');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [contestId]);

  useEffect(() => {
    if (!admit) {
      setQrUrl('');
      return;
    }
    const payload =
      typeof window !== 'undefined'
        ? `${window.location.origin}/?ticket=${encodeURIComponent(admit.ticketNo)}`
        : admit.ticketNo;
    void QRCode.toDataURL(payload, {
      width: 220,
      margin: 1,
      color: { dark: '#050a3a', light: '#ffffff' },
    }).then(setQrUrl);
  }, [admit]);

  if (!contestId) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Digital Exam Hall Admit Card"
      className="fixed inset-0 z-50 bg-[#050a3a]/88 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div className="stage-card w-full max-w-xl p-4 sm:p-6 space-y-4 my-auto">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Ticket className="w-5 h-5 text-[#ffd34d] shrink-0" />
            <h2 className="stage-heading font-display text-base sm:text-xl font-black truncate">
              Exam Hall Admit Card
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admit card"
            className="min-w-[40px] min-h-[40px] rounded-full bg-white/10 hover:bg-white/20 grid place-items-center text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs sm:text-sm text-[#bfdbfe]">
            Preparing official exam hall ticket...
          </div>
        ) : error ? (
          <div className="p-4 rounded-xl bg-[#e03144]/25 border border-[#e03144] text-xs sm:text-sm text-white font-semibold">
            {error}
          </div>
        ) : admit ? (
          <>
            <div className="rounded-2xl border-2 border-[#38bdf8] bg-gradient-to-br from-[#081353] to-[#050a3a] p-4 space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-white/15">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-[10px] font-extrabold text-[#ffd34d] uppercase tracking-wider">
                    India&apos;s Best Scholarship · Hall Ticket
                  </p>
                  <h3 className="font-display text-base sm:text-lg font-black text-white">
                    {admit.contestTitle}
                  </h3>
                  <p className="font-mono text-xs font-bold text-[#4ade80]">{admit.ticketNo}</p>
                </div>
                {qrUrl && (
                  <div className="p-1.5 rounded-xl bg-white shrink-0">
                    <img src={qrUrl} alt={`Hall ticket QR ${admit.ticketNo}`} className="w-20 h-20 block" />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="stage-subcard p-2.5">
                  <p className="text-[10px] text-[#93c5fd]">Candidate Name</p>
                  <p className="font-bold text-white truncate mt-0.5">{admit.candidateName}</p>
                </div>
                <div className="stage-subcard p-2.5">
                  <p className="text-[10px] text-[#93c5fd]">Level · Batch · Seat</p>
                  <p className="font-mono font-bold text-[#ffd34d] tabular-nums mt-0.5">
                    L{admit.level} · #{admit.batchNumber} · Seat {admit.seatNumber}
                  </p>
                </div>
                <div className="stage-subcard p-2.5">
                  <p className="text-[10px] text-[#93c5fd]">State &amp; School</p>
                  <p className="font-semibold text-white truncate mt-0.5">
                    {admit.state} · {admit.institution}
                  </p>
                </div>
                <div className="stage-subcard p-2.5">
                  <p className="text-[10px] text-[#93c5fd]">Exam Status</p>
                  <p className="font-bold text-[#4ade80] truncate mt-0.5">{admit.statusLabel}</p>
                </div>
              </div>

              <div className="rounded-xl bg-[#0b4d2a]/60 border border-[#4ade80]/60 p-3 space-y-1 text-xs">
                <p className="font-bold text-[#ffd34d] inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span>Live Exam: {admit.liveExamAt || 'Daily · 08:00 PM IST'}</span>
                </p>
                <p className="text-[#dcfce7] leading-snug">{admit.liveExamNotice}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void downloadAdmitCardPng(admit, qrUrl)}
              className="stage-btn-gold w-full min-h-[46px] px-4 py-2.5 text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Download PNG Admit Card</span>
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}

export function CertificateVerifierModal({
  certCode,
  onClose,
}: {
  certCode: string | null;
  onClose: () => void;
}) {
  const [cert, setCert] = useState<CertificateData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!certCode) {
      setCert(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    api.studyHub
      .verifyCertificate(certCode.trim())
      .then((res) => {
        if (cancelled) return;
        if (res.valid && res.certificate) {
          setCert(res.certificate);
        } else {
          setCert(null);
          setError(res.error || 'Certificate code could not be verified');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setCert(null);
          setError(err instanceof Error ? err.message : 'Verification failed');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [certCode]);

  if (!certCode) return null;

  if (cert) {
    return <DigitalCertificateModal attemptId={null} initialCert={cert} onClose={onClose} />;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Certificate Verification Result"
      className="fixed inset-0 z-50 bg-[#050a3a]/88 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="stage-card w-full max-w-md p-5 space-y-4 text-center">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#ffd34d]">
            <QrCode className="w-4 h-4" />
            <span>Certificate Lookup</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lookup"
            className="min-w-[38px] min-h-[38px] rounded-full bg-white/10 grid place-items-center text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="py-8 text-xs sm:text-sm text-[#bfdbfe]">
            Verifying signature for <span className="font-mono text-[#ffd34d]">{certCode}</span>...
          </div>
        ) : (
          <div className="py-4 space-y-3">
            <XCircle className="w-10 h-10 text-[#ff7b8a] mx-auto" />
            <p className="text-sm font-bold text-white">Invalid or Unknown Certificate</p>
            <p className="text-xs text-[#bfdbfe]">{error}</p>
            <button type="button" onClick={onClose} className="stage-btn min-h-[42px] px-5 py-2 text-xs font-bold">
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function VerifiedBadgeIcon() {
  return <CheckCircle2 className="w-3.5 h-3.5 text-[#4ade80] shrink-0" />;
}
