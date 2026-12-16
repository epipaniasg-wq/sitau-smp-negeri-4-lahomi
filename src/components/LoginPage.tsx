import React, { useState } from 'react';
import { ShieldCheck, Lock, LogIn, AlertTriangle, RefreshCw } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export const LoginPage: React.FC = () => {
  const {
    signInWithGoogle,
    signOut,
    firebaseUser,
    authError,
    unauthorizedReason,
    loading,
    signingIn,
    authStrategy,
    popupBlockedFallback,
  } = useAuth();
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [logoImgFailed, setLogoImgFailed] = useState(false);

  const isBusy = loading || signingIn;
  const buttonLabel = loading
    ? 'Memeriksa Sesi Login...'
    : signingIn
    ? authStrategy === 'REDIRECT'
      ? 'Mengalihkan ke Google...'
      : 'Membuka Login Google...'
    : 'Masuk dengan Akun Google Resmi';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Institutional Visual Column */}
      <div className="lg:w-1/2 relative bg-[#0F294A] text-white flex flex-col justify-between p-8 lg:p-12 overflow-hidden min-h-[280px]">
        {!heroImgFailed && (
          <img
            src="/src/assets/images/hero_smpn4_lahomi_1796611005028.jpg"
            alt="Lingkungan SMP Negeri 4 Lahomi"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-30"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#091b33] via-[#0F294A]/80 to-[#0F294A]/70" />

        <div className="relative z-10 flex items-center gap-3.5">
          {!logoImgFailed ? (
            <img
              src="/src/assets/images/logo_smpn4_lahomi_1796611003985.jpg"
              alt="Logo SMP Negeri 4 Lahomi"
              referrerPolicy="no-referrer"
              onError={() => setLogoImgFailed(true)}
              className="w-12 h-12 rounded-lg object-cover bg-white p-0.5 shadow-sm"
            />
          ) : (
            <div className="w-12 h-12 rounded-lg bg-sky-500/20 border border-sky-300/30 flex items-center justify-center font-display font-bold text-lg">
              S4
            </div>
          )}
          <div>
            <p className="text-xs font-medium text-sky-200 tracking-wide">Pemerintah Kabupaten Nias Barat</p>
            <h2 className="text-lg font-bold tracking-tight">SMP Negeri 4 Lahomi</h2>
          </div>
        </div>

        <div className="relative z-10 my-8 lg:my-0 max-w-xl">
          <h1 className="text-3xl lg:text-4xl font-bold leading-tight tracking-tight mb-4 text-balance">
            Sistem Informasi Tata Usaha Terpadu
          </h1>
          <p className="text-sm lg:text-base text-sky-100/90 leading-relaxed">
            Portal administrasi resmi internal SMP Negeri 4 Lahomi untuk pengelolaan kesiswaan, kepegawaian, persuratan otomatis, disposisi pimpinan, arsip digital, inventaris, keuangan, absensi, dan pelaporan terpadu.
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-4 text-xs text-sky-200/90 pt-4 border-t border-white/15">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-sky-300" />
            Akses Terbatas Petugas Terdaftar
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-4 h-4 text-sky-300" />
            Enkripsi & Audit Aktivitas Cloud Firestore
          </span>
        </div>
      </div>

      {/* Right Authentication Column */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-10 lg:p-16 bg-white">
        <div className="w-full max-w-md space-y-6">
          <div>
            <p className="text-xs font-semibold text-[#0284C7] tracking-wide mb-1">Portal Masuk Petugas</p>
            <h2 className="text-2xl font-bold text-[#0F294A] tracking-tight">Masuk ke SITAU</h2>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Gunakan akun Google resmi yang telah didaftarkan oleh Super Admin SMP Negeri 4 Lahomi. Pendaftaran bebas tidak diizinkan.
            </p>
          </div>

          {unauthorizedReason && (
            <div className="p-4 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-sm leading-relaxed">
                  <p className="font-semibold mb-1">Akses Ditolak</p>
                  <p>{unauthorizedReason}</p>
                </div>
              </div>
              {firebaseUser && (
                <button
                  type="button"
                  onClick={signOut}
                  disabled={isBusy}
                  className="text-xs font-semibold text-amber-900 underline hover:no-underline disabled:opacity-50"
                >
                  Keluar dari akun {firebaseUser.email} dan coba akun lain
                </button>
              )}
            </div>
          )}

          {authError && (
            <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 text-sm leading-relaxed space-y-3">
              <p>{authError}</p>
              {popupBlockedFallback && (
                <button
                  type="button"
                  onClick={() => signInWithGoogle('REDIRECT')}
                  disabled={isBusy}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0284C7] hover:bg-[#0369a1] rounded-lg transition-colors disabled:opacity-60"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Coba Masuk via Pengalihan Halaman (Redirect)</span>
                </button>
              )}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              onClick={() => signInWithGoogle()}
              disabled={isBusy}
              aria-busy={isBusy}
              className="w-full flex items-center justify-center gap-3 px-5 py-3.5 text-sm font-semibold text-white bg-[#0F294A] hover:bg-[#173a68] rounded-xl transition-colors shadow-sm disabled:opacity-60 disabled:cursor-not-allowed min-h-[48px]"
            >
              {isBusy ? (
                <RefreshCw className="w-5 h-5 animate-spin" />
              ) : (
                <LogIn className="w-5 h-5 text-sky-300" />
              )}
              <span>{buttonLabel}</span>
            </button>
          </div>

          <div className="pt-5 border-t border-slate-200 space-y-2.5 text-xs text-slate-500 leading-relaxed">
            <p className="font-semibold text-slate-700">Matriks Peran Pengguna Internal:</p>
            <p>
              Super Admin · Kepala Sekolah · Kepala Tata Usaha · Staf Tata Usaha · Operator Sekolah
            </p>
            <p>
              {authStrategy === 'REDIRECT'
                ? 'Pada HP Android/browser mobile, login menggunakan pengalihan halaman Google resmi agar stabil tanpa kendala pop-up.'
                : 'Pada laptop/komputer, login menggunakan jendela pop-up Google resmi. Tekan tombol masuk satu kali dan tunggu hingga selesai.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
