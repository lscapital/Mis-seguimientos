import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Phone,
  PhoneForwarded,
  Trash2,
  X,
} from 'lucide-react';
import {
  fetchProspectPhoto,
  markProspectClosed,
  moveNoAnswerToFollowUp,
  rescheduleProspectAttempt,
  updateProspectDetails,
} from '../services/prospectService';
import {
  SERVICE_LABELS,
  STATUS_LABELS,
  VALIDATION_LIMITS,
  type Prospect,
  type ServiceInterest,
} from '../types';
import {
  buildTelHref,
  buildWhatsAppHref,
  formatDateTimeLocalInput,
  formatRelativeCallback,
  getCallbackUrgency,
} from '../utils/formatters';

interface ProspectDetailSheetProps {
  uid: string;
  prospect: Prospect;
  now: Date;
  reminderMinutesBefore: number;
  onClose: () => void;
  onDelete: (prospect: Prospect) => void;
  onNotify: (msg: string) => void;
}

export function ProspectDetailSheet({
  uid,
  prospect,
  now,
  reminderMinutesBefore,
  onClose,
  onDelete,
  onNotify,
}: ProspectDetailSheetProps) {
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [loadingPhoto, setLoadingPhoto] = useState(false);
  const [showPhoto, setShowPhoto] = useState(false);

  const [mode, setMode] = useState<'view' | 'to_follow_up' | 'edit'>('view');
  const [firstName, setFirstName] = useState(prospect.firstName);
  const [lastName, setLastName] = useState(prospect.lastName);
  const [cedula, setCedula] = useState(prospect.cedula);
  const [phone, setPhone] = useState(prospect.phone);
  const [serviceInterest, setServiceInterest] = useState<ServiceInterest>(prospect.serviceInterest);
  const [notes, setNotes] = useState(prospect.notes);
  const [callbackValue, setCallbackValue] = useState(() =>
    formatDateTimeLocalInput(prospect.callbackAt)
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMode('view');
    setShowPhoto(false);
    setPhotoUrl(null);
    setFirstName(prospect.firstName);
    setLastName(prospect.lastName);
    setCedula(prospect.cedula);
    setPhone(prospect.phone);
    setServiceInterest(prospect.serviceInterest);
    setNotes(prospect.notes);
    setCallbackValue(formatDateTimeLocalInput(prospect.callbackAt));
  }, [prospect]);

  const handleLoadPhoto = async () => {
    if (showPhoto) {
      setShowPhoto(false);
      return;
    }
    setShowPhoto(true);
    if (photoUrl) return;
    setLoadingPhoto(true);
    try {
      const url = await fetchProspectPhoto(uid, prospect.id);
      setPhotoUrl(url);
    } finally {
      setLoadingPhoto(false);
    }
  };

  const handleCopy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      onNotify(`${label} copiado`);
    } catch {
      onNotify(`No se pudo copiar ${label.toLowerCase()}`);
    }
  };

  const handleQuickReschedule = async (minutes: number) => {
    setBusy(true);
    try {
      const next = new Date(Date.now() + minutes * 60000);
      await rescheduleProspectAttempt(uid, prospect, next);
      onNotify(`Reprogramado para ${formatRelativeCallback(next, new Date())}`);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleConvertFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const callbackDate = new Date(callbackValue);
    if (Number.isNaN(callbackDate.getTime())) return;
    setBusy(true);
    try {
      await moveNoAnswerToFollowUp(uid, prospect.id, {
        serviceInterest,
        notes,
        callbackAt: callbackDate,
        callAttempts: prospect.callAttempts + 1,
      });
      onNotify('Movido a Seguimiento');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const callbackDate = new Date(callbackValue);
    if (Number.isNaN(callbackDate.getTime())) return;
    setBusy(true);
    try {
      await updateProspectDetails(uid, prospect.id, {
        firstName,
        lastName,
        cedula,
        phone,
        serviceInterest,
        notes,
        callbackAt: callbackDate,
        hasPhoto: prospect.hasPhoto,
      });
      onNotify('Cambios guardados');
      setMode('view');
    } finally {
      setBusy(false);
    }
  };

  const handleCloseSale = async () => {
    setBusy(true);
    try {
      await markProspectClosed(uid, prospect.id, notes);
      onNotify('Prospecto marcado como cerrado');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const urgency = getCallbackUrgency(prospect, now, reminderMinutesBefore);
  const fullName = `${prospect.firstName} ${prospect.lastName}`.trim();

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-end md:items-stretch md:justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Detalles de ${fullName}`}
    >
      <div className="w-full md:max-w-md bg-white rounded-t-3xl md:rounded-none md:border-l border-slate-200 max-h-[90dvh] md:max-h-none flex flex-col overflow-hidden shadow-xl">
        <div className="md:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 shrink-0" />

        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <p className="text-xs text-slate-500">
              {STATUS_LABELS[prospect.status]} · {prospect.callAttempts}{' '}
              {prospect.callAttempts === 1 ? 'intento' : 'intentos'}
            </p>
            <h2 className="font-display text-xl font-bold text-slate-900 truncate mt-0.5">
              {fullName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center shrink-0"
            aria-label="Cerrar panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Quick Call / WhatsApp Actions */}
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={buildTelHref(prospect.phone)}
              className="min-h-[48px] px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors flex items-center justify-center gap-2"
            >
              <Phone className="w-4 h-4" />
              Llamar ahora
            </a>
            <a
              href={buildWhatsAppHref(prospect.phone, prospect.firstName)}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 transition-colors flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-4 h-4 text-emerald-600" />
              WhatsApp
            </a>
          </div>

          {/* Identity & Timing Table */}
          {mode === 'view' && (
            <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100">
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500">Teléfono</p>
                  <p className="text-sm font-mono font-semibold tabular-nums text-slate-900">
                    {prospect.phone}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy('Teléfono', prospect.phone)}
                  className="min-h-[40px] min-w-[40px] rounded-lg text-slate-500 hover:bg-slate-100 flex items-center justify-center"
                  aria-label="Copiar teléfono"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500">Cédula</p>
                  <p className="text-sm font-mono font-medium tabular-nums text-slate-900">
                    {prospect.cedula || 'Sin registrar'}
                  </p>
                </div>
                {prospect.cedula && (
                  <button
                    type="button"
                    onClick={() => void handleCopy('Cédula', prospect.cedula)}
                    className="min-h-[40px] min-w-[40px] rounded-lg text-slate-500 hover:bg-slate-100 flex items-center justify-center"
                    aria-label="Copiar cédula"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="px-4 py-3">
                <p className="text-xs text-slate-500">Próxima llamada programada</p>
                <p
                  className={`text-sm font-medium mt-0.5 tabular-nums ${
                    urgency === 'overdue'
                      ? 'text-red-600'
                      : urgency === 'due_soon'
                        ? 'text-amber-700'
                        : 'text-slate-900'
                  }`}
                >
                  {formatRelativeCallback(prospect.callbackAt, now)} ·{' '}
                  {prospect.callbackAt.toLocaleString('es-CR', {
                    day: 'numeric',
                    month: 'short',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </p>
              </div>

              <div className="px-4 py-3">
                <p className="text-xs text-slate-500">Interés Metrocom</p>
                <p className="text-sm text-slate-900 mt-0.5">
                  {SERVICE_LABELS[prospect.serviceInterest]}
                </p>
              </div>

              <div className="px-4 py-3">
                <p className="text-xs text-slate-500">Notas</p>
                <p className="text-sm text-slate-700 mt-0.5 whitespace-pre-wrap">
                  {prospect.notes || 'Sin notas adicionales.'}
                </p>
              </div>
            </div>
          )}

          {/* Photo Attachment Viewer */}
          {prospect.hasPhoto && mode === 'view' && (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleLoadPhoto}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-sm font-medium text-slate-800 flex items-center justify-center gap-2"
              >
                <ImageIcon className="w-4 h-4 text-slate-600" />
                {showPhoto ? 'Ocultar foto capturada' : 'Ver foto capturada'}
              </button>

              {showPhoto && (
                <div className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-900 min-h-[140px] flex items-center justify-center">
                  {loadingPhoto ? (
                    <div className="py-8 flex items-center gap-2 text-xs text-slate-300">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Cargando foto...
                    </div>
                  ) : photoUrl ? (
                    <img
                      src={photoUrl}
                      alt={`Captura de ${fullName}`}
                      className="w-full max-h-72 object-contain"
                    />
                  ) : (
                    <p className="py-8 text-xs text-slate-400">
                      Foto no disponible en este dispositivo.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Transition No Answer -> Follow Up Form */}
          {mode === 'to_follow_up' && (
            <form onSubmit={handleConvertFollowUp} className="space-y-3.5 bg-slate-50 border border-slate-200 rounded-2xl p-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Pasar a seguimiento (contestó)
              </h3>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Servicio que cotizó
                </label>
                <select
                  value={serviceInterest}
                  onChange={(e) => setServiceInterest(e.target.value as ServiceInterest)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                >
                  <option value="combo_internet_tv">Combo Internet + TV</option>
                  <option value="internet_fibra">Internet Fibra Óptica</option>
                  <option value="tv_digital">Televisión Digital</option>
                  <option value="empresarial">Plan Empresarial</option>
                  <option value="por_definir">Por definir</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Próxima llamada de seguimiento
                </label>
                <input
                  type="datetime-local"
                  required
                  value={callbackValue}
                  onChange={(e) => setCallbackValue(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Notas de la llamada
                </label>
                <textarea
                  rows={3}
                  maxLength={VALIDATION_LIMITS.notesMaxLength}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Pidió cobertura en Tibás, llamar mañana a las 10 a.m."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                />
              </div>
              <div className="flex gap-2 justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setMode('view')}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                >
                  {busy ? 'Guardando...' : 'Confirmar seguimiento'}
                </button>
              </div>
            </form>
          )}

          {/* Edit Details Form */}
          {mode === 'edit' && (
            <form onSubmit={handleSaveEdit} className="space-y-3 bg-slate-50 border border-slate-200 rounded-2xl p-4">
              <h3 className="text-sm font-semibold text-slate-900">Editar prospecto</h3>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Nombre"
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                />
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Apellidos"
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                />
                <input
                  type="text"
                  value={cedula}
                  onChange={(e) => setCedula(e.target.value)}
                  placeholder="Cédula"
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono tabular-nums"
                />
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Teléfono"
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono tabular-nums"
                />
              </div>
              <select
                value={serviceInterest}
                onChange={(e) => setServiceInterest(e.target.value as ServiceInterest)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
              >
                <option value="por_definir">Por definir</option>
                <option value="combo_internet_tv">Combo Internet + TV</option>
                <option value="internet_fibra">Internet Fibra Óptica</option>
                <option value="tv_digital">Televisión Digital</option>
                <option value="empresarial">Plan Empresarial</option>
              </select>
              <input
                type="datetime-local"
                required
                value={callbackValue}
                onChange={(e) => setCallbackValue(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono tabular-nums"
              />
              <textarea
                rows={2}
                maxLength={VALIDATION_LIMITS.notesMaxLength}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notas"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
              />
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setMode('view')}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold"
                >
                  {busy ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
            </form>
          )}

          {/* Contextual Workflow Actions */}
          {mode === 'view' && prospect.status === 'no_answer' && (
            <div className="space-y-3 pt-1">
              <p className="text-xs font-medium text-slate-600">
                ¿Cómo resultó la nueva llamada?
              </p>

              <button
                type="button"
                onClick={() => setMode('to_follow_up')}
                disabled={busy}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors flex items-center justify-center gap-2"
              >
                <PhoneForwarded className="w-4 h-4" />
                Contestó · Pasar a seguimiento
              </button>

              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: '+30 min', mins: 30 },
                  { label: '+1 hora', mins: 60 },
                  { label: '+2 horas', mins: 120 },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleQuickReschedule(opt.mins)}
                    className="min-h-[42px] px-2 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center justify-center gap-1"
                  >
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    {opt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => onDelete(prospect)}
                disabled={busy}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm font-medium hover:bg-red-100 transition-colors flex items-center justify-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                No volvió a contestar · Eliminar
              </button>
            </div>
          )}

          {mode === 'view' && prospect.status === 'follow_up' && (
            <div className="space-y-2.5 pt-1">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setMode('edit')}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50"
                >
                  Editar / Reprogramar
                </button>
                <button
                  type="button"
                  onClick={() => void handleCloseSale()}
                  disabled={busy}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 inline-flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Cerrar venta
                </button>
              </div>
              <button
                type="button"
                onClick={() => onDelete(prospect)}
                disabled={busy}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm font-medium hover:bg-red-100 inline-flex items-center justify-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                Eliminar prospecto
              </button>
            </div>
          )}

          {mode === 'view' && prospect.status === 'closed' && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onDelete(prospect)}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-sm font-medium hover:bg-slate-100 inline-flex items-center justify-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                Eliminar del historial
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
