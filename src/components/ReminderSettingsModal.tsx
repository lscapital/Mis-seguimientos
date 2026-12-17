import { useState } from 'react';
import { Bell, LogOut, Volume2, X } from 'lucide-react';
import { updateAgentSettings } from '../services/prospectService';
import type { AgentProfile } from '../types';
import { playReminderChime } from '../utils/formatters';

interface ReminderSettingsModalProps {
  profile: AgentProfile;
  notifPermission: NotificationPermission | 'unsupported';
  onRequestNotifPermission: () => Promise<void>;
  onSignOut: () => void;
  onClose: () => void;
  onSaved: (msg: string) => void;
}

export function ReminderSettingsModal({
  profile,
  notifPermission,
  onRequestNotifPermission,
  onSignOut,
  onClose,
  onSaved,
}: ReminderSettingsModalProps) {
  const [minutesBefore, setMinutesBefore] = useState(profile.reminderMinutesBefore);
  const [soundEnabled, setSoundEnabled] = useState(profile.soundEnabled);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateAgentSettings(profile.agentId, {
        reminderMinutesBefore: minutesBefore,
        soundEnabled,
      });
      onSaved('Preferencias de recordatorio actualizadas');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-end md:items-center justify-center md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="w-full md:max-w-md bg-white rounded-t-3xl md:rounded-2xl border border-slate-200 overflow-hidden shadow-xl">
        <div className="md:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3" />

        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 id="settings-title" className="font-display text-lg font-bold text-slate-900">
              Recordatorios y cuenta
            </h2>
            <p className="text-xs text-slate-500 truncate">{profile.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:bg-slate-100 flex items-center justify-center"
            aria-label="Cerrar ajustes"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-5">
          {/* Browser Notifications */}
          <div className="flex items-center justify-between gap-4 border border-slate-200 rounded-2xl p-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
                <Bell className="w-4 h-4 text-blue-600 shrink-0" />
                Notificaciones del dispositivo
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {notifPermission === 'granted'
                  ? 'Activas en este navegador o teléfono.'
                  : notifPermission === 'denied'
                    ? 'Bloqueadas en la configuración del navegador.'
                    : notifPermission === 'unsupported'
                      ? 'Este navegador no soporta alertas del sistema.'
                      : 'Actívalas para recibir avisos aunque cambies de pestaña.'}
              </p>
            </div>
            {notifPermission === 'default' && (
              <button
                type="button"
                onClick={() => void onRequestNotifPermission()}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 whitespace-nowrap shrink-0"
              >
                Activar
              </button>
            )}
            {notifPermission === 'granted' && (
              <span className="text-xs font-medium text-emerald-700 shrink-0">Activas</span>
            )}
          </div>

          {/* Lead time */}
          <div>
            <label htmlFor="lead-time" className="block text-xs font-medium text-slate-700 mb-1.5">
              Avisar antes de la hora programada
            </label>
            <select
              id="lead-time"
              value={minutesBefore}
              onChange={(e) => setMinutesBefore(Number(e.target.value))}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900"
            >
              <option value={0}>Exactamente a la hora</option>
              <option value={5}>5 minutos antes</option>
              <option value={10}>10 minutos antes</option>
              <option value={15}>15 minutos antes</option>
              <option value={30}>30 minutos antes</option>
            </select>
          </div>

          {/* Sound Toggle */}
          <div className="flex items-center justify-between gap-4 border border-slate-200 rounded-2xl p-4">
            <div>
              <p className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
                <Volume2 className="w-4 h-4 text-slate-600" />
                Sonido de recordatorio
              </p>
              <button
                type="button"
                onClick={playReminderChime}
                className="text-xs text-blue-600 hover:underline mt-0.5"
              >
                Probar sonido ahora
              </button>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={soundEnabled}
              onClick={() => setSoundEnabled((prev) => !prev)}
              className={`w-12 h-7 rounded-full transition-colors p-0.5 shrink-0 ${
                soundEnabled ? 'bg-blue-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`block w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${
                  soundEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100 pb-safe">
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[44px] px-3.5 py-2 rounded-xl text-red-600 hover:bg-red-50 text-sm font-medium inline-flex items-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              Cerrar sesión
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? 'Guardando...' : 'Guardar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
