import type { Prospect } from '../types';

export type CallbackUrgency = 'overdue' | 'due_soon' | 'today' | 'upcoming' | 'closed';

export function getCallbackUrgency(
  prospect: Prospect,
  now: Date,
  reminderMinutesBefore: number
): CallbackUrgency {
  if (prospect.status === 'closed') return 'closed';
  const diffMs = prospect.callbackAt.getTime() - now.getTime();
  const diffMins = diffMs / 60000;

  if (diffMins <= 0) return 'overdue';
  if (diffMins <= Math.max(5, reminderMinutesBefore)) return 'due_soon';

  const sameDay =
    prospect.callbackAt.getFullYear() === now.getFullYear() &&
    prospect.callbackAt.getMonth() === now.getMonth() &&
    prospect.callbackAt.getDate() === now.getDate();

  return sameDay ? 'today' : 'upcoming';
}

export function formatRelativeCallback(callbackAt: Date, now: Date): string {
  const diffMs = callbackAt.getTime() - now.getTime();
  const absMins = Math.round(Math.abs(diffMs) / 60000);

  if (diffMs < 0) {
    if (absMins < 1) return 'Vencido ahora';
    if (absMins < 60) return `Vencido hace ${absMins} min`;
    const hours = Math.floor(absMins / 60);
    if (hours < 24) return `Vencido hace ${hours} h`;
    const days = Math.floor(hours / 24);
    return `Vencido hace ${days} d`;
  }

  if (absMins <= 1) return 'En 1 min';
  if (absMins < 60) return `En ${absMins} min`;

  const timeText = callbackAt.toLocaleTimeString('es-CR', {
    hour: 'numeric',
    minute: '2-digit',
  });

  const sameDay =
    callbackAt.getFullYear() === now.getFullYear() &&
    callbackAt.getMonth() === now.getMonth() &&
    callbackAt.getDate() === now.getDate();

  if (sameDay) return `Hoy ${timeText}`;

  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow =
    callbackAt.getFullYear() === tomorrow.getFullYear() &&
    callbackAt.getMonth() === tomorrow.getMonth() &&
    callbackAt.getDate() === tomorrow.getDate();

  if (isTomorrow) return `Mañana ${timeText}`;

  const dateText = callbackAt.toLocaleDateString('es-CR', {
    day: 'numeric',
    month: 'short',
  });
  return `${dateText} ${timeText}`;
}

export function formatDateTimeLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

export function buildTelHref(phone: string): string {
  const digits = phone.replace(/[^0-9+]/g, '');
  if (!digits) return '#';
  if (digits.startsWith('+')) return `tel:${digits}`;
  if (digits.length === 8) return `tel:+506${digits}`;
  return `tel:${digits}`;
}

export function buildWhatsAppHref(phone: string, firstName: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '#';
  const crDigits = digits.length === 8 ? `506${digits}` : digits;
  const text = encodeURIComponent(
    `Hola ${firstName || ''}, le saluda su asesor de Metrocom Costa Rica para brindarle la información de Internet y TV solicitada.`
  );
  return `https://wa.me/${crDigits}?text=${text}`;
}

export function playReminderChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    playTone(587.33, now, 0.18); // D5
    playTone(880.0, now + 0.16, 0.28); // A5
    setTimeout(() => {
      void ctx.close();
    }, 800);
  } catch {
    // Audio playback may be blocked until user gesture
  }
}
