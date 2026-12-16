import React, { useState } from 'react';
import {
  Archive,
  Bell,
  BookOpen,
  CalendarCheck,
  CheckSquare,
  ClipboardList,
  FileBarChart,
  FileInput,
  FileOutput,
  FileUp,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShieldAlert,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { canViewModule, ModuleKey, NotificationItem, ROLE_LABELS } from '../types';

interface NavItem {
  key: ModuleKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: string;
}

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dasbor Utama', icon: LayoutDashboard, group: 'Ringkasan' },
  { key: 'students', label: 'Data Siswa', icon: GraduationCap, group: 'Data Pokok' },
  { key: 'import_students', label: 'Import Data Siswa', icon: FileUp, group: 'Data Pokok' },
  { key: 'teachers', label: 'Data Guru', icon: UserCheck, group: 'Data Pokok' },
  { key: 'import_teachers', label: 'Import Data Guru', icon: FileUp, group: 'Data Pokok' },
  { key: 'staff', label: 'Data Pegawai', icon: Users, group: 'Data Pokok' },
  { key: 'classes', label: 'Data Kelas & Rombel', icon: BookOpen, group: 'Data Pokok' },
  { key: 'incoming_letters', label: 'Surat Masuk', icon: FileInput, group: 'Persuratan' },
  { key: 'outgoing_letters', label: 'Surat Keluar', icon: FileOutput, group: 'Persuratan' },
  { key: 'dispositions', label: 'Disposisi Pimpinan', icon: ClipboardList, group: 'Persuratan' },
  { key: 'archives', label: 'Arsip Digital', icon: Archive, group: 'Persuratan' },
  { key: 'inventory', label: 'Inventaris Sekolah', icon: Package, group: 'Operasional TU' },
  { key: 'finances', label: 'Keuangan Sekolah', icon: Wallet, group: 'Operasional TU' },
  { key: 'attendance', label: 'Absensi Guru & Staf', icon: CalendarCheck, group: 'Operasional TU' },
  { key: 'tasks', label: 'Manajemen Tugas TU', icon: CheckSquare, group: 'Operasional TU' },
  { key: 'reports', label: 'Laporan Otomatis', icon: FileBarChart, group: 'Pelaporan & Sistem' },
  { key: 'users', label: 'Manajemen User Full', icon: ShieldAlert, group: 'Pelaporan & Sistem' },
  { key: 'settings', label: 'Pengaturan Sekolah', icon: Settings, group: 'Pelaporan & Sistem' },
  { key: 'activity_logs', label: 'Log Aktivitas', icon: ShieldAlert, group: 'Pelaporan & Sistem' },
];

export const Layout: React.FC<{
  activeModule: ModuleKey;
  onSelectModule: (key: ModuleKey) => void;
  notifications: NotificationItem[];
  onMarkNotifRead: (id: string) => void;
  children: React.ReactNode;
}> = ({ activeModule, onSelectModule, notifications, onMarkNotifRead, children }) => {
  const { profile, schoolSetting, signOut } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);

  const visibleNav = NAV_ITEMS.filter((item) => canViewModule(profile, item.key));
  const groups = Array.from(new Set(visibleNav.map((n) => n.group)));
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const activeNav = NAV_ITEMS.find((n) => n.key === activeModule);

  const handleNavClick = (key: ModuleKey) => {
    onSelectModule(key);
    setSidebarOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/45 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-[268px] shrink-0 bg-[#0F294A] text-white flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } no-print`}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            {!logoError ? (
              <img
                src={schoolSetting?.logoUrl || '/src/assets/images/logo_smpn4_lahomi_1796611003985.jpg'}
                alt="Logo Sekolah"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-9 h-9 rounded-lg object-cover bg-white p-0.5 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-sky-500/25 flex items-center justify-center text-sm font-bold shrink-0">
                S4
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-bold tracking-tight truncate">SITAU</p>
              <p className="text-[11px] text-sky-200 truncate">SMP Negeri 4 Lahomi</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 text-sky-200 hover:text-white"
            aria-label="Tutup menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {groups.map((groupName) => (
            <div key={groupName}>
              <p className="px-3 mb-1.5 text-[11px] font-semibold text-sky-200/70 tracking-wide">
                {groupName}
              </p>
              <div className="space-y-0.5">
                {visibleNav
                  .filter((item) => item.group === groupName)
                  .map((item) => {
                    const Icon = item.icon;
                    const active = activeModule === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => handleNavClick(item.key)}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left min-h-[42px] ${
                          active
                            ? 'bg-[#0284C7] text-white shadow-sm'
                            : 'text-slate-200 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-1.5">
          <button
            type="button"
            onClick={() => handleNavClick('profile')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition-colors ${
              activeModule === 'profile' ? 'bg-white/15' : 'hover:bg-white/10'
            }`}
          >
            <div className="w-8 h-8 rounded-full bg-sky-400/20 border border-sky-300/30 flex items-center justify-center text-xs font-bold shrink-0">
              {(profile?.displayName || 'U').slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{profile?.displayName}</p>
              <p className="text-[11px] text-sky-200 truncate">
                {profile ? ROLE_LABELS[profile.role] : ''}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={signOut}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-sky-100 hover:bg-rose-500/20 hover:text-rose-100 transition-colors min-h-[38px]"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Keluar Aplikasi</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: 3 clean zones */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 lg:px-7 py-3 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 min-h-[40px] min-w-[40px] flex items-center justify-center"
              aria-label="Buka navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-xs text-slate-500 truncate">
                {activeNav?.group || 'Akun'} / {activeNav?.label || 'Profil Pengguna'}
              </p>
              <h1 className="text-base sm:text-lg font-bold text-[#0F294A] truncate">
                {activeNav?.label || 'Profil Pengguna'}
              </h1>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs text-slate-600 whitespace-nowrap shrink-0">
            <span>{schoolSetting?.namaSekolah || 'SMP Negeri 4 Lahomi'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-[#0284C7]">
              TA {schoolSetting?.tahunPelajaranAktif || '2026/2027'}
            </span>
          </div>

          <div className="relative flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              className="relative p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 min-h-[40px] min-w-[40px] flex items-center justify-center"
              aria-label="Buka notifikasi"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.5 text-[10px] font-bold bg-rose-600 text-white rounded-md tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-sm font-semibold text-[#0F294A]">Notifikasi</span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    Tutup
                  </button>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                  {notifications.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500 text-center">
                      Belum ada notifikasi baru.
                    </p>
                  ) : (
                    notifications.slice(0, 12).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => onMarkNotifRead(n.id)}
                        className={`w-full text-left p-3.5 hover:bg-slate-50 transition-colors ${
                          n.isRead ? 'bg-white' : 'bg-sky-50/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-0.5">
                          <span className="text-xs font-semibold text-[#0F294A] truncate">
                            {n.judul}
                          </span>
                          {!n.isRead && (
                            <span className="text-[10px] font-semibold text-[#0284C7] shrink-0">
                              Baru
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 leading-snug">{n.pesan}</p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-7 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
