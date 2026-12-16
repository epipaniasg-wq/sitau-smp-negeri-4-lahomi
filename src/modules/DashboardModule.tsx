import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  BookOpen,
  CheckSquare,
  FileInput,
  FileOutput,
  GraduationCap,
  Package,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { where } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { fetchAllActivityLogs, listCollection } from '../services/firestoreService';
import {
  ActivityLog,
  ArchiveItem,
  canViewModule,
  IncomingLetter,
  InventoryItem,
  ModuleKey,
  OutgoingLetter,
  SchoolClass,
  Staff,
  Student,
  TaskItem,
  Teacher,
  UserInvite,
  UserProfile,
} from '../types';
import { getInviteLifecycleStatus } from '../utils/userManagementHelpers';
import { LoadingTableSkeleton, StatusLabel } from '../components/ui/SharedUI';

interface DashboardCounts {
  students: number;
  teachers: number;
  staff: number;
  classes: number;
  incoming: number;
  outgoing: number;
  archives: number;
  inventory: number;
  pendingTasks: number;
}

interface UserSummaryCounts {
  activeUsers: number;
  pendingInvites: number;
  inactiveAccounts: number;
  totalAccounts: number;
}

export const DashboardModule: React.FC<{ onNavigate: (m: ModuleKey) => void }> = ({ onNavigate }) => {
  const { profile, schoolSetting } = useAuth();
  const [loading, setLoading] = useState(true);
  const [counts, setCounts] = useState<DashboardCounts>({
    students: 0,
    teachers: 0,
    staff: 0,
    classes: 0,
    incoming: 0,
    outgoing: 0,
    archives: 0,
    inventory: 0,
    pendingTasks: 0,
  });
  const [userSummary, setUserSummary] = useState<UserSummaryCounts>({
    activeUsers: 0,
    pendingInvites: 0,
    inactiveAccounts: 0,
    totalAccounts: 0,
  });
  const [recentLogs, setRecentLogs] = useState<ActivityLog[]>([]);
  const [pendingTasksList, setPendingTasksList] = useState<TaskItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    setLoadError(null);
    try {
      const isLeadership = ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'KEPALA_TU'].includes(profile.role);

      const results = await Promise.allSettled([
        listCollection<Student>('students', [], 500),
        listCollection<Teacher>('teachers', [], 200),
        listCollection<Staff>('staff', [], 200),
        listCollection<SchoolClass>('classes', [], 100),
        listCollection<IncomingLetter>('incoming_letters', [], 300),
        listCollection<OutgoingLetter>('outgoing_letters', [], 300),
        listCollection<InventoryItem>('inventory', [], 300),
        listCollection<TaskItem>('tasks', [], 200),
      ]);

      const unwrap = <T,>(res: PromiseSettledResult<T[]>): T[] =>
        res.status === 'fulfilled' ? res.value : [];

      const failedCount = results.filter((r) => r.status === 'rejected').length;
      if (failedCount === results.length) {
        setLoadError('Tidak dapat terhubung ke Cloud Firestore. Periksa koneksi internet Anda lalu muat ulang.');
      }

      const stu = unwrap(results[0] as PromiseSettledResult<Student[]>);
      const tch = unwrap(results[1] as PromiseSettledResult<Teacher[]>);
      const stf = unwrap(results[2] as PromiseSettledResult<Staff[]>);
      const cls = unwrap(results[3] as PromiseSettledResult<SchoolClass[]>);
      const inc = unwrap(results[4] as PromiseSettledResult<IncomingLetter[]>);
      const out = unwrap(results[5] as PromiseSettledResult<OutgoingLetter[]>);
      const inv = unwrap(results[6] as PromiseSettledResult<InventoryItem[]>);
      const tsk = unwrap(results[7] as PromiseSettledResult<TaskItem[]>);

      let archCount = 0;
      try {
        if (isLeadership) {
          const arch = await listCollection<ArchiveItem>('archives', [], 300);
          archCount = arch.length;
        } else {
          const arch = await listCollection<ArchiveItem>('archives', [where('accessLevel', '==', 'SEMUA_STAF')], 200);
          archCount = arch.length;
        }
      } catch {
        archCount = 0;
      }

      const unfinished = tsk.filter((t) => t.status !== 'SELESAI');
      setPendingTasksList(unfinished.slice(0, 6));

      setCounts({
        students: stu.filter((s) => s.status === 'AKTIF').length,
        teachers: tch.filter((t) => t.status === 'AKTIF').length,
        staff: stf.filter((s) => s.status === 'AKTIF').length,
        classes: cls.filter((c) => c.status === 'AKTIF').length,
        incoming: inc.length,
        outgoing: out.length,
        archives: archCount,
        inventory: inv.length,
        pendingTasks: unfinished.length,
      });

      if (canViewModule(profile, 'activity_logs')) {
        try {
          const logs = await fetchAllActivityLogs(8);
          setRecentLogs(logs);
        } catch {
          setRecentLogs([]);
        }
      }

      if (canViewModule(profile, 'users')) {
        try {
          const [usrList, invList] = await Promise.all([
            listCollection<UserProfile>('users', [], 150),
            listCollection<UserInvite>('user_invites', [], 150),
          ]);
          const registeredEmails = new Set(usrList.map((u) => u.email.trim().toLowerCase()));
          const activeUsers = usrList.filter((u) => u.isActive && u.status === 'AKTIF').length;
          const unacceptedInvites = invList.filter(
            (inv) => !registeredEmails.has(inv.email.trim().toLowerCase())
          );
          const pendingInvites = unacceptedInvites.filter(
            (inv) => getInviteLifecycleStatus(inv) === 'PENDING'
          ).length;
          const inactiveUsers = usrList.filter((u) => !u.isActive || u.status === 'NONAKTIF').length;
          const inactiveInvites = unacceptedInvites.filter((inv) => {
            const lc = getInviteLifecycleStatus(inv);
            return lc === 'EXPIRED' || lc === 'REVOKED';
          }).length;
          const uniqueTotal = new Set([
            ...usrList.map((u) => u.email.trim().toLowerCase()),
            ...invList.map((inv) => inv.email.trim().toLowerCase()),
          ]).size;
          setUserSummary({
            activeUsers,
            pendingInvites,
            inactiveAccounts: inactiveUsers + inactiveInvites,
            totalAccounts: uniqueTotal,
          });
        } catch {
          // ignore if permissions unavailable
        }
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Gagal memuat ringkasan dasbor.');
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const statCards: Array<{ label: string; value: number; target: ModuleKey; icon: React.ComponentType<{ className?: string }> }> = [
    { label: 'Siswa Aktif', value: counts.students, target: 'students', icon: GraduationCap },
    { label: 'Guru Aktif', value: counts.teachers, target: 'teachers', icon: UserCheck },
    { label: 'Pegawai TU', value: counts.staff, target: 'staff', icon: Users },
    { label: 'Rombel / Kelas', value: counts.classes, target: 'classes', icon: BookOpen },
    { label: 'Surat Masuk', value: counts.incoming, target: 'incoming_letters', icon: FileInput },
    { label: 'Surat Keluar', value: counts.outgoing, target: 'outgoing_letters', icon: FileOutput },
    { label: 'Arsip Digital', value: counts.archives, target: 'archives', icon: Archive },
    { label: 'Aset Inventaris', value: counts.inventory, target: 'inventory', icon: Package },
    { label: 'Tugas Belum Selesai', value: counts.pendingTasks, target: 'tasks', icon: CheckSquare },
  ];

  const chartData = [
    { kategori: 'Siswa', jumlah: counts.students },
    { kategori: 'Guru', jumlah: counts.teachers },
    { kategori: 'Pegawai', jumlah: counts.staff },
    { kategori: 'Surat Masuk', jumlah: counts.incoming },
    { kategori: 'Surat Keluar', jumlah: counts.outgoing },
    { kategori: 'Arsip', jumlah: counts.archives },
    { kategori: 'Inventaris', jumlah: counts.inventory },
  ];

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-[#0F294A] text-white rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs text-sky-200 font-medium">
            {schoolSetting?.namaSekolah || 'SMP Negeri 4 Lahomi'} · NPSN {schoolSetting?.npsn || '-'}
          </p>
          <h2 className="text-xl font-bold tracking-tight mt-1">
            Selamat Datang, {profile?.displayName}
          </h2>
          <p className="text-sm text-sky-100/85 mt-1">
            Ringkasan operasional tata usaha dan administrasi sekolah secara langsung dari Cloud Firestore.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('reports')}
          className="px-4 py-2.5 text-xs font-semibold bg-[#0284C7] hover:bg-sky-500 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[42px]"
        >
          Buka Pusat Laporan
        </button>
      </div>

      {loadError && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-900">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={loadDashboard}
            className="px-3 py-1.5 font-semibold bg-white border border-rose-300 rounded-lg hover:bg-rose-100 self-start sm:self-auto"
          >
            Coba Muat Ulang
          </button>
        </div>
      )}

      {/* KPI Cards */}
      {loading ? (
        <LoadingTableSkeleton rows={3} />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.label}
                type="button"
                onClick={() => onNavigate(card.target)}
                className="bg-white border border-slate-200 hover:border-[#0284C7] rounded-xl p-4 text-left transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-slate-500 mb-2">
                  <span className="text-xs font-medium truncate">{card.label}</span>
                  <Icon className="w-4 h-4 text-[#0284C7] shrink-0" />
                </div>
                <p className="text-2xl font-bold text-[#0F294A] tabular-nums">{card.value}</p>
              </button>
            );
          })}
          {canViewModule(profile, 'users') && (
            <button
              type="button"
              onClick={() => onNavigate('users')}
              className="bg-sky-50/70 border border-sky-300 hover:border-[#0F294A] rounded-xl p-4 text-left transition-colors"
            >
              <div className="flex items-center justify-between gap-2 text-[#0F294A] mb-2">
                <span className="text-xs font-bold truncate">Manajemen User Full</span>
                <ShieldCheck className="w-4 h-4 text-[#0284C7] shrink-0" />
              </div>
              <p className="text-2xl font-bold text-[#0F294A] tabular-nums">{userSummary.totalAccounts}</p>
            </button>
          )}
        </div>
      )}

      {/* Panel Khusus Super Admin: MANAJEMEN USER FULL */}
      {canViewModule(profile, 'users') && (
        <div className="bg-white border-2 border-[#0284C7]/35 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#0284C7] shrink-0" />
              <h3 className="text-sm sm:text-base font-bold text-[#0F294A]">
                MANAJEMEN USER FULL (Khusus Super Admin)
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              Kelola seluruh akun pengguna 5 peran, buat undangan login Google baru, atur peran, aktivasi/nonaktifkan akses, dan audit log aktivitas per akun.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-700">
              <span>
                Akun Aktif: <strong className="text-emerald-700 tabular-nums">{userSummary.activeUsers}</strong>
              </span>
              <span>
                Menunggu Login: <strong className="text-[#0284C7] tabular-nums">{userSummary.pendingInvites}</strong>
              </span>
              <span>
                Nonaktif: <strong className="text-rose-700 tabular-nums">{userSummary.inactiveAccounts}</strong>
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('users')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#0F294A] hover:bg-[#173a68] rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
          >
            <Users className="w-4 h-4" />
            <span>Buka Manajemen User Full</span>
          </button>
        </div>
      )}

      {/* Chart + Tasks / Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-bold text-[#0F294A] mb-1">Grafik Statistik Administrasi Sekolah</h3>
          <p className="text-xs text-slate-500 mb-4">Perbandingan volume data pokok, persuratan, dan aset sekolah</p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="kategori" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Bar dataKey="jumlah" fill="#0F294A" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-[#0F294A]">Pekerjaan TU Belum Selesai</h3>
              <button type="button" onClick={() => onNavigate('tasks')} className="text-xs font-semibold text-[#0284C7] hover:underline">
                Lihat Semua
              </button>
            </div>
            {pendingTasksList.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">Semua tugas tata usaha telah selesai.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {pendingTasksList.map((t) => (
                  <div key={t.id} className="py-2.5 text-xs space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 truncate">{t.judul}</span>
                      <StatusLabel value={t.status} />
                    </div>
                    <p className="text-slate-500">
                      {t.assigneeNama} · Batas {t.tenggatWaktu}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Aktivitas Terbaru */}
      {canViewModule(profile, 'activity_logs') && (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-[#0F294A]">Aktivitas Sistem Terbaru</h3>
            <button type="button" onClick={() => onNavigate('activity_logs')} className="text-xs font-semibold text-[#0284C7] hover:underline">
              Buka Log Lengkap
            </button>
          </div>
          {recentLogs.length === 0 ? (
            <p className="text-xs text-slate-500">Belum ada catatan aktivitas.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {recentLogs.map((log) => (
                <div key={log.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <div>
                    <span className="font-semibold text-slate-900">{log.actorName}</span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span className="text-slate-700">{log.detail}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 shrink-0">{log.action}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
