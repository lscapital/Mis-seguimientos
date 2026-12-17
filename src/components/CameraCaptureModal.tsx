import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  Clock,
  ImagePlus,
  Loader2,
  PhoneMissed,
  PhoneOutgoing,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { createProspectWithPhoto } from '../services/prospectService';
import {
  VALIDATION_LIMITS,
  type ExtractedProspectData,
  type ServiceInterest,
} from '../types';
import { formatDateTimeLocalInput } from '../utils/formatters';
import { processCapturedImage } from '../utils/imageTools';

interface CameraCaptureModalProps {
  uid: string;
  initialMode?: 'no_answer' | 'follow_up';
  onClose: () => void;
  onSaved: (message: string) => void;
}

function getDefaultCallbackDate(minutesFromNow: number): Date {
  return new Date(Date.now() + minutesFromNow * 60000);
}

function getTomorrowAt(hour: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(hour, 0, 0, 0);
  return d;
}

export function CameraCaptureModal({
  uid,
  initialMode = 'no_answer',
  onClose,
  onSaved,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [syncThumbUrl, setSyncThumbUrl] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractHint, setExtractHint] = useState<string | null>(null);

  // Form state
  const [status, setStatus] = useState<'no_answer' | 'follow_up'>(initialMode);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [cedula, setCedula] = useState('');
  const [phone, setPhone] = useState('');
  const [callAttempts, setCallAttempts] = useState(initialMode === 'no_answer' ? 2 : 1);
  const [serviceInterest, setServiceInterest] = useState<ServiceInterest>(
    initialMode === 'follow_up' ? 'combo_internet_tv' : 'por_definir'
  );
  const [notes, setNotes] = useState('');
  const [callbackValue, setCallbackValue] = useState(() =>
    formatDateTimeLocalInput(getDefaultCallbackDate(60))
  );
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startLiveCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Tu navegador no permite cámara en vivo aquí. Usa "Cámara del teléfono" o "Subir foto".'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 50);
    } catch {
      setCameraError(
        'No se pudo abrir la cámara en vivo. Puedes usar "Cámara del teléfono" o subir una captura.'
      );
    }
  };

  const runExtraction = async (blob: Blob) => {
    setExtracting(true);
    setExtractError(null);
    setExtractHint(null);
    try {
      const prepared = await processCapturedImage(blob);
      setPreviewUrl(prepared.previewDataUrl);
      setSyncThumbUrl(prepared.syncThumbnailDataUrl);

      const res = await fetch('/api/extract-prospect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: prepared.extractionBase64,
          mimeType: prepared.extractionMimeType,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Error al leer los datos de la imagen.');
      }

      const extracted = data as ExtractedProspectData;
      if (extracted.firstName) setFirstName(extracted.firstName);
      if (extracted.lastName) setLastName(extracted.lastName);
      if (extracted.cedula) setCedula(extracted.cedula);
      if (extracted.phone) setPhone(extracted.phone);
      if (extracted.rawHint) {
        setExtractHint(extracted.rawHint);
      } else if (extracted.confidence === 'high') {
        setExtractHint('Datos detectados automáticamente. Verifica antes de guardar.');
      }
    } catch (err) {
      setExtractError(
        err instanceof Error
          ? err.message
          : 'No pudimos leer la imagen automáticamente. Puedes llenar los datos manualmente.'
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    stopCamera();
    canvas.toBlob(
      (blob) => {
        if (blob) {
          void runExtraction(blob);
        }
      },
      'image/jpeg',
      0.92
    );
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopCamera();
    void runExtraction(file);
    e.target.value = '';
  };

  const applyPreset = (date: Date) => {
    setCallbackValue(formatDateTimeLocalInput(date));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanFirstName = firstName.trim();
    const cleanPhone = phone.replace(/[^0-9+\-() ]/g, '').trim();
    const cleanCedula = cedula.replace(/[^0-9A-Za-z\- ]/g, '').trim();

    if (!cleanFirstName) {
      setFormError('Escribe el nombre del prospecto.');
      return;
    }
    if (cleanPhone.length < VALIDATION_LIMITS.phoneMinLength) {
      setFormError('Ingresa un número de teléfono válido (ej. 8888-8888).');
      return;
    }
    if (cleanCedula && !VALIDATION_LIMITS.cedulaPattern.test(cleanCedula)) {
      setFormError('La cédula solo puede contener letras, números y guiones.');
      return;
    }

    const callbackDate = new Date(callbackValue);
    if (Number.isNaN(callbackDate.getTime())) {
      setFormError('Selecciona una fecha y hora válida para volver a llamar.');
      return;
    }

    setSaving(true);
    try {
      await createProspectWithPhoto(uid, {
        firstName: cleanFirstName,
        lastName: lastName.trim(),
        cedula: cleanCedula,
        phone: cleanPhone,
        status,
        callAttempts,
        serviceInterest,
        notes: notes.trim(),
        callbackAt: callbackDate,
        previewDataUrl: previewUrl,
        syncThumbnailDataUrl: syncThumbUrl,
      });
      onSaved(
        status === 'no_answer'
          ? 'Guardado en No Contestan con recordatorio.'
          : 'Guardado en Seguimiento con recordatorio.'
      );
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar el prospecto.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-end md:items-center justify-center md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="capture-modal-title"
    >
      <div className="w-full md:max-w-2xl bg-white rounded-t-3xl md:rounded-2xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden shadow-xl">
        <div className="md:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 shrink-0" />

        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 id="capture-modal-title" className="font-display text-lg font-bold text-slate-900">
              Capturar prospecto
            </h2>
            <p className="text-xs text-slate-500">
              Toma una foto de la base de datos o ingresa los datos directo
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center transition-colors"
            aria-label="Cerrar captura"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Camera / Image Capture Section */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
            {cameraActive ? (
              <div className="space-y-3">
                <div className="relative rounded-xl overflow-hidden bg-slate-950 aspect-[4/3] max-h-64 w-full flex items-center justify-center">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-4 border border-white/40 rounded-lg" />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50"
                  >
                    Cancelar cámara
                  </button>
                  <button
                    type="button"
                    onClick={handleCaptureFrame}
                    className="min-h-[48px] px-6 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 flex items-center gap-2"
                  >
                    <Camera className="w-4 h-4" />
                    Tomar foto ahora
                  </button>
                </div>
              </div>
            ) : previewUrl ? (
              <div className="flex flex-col sm:flex-row gap-4 items-start">
                <div className="relative w-full sm:w-40 h-32 rounded-xl overflow-hidden border border-slate-200 bg-slate-900 shrink-0">
                  <img
                    src={previewUrl}
                    alt="Captura de prospecto"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 space-y-2.5 w-full">
                  {extracting ? (
                    <div className="flex items-center gap-2.5 text-sm font-medium text-blue-700">
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>Leyendo nombre, cédula y teléfono...</span>
                    </div>
                  ) : extractError ? (
                    <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{extractError}</span>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
                      <Check className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        {extractHint ||
                          'Foto guardada. Revisa los campos extraídos antes de guardar.'}
                      </span>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => nativeCameraInputRef.current?.click()}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Repetir foto
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewUrl(null);
                        setSyncThumbUrl(null);
                        setExtractError(null);
                        setExtractHint(null);
                      }}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800"
                    >
                      Quitar foto
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => nativeCameraInputRef.current?.click()}
                    className="min-h-[48px] px-4 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <Camera className="w-4 h-4 shrink-0" />
                    Cámara del teléfono
                  </button>
                  <button
                    type="button"
                    onClick={startLiveCamera}
                    className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <ImagePlus className="w-4 h-4 shrink-0" />
                    Cámara en vivo
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <Upload className="w-4 h-4 shrink-0" />
                    Subir captura
                  </button>
                </div>
                {cameraError && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                    {cameraError}
                  </p>
                )}
              </div>
            )}

            <input
              ref={nativeCameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={handleFileSelected}
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileSelected}
            />
          </div>

          {/* Classification Switch */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">
              Resultado de la llamada
            </label>
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setStatus('no_answer');
                  setCallAttempts(2);
                }}
                className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                  status === 'no_answer'
                    ? 'bg-white text-amber-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <PhoneMissed className="w-4 h-4 shrink-0" />
                No contestó (2x)
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatus('follow_up');
                  setCallAttempts(1);
                  if (serviceInterest === 'por_definir') {
                    setServiceInterest('combo_internet_tv');
                  }
                }}
                className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                  status === 'follow_up'
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <PhoneOutgoing className="w-4 h-4 shrink-0" />
                Pidió info · Seguimiento
              </button>
            </div>
          </div>

          {/* Extracted / Manual Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="p-firstname" className="block text-xs font-medium text-slate-700 mb-1">
                Nombre *
              </label>
              <input
                id="p-firstname"
                type="text"
                required
                maxLength={VALIDATION_LIMITS.firstNameMaxLength}
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Ej. Carlos"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="p-lastname" className="block text-xs font-medium text-slate-700 mb-1">
                Apellidos
              </label>
              <input
                id="p-lastname"
                type="text"
                maxLength={VALIDATION_LIMITS.lastNameMaxLength}
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Ej. Mora Solís"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="p-cedula" className="block text-xs font-medium text-slate-700 mb-1">
                Cédula
              </label>
              <input
                id="p-cedula"
                type="text"
                maxLength={VALIDATION_LIMITS.cedulaMaxLength}
                value={cedula}
                onChange={(e) => setCedula(e.target.value)}
                placeholder="Ej. 1-1456-0789"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>

            <div>
              <label htmlFor="p-phone" className="block text-xs font-medium text-slate-700 mb-1">
                Teléfono *
              </label>
              <input
                id="p-phone"
                type="tel"
                required
                maxLength={VALIDATION_LIMITS.phoneMaxLength}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Ej. 8888-8888"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>
          </div>

          {/* Callback Schedule & Reminder */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="p-callback" className="text-xs font-medium text-slate-700 inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-500" />
                Hora para volver a llamar *
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { label: '+30 min', onClick: () => applyPreset(getDefaultCallbackDate(30)) },
                { label: '+1 hora', onClick: () => applyPreset(getDefaultCallbackDate(60)) },
                { label: '+2 horas', onClick: () => applyPreset(getDefaultCallbackDate(120)) },
                { label: 'Mañana 9 a.m.', onClick: () => applyPreset(getTomorrowAt(9)) },
                { label: 'Mañana 2 p.m.', onClick: () => applyPreset(getTomorrowAt(14)) },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={preset.onClick}
                  className="min-h-[36px] px-3 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <input
              id="p-callback"
              type="datetime-local"
              required
              value={callbackValue}
              onChange={(e) => setCallbackValue(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          {/* Service Interest & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="p-service" className="block text-xs font-medium text-slate-700 mb-1">
                Servicio de interés Metrocom
              </label>
              <select
                id="p-service"
                value={serviceInterest}
                onChange={(e) => setServiceInterest(e.target.value as ServiceInterest)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              >
                <option value="por_definir">Por definir</option>
                <option value="combo_internet_tv">Combo Internet + TV</option>
                <option value="internet_fibra">Internet Fibra Óptica</option>
                <option value="tv_digital">Televisión Digital</option>
                <option value="empresarial">Plan Empresarial</option>
              </select>
            </div>

            <div>
              <label htmlFor="p-attempts" className="block text-xs font-medium text-slate-700 mb-1">
                Intentos realizados
              </label>
              <input
                id="p-attempts"
                type="number"
                min={1}
                max={20}
                value={callAttempts}
                onChange={(e) => setCallAttempts(Math.max(1, Number(e.target.value) || 1))}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="p-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Notas rápidas (zona, velocidad, horario preferido)
            </label>
            <textarea
              id="p-notes"
              rows={2}
              maxLength={VALIDATION_LIMITS.notesMaxLength}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                status === 'no_answer'
                  ? 'Ej. Se llamó dos veces a las 10:15 a.m., mandó a buzón.'
                  : 'Ej. Vive en Heredia, cotizó 300 Mbps + TV, llamar después de las 4 p.m.'
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          {formError && (
            <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div className="pt-2 pb-safe flex items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || extracting}
              className="min-h-[44px] px-6 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-60 inline-flex items-center gap-2"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {saving ? 'Guardando...' : 'Guardar prospecto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
