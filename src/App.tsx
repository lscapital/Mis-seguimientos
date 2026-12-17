import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  AlertTriangle,
  Bell,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  Inbox,
  Loader2,
  Phone,
  PhoneMissed,
  PhoneOutgoing,
  Search,
  Settings,
  Trash2,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { BrandMark } from './components/BrandMark';
import { CameraCaptureModal } from './components/CameraCaptureModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ProspectDetailSheet } from './components/ProspectDetailSheet';
import { ReminderSettingsModal } from './components/ReminderSettingsModal';
import { auth } from './firebase';
import {
  createProspectWithPhoto,
  deleteProspectAndPhoto,
  ensureAgentProfile,
  subscribeToProspects,
} from './services/prospectService';
import {
  SERVICE_LABELS,
  STATUS_LABELS,
  type AgentProfile,
  type Prospect,
} from './types';
import {
  buildTelHref,
  formatRelativeCallback,
  getCallbackUrgency,
  playReminderChime,
} from './utils/formatters';

type NavFilter = 'all' | 'no_answer' | 'follow_up' | 'reminders' | 'closed';

interface ToastState {
  message: string;
  undoProspect?: Prospect;
}

function DashboardApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AgentProfile | null>(null);
  const [prospects, setProspects] = useState<Prospect[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  const [filter, setFilter] = useState<NavFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureMode, setCaptureMode] = useState<'no_answer' | 'follow_up'>('no_answer');
  const [selectedProspectId, setSelectedProspectId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [now, setNow] = useState(() => new Date());
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  const notifiedIdsRef = useRef<Set<string>>(new Set());
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, undoProspect?: Prospect) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ message, undoProspect });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, undoProspect ? 6000 : 3500);
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          const loadedProfile = await ensureAgentProfile(firebaseUser);
          setProfile(loadedProfile);
        } catch (err) {
          setDataError(err instanceof Error ? err.message : 'Error cargando perfil del agente.');
        }
      } else {
        setProfile(null);
        setProspects([]);
        setLoadingData(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Live per-agent Firestore subscription
  useEffect(() => {
    const uid = user?.uid;
    if (!authReady || !uid || !profile) return;
    setLoadingData(true);
    setDataError(null);

    const unsubscribe = subscribeToProspects(
      uid,
      (items) => {
        setProspects(items);
        setLoadingData(false);
      },
      (err) => {
        setDataError(err.message);
        setLoadingData(false);
      }
    );
    return unsubscribe;
  }, [authReady, user?.uid, profile]);

  // Local 15s clock tick for urgency & reminders (no Firestore reads)
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  // Trigger Browser Notification + Chime for newly due reminders
  useEffect(() => {
    if (!profile || prospects.length === 0) return;
    const leadMs = profile.reminderMinutesBefore * 60000;

    for (const p of prospects) {
      if (p.status === 'closed') continue;
      const diff = p.callbackAt.getTime() - now.getTime();
      const reminderKey = `${p.id}_${p.callbackAt.getTime()}`;

      if (diff <= leadMs && diff >= -3600000 && !notifiedIdsRef.current.has(reminderKey)) {
        notifiedIdsRef.current.add(reminderKey);

        if (profile.soundEnabled) {
          playReminderChime();
        }

        if (
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          const fullName = `${p.firstName} ${p.lastName}`.trim();
          const label =
            p.status === 'no_answer' ? 'Rellamar (No contestó)' : 'Llamada de seguimiento';
          try {
            new Notification(`${label}: ${fullName}`, {
              body: `Tel: ${p.phone} · ${formatRelativeCallback(p.callbackAt, now)}`,
              tag: reminderKey,
            });
          } catch {
            // Ignore mobile browser notification constructor restrictions
          }
        }
      }
    }
  }, [now, profile, prospects]);

  const handleRequestNotifPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const result = await Notification.requestPermission();
    setNotifPermission(result);
    if (result === 'granted') {
      showToast('Notificaciones activadas en este dispositivo');
    }
  };

  const leadMinutes = profile?.reminderMinutesBefore ?? 10;

  const stats = useMemo(() => {
    let noAnswerCount = 0;
    let followUpCount = 0;
    let reminderCount = 0;
    let closedCount = 0;

    for (const p of prospects) {
      if (p.status === 'no_answer') noAnswerCount += 1;
      if (p.status === 'follow_up') followUpCount += 1;
      if (p.status === 'closed') closedCount += 1;
      const urgency = getCallbackUrgency(p, now, leadMinutes);
      if (urgency === 'overdue' || urgency === 'due_soon') {
        reminderCount += 1;
      }
    }

    return { noAnswerCount, followUpCount, reminderCount, closedCount };
  }, [prospects, now, leadMinutes]);

  const urgentProspects = useMemo(() => {
    return prospects.filter((p) => {
      if (p.status === 'closed') return false;
      const u = getCallbackUrgency(p, now, leadMinutes);
      return u === 'overdue' || u === 'due_soon';
    });
  }, [prospects, now, leadMinutes]);

  const filteredProspects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return prospects.filter((p) => {
      if (filter === 'all' && p.status === 'closed') return false;
      if (filter === 'no_answer' && p.status !== 'no_answer') return false;
      if (filter === 'follow_up' && p.status !== 'follow_up') return false;
      if (filter === 'closed' && p.status !== 'closed') return false;
      if (filter === 'reminders') {
        if (p.status === 'closed') return false;
        const u = getCallbackUrgency(p, now, leadMinutes);
        if (u !== 'overdue' && u !== 'due_soon' && u !== 'today') return false;
      }

      if (!q) return true;
      const haystack = `${p.firstName} ${p.lastName} ${p.cedula} ${p.phone} ${p.notes}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [prospects, filter, searchQuery, now, leadMinutes]);

  const selectedProspect = useMemo(
    () => prospects.find((p) => p.id === selectedProspectId) || null,
    [prospects, selectedProspectId]
  );

  const handleDeleteProspect = async (prospect: Prospect) => {
    if (!user) return;
    if (selectedProspectId === prospect.id) {
      setSelectedProspectId(null);
    }
    await deleteProspectAndPhoto(user.uid, prospect.id, prospect.hasPhoto);
    showToast(
      `Eliminado: ${prospect.firstName} ${prospect.lastName}`.trim(),
      prospect
    );
  };

  const handleUndoDelete = async (prospect: Prospect) => {
    if (!user) return;
    setToast(null);
    await createProspectWithPhoto(user.uid, {
      firstName: prospect.firstName,
      lastName: prospect.lastName,
      cedula: prospect.cedula,
      phone: prospect.phone,
      status: prospect.status === 'closed' ? 'follow_up' : prospect.status,
      callAttempts: prospect.callAttempts,
      serviceInterest: prospect.serviceInterest,
      notes: prospect.notes,
      callbackAt: prospect.callbackAt,
    });
    showToast('Prospecto restaurado');
  };

  const openCapture = (mode: 'no_answer' | 'follow_up') => {
    setCaptureMode(mode);
    setCaptureOpen(true);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
          <span>Cargando sesión de Metrocom...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  const navItems: { id: NavFilter; label: string; shortLabel: string; count?: number }[] = [
    { id: 'all', label: 'Activos', shortLabel: 'Activos', count: stats.noAnswerCount + stats.followUpCount },
    { id: 'no_answer', label: 'No Contestan', shortLabel: 'Sin Resp.', count: stats.noAnswerCount },
    { id: 'follow_up', label: 'En Seguimiento', shortLabel: 'Seguim.', count: stats.followUpCount },
    { id: 'reminders', label: 'Recordatorios', shortLabel: 'Alertas', count: stats.reminderCount },
    { id: 'closed', label: 'Cerrados', shortLabel: 'Cerrados', count: stats.closedCount },
  ];

  const activeNavTitle = navItems.find((n) => n.id === filter)?.label || 'Prospectos';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar (lg+) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200 min-h-screen sticky top-0 h-screen">
        <div className="px-5 h-16 border-b border-slate-100 flex items-center gap-3 shrink-0">
          <BrandMark size={30} />
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Metrocom CR
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Filtros de prospectos">
          {navItems.map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl text-sm font-medium flex items-center justify-between transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span>{item.label}</span>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    active ? 'text-blue-700 font-semibold' : 'text-slate-400'
                  }`}
                >
                  {item.count ?? 0}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Agent Isolated Session Card */}
        <div className="p-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="w-full p-3 rounded-xl hover:bg-slate-50 transition-colors flex items-center justify-between gap-2 text-left"
          >
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {profile?.displayName || user.displayName || 'Agente'}
              </p>
              <p className="text-xs text-slate-500 truncate">Agenda privada · Ajustes</p>
            </div>
            <Settings className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      </aside>

      {/* Main Viewport */}
      <div className="flex-1 min-w-0 flex flex-col pb-24 lg:pb-8">
        {/* Top Bar (Desktop sticky, Mobile non-sticky to respect <=15% sticky cap) */}
        <header className="bg-white border-b border-slate-200 lg:sticky lg:top-0 lg:z-30">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 lg:h-16 flex items-center justify-between gap-4 lg:gap-8">
            <div className="flex items-center gap-3 min-w-0">
              <div className="lg:hidden">
                <BrandMark size={28} />
              </div>
              <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                {activeNavTitle}
              </h1>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="min-h-[44px] min-w-[44px] lg:min-w-0 lg:px-3 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-2 text-xs font-medium whitespace-nowrap"
                aria-label="Configurar recordatorios"
              >
                <Bell className="w-4 h-4 text-slate-600" />
                <span className="hidden sm:inline">Recordatorios</span>
              </button>

              <button
                type="button"
                onClick={() => openCapture(filter === 'follow_up' ? 'follow_up' : 'no_answer')}
                className="hidden sm:inline-flex min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Camera className="w-4 h-4" />
                Capturar Prospecto
              </button>
            </div>
          </div>
        </header>

        <main className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-5">
          {/* Urgent Reminders Banner */}
          {urgentProspects.length > 0 && (
            <section
              aria-label="Recordatorios urgentes"
              className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-amber-900">
                  <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                  <h2 className="text-sm font-semibold">
                    {urgentProspects.length === 1
                      ? '1 llamada programada requiere atención'
                      : `${urgentProspects.length} llamadas programadas requieren atención`}
                  </h2>
                </div>
                {notifPermission === 'default' && (
                  <button
                    type="button"
                    onClick={() => void handleRequestNotifPermission()}
                    className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                  >
                    Activar avisos
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {urgentProspects.slice(0, 4).map((p) => {
                  const u = getCallbackUrgency(p, now, leadMinutes);
                  const fullName = `${p.firstName} ${p.lastName}`.trim();
                  return (
                    <div
                      key={p.id}
                      className="bg-white border border-amber-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedProspectId(p.id)}
                        className="min-w-0 text-left flex-1"
                      >
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {fullName}
                        </p>
                        <p
                          className={`text-xs tabular-nums truncate ${
                            u === 'overdue' ? 'text-red-600 font-medium' : 'text-amber-700'
                          }`}
                        >
                          {STATUS_LABELS[p.status]} · {formatRelativeCallback(p.callbackAt, now)}
                        </p>
                      </button>
                      <a
                        href={buildTelHref(p.phone)}
                        className="min-h-[40px] px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        Llamar
                      </a>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 4-Metric KPI Strip (tabular numerals, zero pill clutter) */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label="Resumen del día">
            <button
              type="button"
              onClick={() => setFilter('no_answer')}
              className={`text-left bg-white border rounded-2xl p-4 transition-colors ${
                filter === 'no_answer' ? 'border-blue-500' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <p className="text-xs text-slate-500">Por rellamar (No contestó)</p>
              <p className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {stats.noAnswerCount}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setFilter('follow_up')}
              className={`text-left bg-white border rounded-2xl p-4 transition-colors ${
                filter === 'follow_up' ? 'border-blue-500' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <p className="text-xs text-slate-500">En seguimiento</p>
              <p className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {stats.followUpCount}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setFilter('reminders')}
              className={`text-left bg-white border rounded-2xl p-4 transition-colors ${
                filter === 'reminders' ? 'border-blue-500' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <p className="text-xs text-slate-500">Alertas pendientes</p>
              <p
                className={`font-display text-2xl font-bold tabular-nums mt-1 ${
                  stats.reminderCount > 0 ? 'text-red-600' : 'text-slate-900'
                }`}
              >
                {stats.reminderCount}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setFilter('closed')}
              className={`text-left bg-white border rounded-2xl p-4 transition-colors ${
                filter === 'closed' ? 'border-blue-500' : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <p className="text-xs text-slate-500">Ventas cerradas</p>
              <p className="font-display text-2xl font-bold text-emerald-700 tabular-nums mt-1">
                {stats.closedCount}
              </p>
            </button>
          </section>

          {/* Search & Quick Capture Split */}
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por nombre, cédula o teléfono..."
                className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openCapture('no_answer')}
                className="flex-1 sm:flex-none min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <PhoneMissed className="w-3.5 h-3.5 text-amber-600" />
                Foto · No contestó
              </button>
              <button
                type="button"
                onClick={() => openCapture('follow_up')}
                className="flex-1 sm:flex-none min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <PhoneOutgoing className="w-3.5 h-3.5 text-blue-600" />
                Foto · Seguimiento
              </button>
            </div>
          </div>

          {dataError && (
            <div
              role="alert"
              className="p-4 rounded-2xl bg-red-50 border border-red-200 flex items-start gap-3 text-sm text-red-700"
            >
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{dataError}</span>
            </div>
          )}

          {/* Loading Skeleton */}
          {loadingData ? (
            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {[1, 2, 3, 4].map((row) => (
                <div key={row} className="p-4 flex items-center justify-between gap-4 animate-pulse">
                  <div className="space-y-2 flex-1">
                    <div className="h-4 bg-slate-200 rounded w-44" />
                    <div className="h-3 bg-slate-100 rounded w-64" />
                  </div>
                  <div className="h-9 bg-slate-100 rounded-xl w-24" />
                </div>
              ))}
            </div>
          ) : filteredProspects.length === 0 ? (
            /* Empty State */
            <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-12 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                <Inbox className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  {searchQuery
                    ? 'Sin coincidencias para tu búsqueda'
                    : 'Tu lista en esta sección está limpia'}
                </h2>
                <p className="text-sm text-slate-500">
                  {searchQuery
                    ? 'Prueba con otro nombre, número de cédula o teléfono.'
                    : 'Cuando un cliente no conteste tras dos intentos o pida información de Internet/TV, tómale una foto para registrarlo con recordatorio.'}
                </p>
              </div>
              {!searchQuery && (
                <button
                  type="button"
                  onClick={() => openCapture('no_answer')}
                  className="min-h-[46px] px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 inline-flex items-center gap-2"
                >
                  <Camera className="w-4 h-4" />
                  Tomar primera foto
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop High-Density Table (md+) */}
              <div className="hidden md:block bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Prospecto</th>
                      <th className="py-3 px-4">Cédula</th>
                      <th className="py-3 px-4">Teléfono</th>
                      <th className="py-3 px-4">Estado / Servicio</th>
                      <th className="py-3 px-4">Rellamada</th>
                      <th className="py-3 px-4 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredProspects.map((p) => {
                      const urgency = getCallbackUrgency(p, now, leadMinutes);
                      const fullName = `${p.firstName} ${p.lastName}`.trim();
                      return (
                        <tr
                          key={p.id}
                          className="hover:bg-slate-50/80 transition-colors cursor-pointer"
                          onClick={() => setSelectedProspectId(p.id)}
                        >
                          <td className="py-3 px-4">
                            <p className="font-semibold text-slate-900">{fullName}</p>
                            {p.notes && (
                              <p className="text-xs text-slate-500 truncate max-w-[220px]">
                                {p.notes}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700">
                            {p.cedula || '—'}
                          </td>
                          <td className="py-3 px-4 font-mono text-sm tabular-nums text-slate-900">
                            {p.phone}
                          </td>
                          <td className="py-3 px-4">
                            <p
                              className={`text-xs font-medium ${
                                p.status === 'no_answer'
                                  ? 'text-amber-700'
                                  : p.status === 'follow_up'
                                    ? 'text-blue-700'
                                    : 'text-emerald-700'
                              }`}
                            >
                              {STATUS_LABELS[p.status]} · {p.callAttempts}{' '}
                              {p.callAttempts === 1 ? 'vez' : 'veces'}
                            </p>
                            <p className="text-xs text-slate-500">
                              {SERVICE_LABELS[p.serviceInterest]}
                            </p>
                          </td>
                          <td className="py-3 px-4 tabular-nums">
                            {p.status === 'closed' ? (
                              <span className="text-xs text-slate-500">Finalizado</span>
                            ) : (
                              <span
                                className={`text-xs font-medium ${
                                  urgency === 'overdue'
                                    ? 'text-red-600'
                                    : urgency === 'due_soon'
                                      ? 'text-amber-700'
                                      : 'text-slate-700'
                                }`}
                              >
                                {formatRelativeCallback(p.callbackAt, now)}
                              </span>
                            )}
                          </td>
                          <td
                            className="py-3 px-4 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-1.5">
                              <a
                                href={buildTelHref(p.phone)}
                                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 inline-flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <Phone className="w-3.5 h-3.5" />
                                Llamar
                              </a>
                              {p.status === 'no_answer' && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteProspect(p)}
                                  title="No volvió a contestar · Eliminar"
                                  className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 text-xs font-medium hover:bg-red-100 inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Eliminar
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Ergonomic Card List (<md, iPhone & Android) */}
              <div className="md:hidden space-y-3">
                {filteredProspects.map((p) => {
                  const urgency = getCallbackUrgency(p, now, leadMinutes);
                  const fullName = `${p.firstName} ${p.lastName}`.trim();
                  return (
                    <article
                      key={p.id}
                      className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedProspectId(p.id)}
                        className="w-full text-left flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <h3 className="font-display text-base font-bold text-slate-900 truncate">
                            {fullName}
                          </h3>
                          <p className="text-xs text-slate-500 font-mono tabular-nums truncate">
                            {p.phone}
                            {p.cedula ? ` · Céd. ${p.cedula}` : ''}
                          </p>
                          <p className="text-xs text-slate-600 tabular-nums">
                            <span
                              className={
                                p.status === 'no_answer'
                                  ? 'text-amber-700 font-medium'
                                  : p.status === 'follow_up'
                                    ? 'text-blue-700 font-medium'
                                    : 'text-emerald-700 font-medium'
                              }
                            >
                              {STATUS_LABELS[p.status]}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span
                              className={
                                urgency === 'overdue'
                                  ? 'text-red-600 font-medium'
                                  : urgency === 'due_soon'
                                    ? 'text-amber-700 font-medium'
                                    : 'text-slate-600'
                              }
                            >
                              {p.status === 'closed'
                                ? SERVICE_LABELS[p.serviceInterest]
                                : formatRelativeCallback(p.callbackAt, now)}
                            </span>
                          </p>
                        </div>
                        <ChevronRight className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                      </button>

                      <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                        <a
                          href={buildTelHref(p.phone)}
                          className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                        >
                          <Phone className="w-4 h-4" />
                          Llamar
                        </a>
                        {p.status === 'no_answer' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setSelectedProspectId(p.id)}
                              className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium flex items-center justify-center gap-1.5"
                            >
                              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                              Contestó
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteProspect(p)}
                              aria-label={`Eliminar a ${fullName} por no contestar`}
                              className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-red-700 flex items-center justify-center"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setSelectedProspectId(p.id)}
                            className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-medium flex items-center justify-center gap-1.5"
                          >
                            Gestionar
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Thumb Navigation Bar (<lg) */}
      <nav
        aria-label="Navegación móvil"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-5 items-center h-14 px-1">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`min-h-[44px] flex flex-col items-center justify-center ${
              filter === 'all' ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <Inbox className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5 whitespace-nowrap">Activos</span>
          </button>

          <button
            type="button"
            onClick={() => setFilter('no_answer')}
            className={`min-h-[44px] flex flex-col items-center justify-center ${
              filter === 'no_answer' ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <PhoneMissed className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5 whitespace-nowrap">No Contesta</span>
          </button>

          <button
            type="button"
            onClick={() => openCapture(filter === 'follow_up' ? 'follow_up' : 'no_answer')}
            aria-label="Capturar prospecto con cámara"
            className="min-h-[44px] flex flex-col items-center justify-center"
          >
            <span className="w-11 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm active:scale-95 transition-transform">
              <Camera className="w-5 h-5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFilter('follow_up')}
            className={`min-h-[44px] flex flex-col items-center justify-center ${
              filter === 'follow_up' ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <PhoneOutgoing className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5 whitespace-nowrap">Seguim.</span>
          </button>

          <button
            type="button"
            onClick={() => setFilter('reminders')}
            className={`min-h-[44px] flex flex-col items-center justify-center relative ${
              filter === 'reminders' ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <Bell className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5 whitespace-nowrap">
              Alertas{stats.reminderCount > 0 ? ` (${stats.reminderCount})` : ''}
            </span>
          </button>
        </div>
      </nav>

      {/* Capture Modal */}
      {captureOpen && (
        <CameraCaptureModal
          uid={user.uid}
          initialMode={captureMode}
          onClose={() => setCaptureOpen(false)}
          onSaved={(msg) => showToast(msg)}
        />
      )}

      {/* Detail Inspector / Bottom Sheet */}
      {selectedProspect && (
        <ProspectDetailSheet
          uid={user.uid}
          prospect={selectedProspect}
          now={now}
          reminderMinutesBefore={leadMinutes}
          onClose={() => setSelectedProspectId(null)}
          onDelete={(p) => void handleDeleteProspect(p)}
          onNotify={(msg) => showToast(msg)}
        />
      )}

      {/* Reminder & Account Settings Modal */}
      {settingsOpen && profile && (
        <ReminderSettingsModal
          profile={profile}
          notifPermission={notifPermission}
          onRequestNotifPermission={handleRequestNotifPermission}
          onSignOut={() => {
            setSettingsOpen(false);
            void signOut(auth);
          }}
          onClose={() => setSettingsOpen(false)}
          onSaved={(msg) => {
            setProfile((prev) =>
              prev ? { ...prev, updatedAt: new Date() } : prev
            );
            void ensureAgentProfile(user).then(setProfile);
            showToast(msg);
          }}
        />
      )}

      {/* Feedback & Undo Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-3 max-w-[92vw]"
        >
          <span className="text-sm font-medium truncate">{toast.message}</span>
          {toast.undoProspect && (
            <button
              type="button"
              onClick={() => void handleUndoDelete(toast.undoProspect!)}
              className="text-xs font-semibold text-blue-300 hover:text-blue-200 whitespace-nowrap shrink-0"
            >
              Deshacer
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DashboardApp />
    </ErrorBoundary>
  );
}
