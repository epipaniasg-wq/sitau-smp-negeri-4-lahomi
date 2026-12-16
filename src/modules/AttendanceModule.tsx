import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Plus, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  cleanStr,
  createDocument,
  deleteDocument,
  listCollection,
  logActivity,
} from '../services/firestoreService';
import { AttendanceRecord, canCreateOrEditModule, canDeleteInModule, Staff, Teacher } from '../types';
import { exportTableToExcel, exportTableToPDF } from '../utils/exportUtils';
import {
  ConfirmDeleteModal,
  EmptyState,
  LoadingTableSkeleton,
  Modal,
  PaginationBar,
  StatusLabel,
  useToast,
} from '../components/ui/SharedUI';

const PAGE_SIZE = 12;

export const AttendanceModule: React.FC = () => {
  const { profile, schoolSetting } = useAuth();
  const { showToast } = useToast();

  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const today = new Date().toISOString().slice(0, 10);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMonth, setFilterMonth] = useState(today.slice(0, 7));
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AttendanceRecord | null>(null);

  const [form, setForm] = useState({
    tanggal: today,
    personType: 'GURU' as 'GURU' | 'PEGAWAI',
    personId: '',
    jamMasuk: '07:15',
    jamPulang: '14:00',
    status: 'HADIR' as AttendanceRecord['status'],
    keterangan: '',
  });

  const canEdit = canCreateOrEditModule(profile, 'attendance');
  const canDelete = canDeleteInModule(profile, 'attendance');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [attList, tchList, stfList] = await Promise.all([
        listCollection<AttendanceRecord>('attendance', [], 500),
        listCollection<Teacher>('teachers', [], 200),
        listCollection<Staff>('staff', [], 200),
      ]);
      attList.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
      setRecords(attList);
      setTeachers(tchList);
      setStaffList(stfList);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat absensi.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const personOptions = useMemo(() => {
    return form.personType === 'GURU' ? teachers : staffList;
  }, [form.personType, teachers, staffList]);

  const filtered = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return records.filter((r) => {
      const matchSearch = !q || r.personNama.toLowerCase().includes(q);
      const matchMonth = !filterMonth || r.tanggal.startsWith(filterMonth);
      const matchStatus = filterStatus === 'ALL' || r.status === filterStatus;
      return matchSearch && matchMonth && matchStatus;
    });
  }, [records, searchTerm, filterMonth, filterStatus]);

  const rekapBulanan = useMemo(() => {
    return {
      hadir: filtered.filter((r) => r.status === 'HADIR').length,
      izinSakitCuti: filtered.filter((r) => ['IZIN', 'SAKIT', 'CUTI', 'DINAS_LUAR'].includes(r.status)).length,
      tidakHadir: filtered.filter((r) => r.status === 'TIDAK_HADIR').length,
    };
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const person = personOptions.find((p) => p.id === form.personId);
    if (!person) {
      showToast('Pilih guru atau pegawai terlebih dahulu.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        tanggal: cleanStr(form.tanggal, 20),
        personId: person.id,
        personNama: cleanStr(person.nama, 120),
        personType: form.personType,
        jamMasuk: form.status === 'HADIR' ? cleanStr(form.jamMasuk, 10) : '',
        jamPulang: form.status === 'HADIR' ? cleanStr(form.jamPulang, 10) : '',
        status: form.status,
        keterangan: cleanStr(form.keterangan, 250),
      };
      const id = await createDocument('attendance', payload);
      await logActivity(profile, 'CATAT_ABSENSI', 'attendance', `Mencatat absensi ${payload.personNama} (${payload.status}) pada ${payload.tanggal}`, id);
      showToast('Absensi berhasil dicatat.');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan absensi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !profile) return;
    setSaving(true);
    try {
      await deleteDocument('attendance', deleteTarget.id);
      await logActivity(profile, 'HAPUS_ABSENSI', 'attendance', `Menghapus absensi ${deleteTarget.personNama} (${deleteTarget.tanggal})`, deleteTarget.id);
      showToast('Catatan absensi dihapus.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus absensi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    const rows = filtered.map((r, idx) => ({
      No: idx + 1,
      Tanggal: r.tanggal,
      Nama: r.personNama,
      Kategori: r.personType,
      'Jam Masuk': r.jamMasuk || '-',
      'Jam Pulang': r.jamPulang || '-',
      Status: r.status,
      Keterangan: r.keterangan || '-',
    }));
    exportTableToExcel(rows, 'Absensi', `Rekap_Absensi_${filterMonth || 'Semua'}`);
  };

  const handleExportPDF = () => {
    const cols = ['No', 'Tanggal', 'Nama', 'Kategori', 'Masuk', 'Pulang', 'Status', 'Ket.'];
    const rows = filtered.map((r, idx) => [
      idx + 1,
      r.tanggal,
      r.personNama,
      r.personType,
      r.jamMasuk || '-',
      r.jamPulang || '-',
      r.status.replace(/_/g, ' '),
      r.keterangan || '-',
    ]);
    exportTableToPDF(
      'Laporan Rekapitulasi Absensi Guru & Pegawai',
      `Periode: ${filterMonth || 'Semua'} | Hadir: ${rekapBulanan.hadir} | Izin/Sakit/DL/Cuti: ${rekapBulanan.izinSakitCuti} | Tidak Hadir: ${rekapBulanan.tidakHadir}`,
      cols,
      rows,
      schoolSetting,
      `Laporan_Absensi_${filterMonth || 'Semua'}`
    );
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Hadir (Periode Filter)</p>
          <p className="text-2xl font-bold text-emerald-700 tabular-nums mt-1">{rekapBulanan.hadir}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Izin / Sakit / Cuti / Dinas Luar</p>
          <p className="text-2xl font-bold text-amber-700 tabular-nums mt-1">{rekapBulanan.izinSakitCuti}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Tidak Hadir</p>
          <p className="text-2xl font-bold text-rose-700 tabular-nums mt-1">{rekapBulanan.tidakHadir}</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0F294A]">Absensi Guru dan Pegawai</h2>
            <p className="text-xs text-slate-500">Pencatatan kehadiran harian, dinas luar, cuti, serta rekap bulanan.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleExportExcel} className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 min-h-[40px]">
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>Ekspor Excel</span>
            </button>
            <button type="button" onClick={handleExportPDF} className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 min-h-[40px]">
              <FileText className="w-4 h-4 text-rose-700" />
              <span>Cetak Rekap PDF</span>
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setForm({
                    tanggal: today,
                    personType: 'GURU',
                    personId: teachers[0]?.id || '',
                    jamMasuk: '07:15',
                    jamPulang: '14:00',
                    status: 'HADIR',
                    keterangan: '',
                  });
                  setModalOpen(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] min-h-[40px]"
              >
                <Plus className="w-4 h-4" />
                <span>Catat Absensi</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input type="text" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Cari nama guru atau pegawai..." className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg min-h-[40px]" />
          </div>
          <input type="month" value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[40px]" />
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[40px]">
            <option value="ALL">Semua Status Kehadiran</option>
            <option value="HADIR">HADIR</option>
            <option value="IZIN">IZIN</option>
            <option value="SAKIT">SAKIT</option>
            <option value="DINAS_LUAR">DINAS LUAR</option>
            <option value="CUTI">CUTI</option>
            <option value="TIDAK_HADIR">TIDAK HADIR</option>
          </select>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        {loading ? (
          <LoadingTableSkeleton />
        ) : filtered.length === 0 ? (
          <EmptyState title="Belum Ada Catatan Absensi" description="Catat absensi harian guru dan pegawai untuk melihat rekap bulanan." actionLabel={canEdit ? 'Catat Absensi' : undefined} onAction={canEdit ? () => setModalOpen(true) : undefined} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-3">Tanggal</th>
                    <th className="py-3 px-3">Nama & Kategori</th>
                    <th className="py-3 px-3">Jam Masuk / Pulang</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Keterangan</th>
                    <th className="py-3 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginated.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-3 font-mono text-xs tabular-nums">{r.tanggal}</td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-900">{r.personNama}</div>
                        <div className="text-xs text-slate-500">{r.personType}</div>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-700">
                        {r.jamMasuk || '-'} s.d. {r.jamPulang || '-'}
                      </td>
                      <td className="py-3 px-3"><StatusLabel value={r.status} /></td>
                      <td className="py-3 px-3 text-slate-600">{r.keterangan || '-'}</td>
                      <td className="py-3 px-3 text-right">
                        {canDelete && (
                          <button type="button" onClick={() => setDeleteTarget(r)} className="p-2 text-slate-600 hover:text-rose-600 rounded-lg hover:bg-rose-50">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar page={page} totalPages={totalPages} totalItems={filtered.length} onPageChange={setPage} />
          </>
        )}
      </div>

      <Modal open={modalOpen} title="Catat Absensi Harian" onClose={() => setModalOpen(false)} maxWidth="max-w-lg">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal *</label>
              <input type="date" required value={form.tanggal} onChange={(e) => setForm({ ...form, tanggal: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori *</label>
              <select
                value={form.personType}
                onChange={(e) => setForm({ ...form, personType: e.target.value as 'GURU' | 'PEGAWAI', personId: '' })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="GURU">Guru</option>
                <option value="PEGAWAI">Pegawai / Staf TU</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Pilih Nama *</label>
              <select required value={form.personId} onChange={(e) => setForm({ ...form, personId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="">-- Pilih {form.personType === 'GURU' ? 'Guru' : 'Pegawai'} --</option>
                {personOptions.map((p) => (
                  <option key={p.id} value={p.id}>{p.nama}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status Kehadiran *</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as AttendanceRecord['status'] })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="HADIR">HADIR</option>
                <option value="IZIN">IZIN</option>
                <option value="SAKIT">SAKIT</option>
                <option value="DINAS_LUAR">DINAS LUAR</option>
                <option value="CUTI">CUTI</option>
                <option value="TIDAK_HADIR">TIDAK HADIR</option>
              </select>
            </div>
            {form.status === 'HADIR' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Jam Masuk</label>
                  <input type="time" value={form.jamMasuk} onChange={(e) => setForm({ ...form, jamMasuk: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Jam Pulang</label>
                  <input type="time" value={form.jamPulang} onChange={(e) => setForm({ ...form, jamPulang: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
                </div>
              </>
            )}
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Keterangan</label>
              <input value={form.keterangan} onChange={(e) => setForm({ ...form, keterangan: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" placeholder="Nomor surat tugas atau keterangan izin..." />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">Batal</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg">{saving ? 'Menyimpan...' : 'Simpan Absensi'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDeleteModal open={Boolean(deleteTarget)} itemName={deleteTarget?.personNama || ''} loading={saving} onCancel={() => setDeleteTarget(null)} onConfirm={handleDelete} />
    </div>
  );
};
