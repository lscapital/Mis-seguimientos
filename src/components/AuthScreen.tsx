import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { BellRing, Camera, ShieldCheck, Smartphone } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { BrandMark } from './BrandMark';

export function AuthScreen() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) {
        setError('Cerraste la ventana de inicio de sesión. Intenta de nuevo.');
      } else {
        setError('No se pudo iniciar sesión con Google. Verifica tu conexión e intenta de nuevo.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-6 py-5 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <BrandMark size={34} />
          <span className="font-display text-lg font-bold tracking-tight text-slate-900">
            Metrocom Seguimiento
          </span>
        </div>
        <button
          type="button"
          onClick={handleSignIn}
          disabled={loading}
          className="px-4 py-2 min-h-[40px] rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          {loading ? 'Conectando...' : 'Entrar'}
        </button>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-6 py-8 lg:py-16 grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        <section className="lg:col-span-6 space-y-6">
          <p className="text-sm font-medium text-blue-700">
            Metrocom Costa Rica · Control Privado por Agente
          </p>
          <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance]">
            Captura prospectos con una foto y no pierdas ninguna rellamada
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-xl">
            Diseñado para agentes en laptop, iPhone y Android. Toma una fotografía de tu base de datos, extrae nombre, cédula y teléfono al instante y programa recordatorios privados sin mezclar datos con otros agentes.
          </p>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <button
              type="button"
              onClick={handleSignIn}
              disabled={loading}
              className="min-h-[48px] px-6 py-3 rounded-xl bg-blue-600 text-white font-medium text-sm hover:bg-blue-700 active:scale-[0.99] transition-all disabled:opacity-60 flex items-center justify-center gap-3 whitespace-nowrap"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#FFFFFF"
                  d="M21.35 11.1H12v2.98h5.35c-.24 1.38-1.02 2.55-2.18 3.33v2.77h3.52c2.06-1.9 3.25-4.7 3.25-8.01 0-.68-.06-1.35-.19-2.07z"
                />
                <path
                  fill="#DBEAFE"
                  d="M12 21.5c2.95 0 5.42-.98 7.23-2.65l-3.52-2.77c-.98.66-2.23 1.05-3.71 1.05-2.85 0-5.27-1.92-6.13-4.51H2.23v2.84C4.03 19.04 7.72 21.5 12 21.5z"
                />
                <path
                  fill="#BFDBFE"
                  d="M5.87 12.62a5.88 5.88 0 0 1 0-3.74V6.04H2.23a9.5 9.5 0 0 0 0 8.52l3.64-1.94z"
                />
                <path
                  fill="#EFF6FF"
                  d="M12 6.37c1.61 0 3.05.55 4.19 1.64l3.14-3.14C17.41 3.09 14.94 2 12 2 7.72 2 4.03 4.46 2.23 8.04l3.64 2.84C6.73 8.29 9.15 6.37 12 6.37z"
                />
              </svg>
              {loading ? 'Abriendo Google...' : 'Iniciar sesión con Google'}
            </button>
            <span className="text-xs text-slate-500 sm:pl-2">
              Sincroniza tu lista entre teléfono y computadora
            </span>
          </div>
        </section>

        <section className="lg:col-span-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">Flujo diario del agente</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Internet Fibra Óptica · Televisión Digital
                </p>
              </div>
              <span className="font-mono text-xs text-slate-500 tabular-nums">CR · +506</span>
            </div>

            <div className="space-y-5">
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <Camera className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    1. Foto rápida y lectura automática
                  </h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Apunta la cámara a la pantalla o lista y extrae nombre, apellido, cédula y teléfono en segundos.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    2. Control de No Contestan y Seguimiento
                  </h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Programa a qué hora volver a llamar. Si vuelve a no contestar, elimínalo en un toque; si pide info, pásalo a seguimiento.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <BellRing className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    3. Recordatorios en tu sesión privada
                  </h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    Recibe alertas visuales y sonoras antes de cada llamada. Tus clientes nunca se mezclan con los de otro asesor.
                  </p>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex items-center gap-2.5 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" />
              <span>Acceso aislado por cuenta individual de Google</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
