import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  Edit2,
  Eye,
  FileSpreadsheet,
  FileText,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  cleanStr,
  createDocument,
  deleteDocument,
  listCollection,
  logActivity,
  updateDocument,
} from '../services/firestoreService';
import {
  canCreateOrEditModule,
  canDeleteInModule,
  canImportMasterData,
  ModuleKey,
  SchoolClass,
  Student,
} from '../types';
import {
  exportTableToExcel,
  exportTableToPDF,
} from '../utils/exportUtils';
import {
  ConfirmDeleteModal,
  EmptyState,
  LoadingTableSkeleton,
  Modal,
  PaginationBar,
  StatusLabel,
  useToast,
} from '../components/ui/SharedUI';

const PAGE_SIZE = 10;

const emptyForm = {
  nis: '',
  nisn: '',
  nama: '',
  tempatLahir: '',
  tanggalLahir: '',
  jenisKelamin: 'L' as 'L' | 'P',
  alamat: '',
  namaAyah: '',
  namaIbu: '',
  noHpOrtu: '',
  tahunMasuk: String(new Date().getFullYear()),
  classId: '',
  className: '',
  status: 'AKTIF' as Student['status'],
  catatanMutasi: '',
};

export const StudentsModule: React.FC<{ onNavigate?: (key: ModuleKey) => void }> = ({ onNavigate }) => {
  const { profile, schoolSetting } = useAuth();
  const { showToast } = useToast();

  const [students, setStudents] = useState<Student[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterClass, setFilterClass] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [detailStudent, setDetailStudent] = useState<Student | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);

  const canEdit = canCreateOrEditModule(profile, 'students');
  const canDelete = canDeleteInModule(profile, 'students');
  const canImport = canImportMasterData(profile);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [stuList, clsList] = await Promise.all([
        listCollection<Student>('students', [], 500),
        listCollection<SchoolClass>('classes', [], 100),
      ]);
      stuList.sort((a, b) => a.nama.localeCompare(b.nama));
      clsList.sort((a, b) => a.namaKelas.localeCompare(b.namaKelas));
      setStudents(stuList);
      setClasses(clsList);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat data siswa.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return students.filter((s) => {
      const matchSearch =
        !q ||
        s.nama.toLowerCase().includes(q) ||
        s.nis.toLowerCase().includes(q) ||
        s.nisn.toLowerCase().includes(q);
      const matchClass = filterClass === 'ALL' || s.classId === filterClass || s.className === filterClass;
      const matchStatus = filterStatus === 'ALL' || s.status === filterStatus;
      return matchSearch && matchClass && matchStatus;
    });
  }, [students, searchTerm, filterClass, filterStatus]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, filterClass, filterStatus]);

  const openAdd = () => {
    setEditingId(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (s: Student) => {
    setEditingId(s.id);
    setForm({
      nis: s.nis,
      nisn: s.nisn,
      nama: s.nama,
      tempatLahir: s.tempatLahir,
      tanggalLahir: s.tanggalLahir,
      jenisKelamin: s.jenisKelamin,
      alamat: s.alamat,
      namaAyah: s.namaAyah || '',
      namaIbu: s.namaIbu || '',
      noHpOrtu: s.noHpOrtu || '',
      tahunMasuk: s.tahunMasuk,
      classId: s.classId || '',
      className: s.className || '',
      status: s.status,
      catatanMutasi: s.catatanMutasi || '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      const selectedClass = classes.find((c) => c.id === form.classId);
      const payload = {
        nis: cleanStr(form.nis, 30),
        nisn: cleanStr(form.nisn, 30),
        nama: cleanStr(form.nama, 120),
        tempatLahir: cleanStr(form.tempatLahir, 80),
        tanggalLahir: cleanStr(form.tanggalLahir, 20),
        jenisKelamin: form.jenisKelamin,
        alamat: cleanStr(form.alamat, 300),
        namaAyah: cleanStr(form.namaAyah, 120),
        namaIbu: cleanStr(form.namaIbu, 120),
        noHpOrtu: cleanStr(form.noHpOrtu, 30),
        tahunMasuk: cleanStr(form.tahunMasuk, 10),
        classId: cleanStr(form.classId, 128),
        className: cleanStr(selectedClass?.namaKelas || form.className, 40),
        status: form.status,
        catatanMutasi: cleanStr(form.catatanMutasi, 300),
      };

      if (editingId) {
        await updateDocument('students', editingId, payload);
        await logActivity(profile, 'UBAH_SISWA', 'students', `Memperbarui data siswa ${payload.nama} (${payload.nisn})`, editingId);
        showToast('Data siswa berhasil diperbarui.');
      } else {
        const newId = await createDocument('students', payload);
        await logActivity(profile, 'TAMBAH_SISWA', 'students', `Menambahkan siswa baru ${payload.nama} (${payload.nisn})`, newId);
        showToast('Siswa baru berhasil ditambahkan.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan data siswa.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !profile) return;
    setSaving(true);
    try {
      await deleteDocument('students', deleteTarget.id);
      await logActivity(profile, 'HAPUS_SISWA', 'students', `Menghapus data siswa ${deleteTarget.nama}`, deleteTarget.id);
      showToast('Data siswa berhasil dihapus.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus data siswa.', 'error');
    } finally {
      setSaving(false);
    }
  };


  const handleExportExcel = () => {
    const rows = filtered.map((s, idx) => ({
      No: idx + 1,
      NIS: s.nis,
      NISN: s.nisn,
      Nama: s.nama,
      'Jenis Kelamin': s.jenisKelamin,
      'Tempat Lahir': s.tempatLahir,
      'Tanggal Lahir': s.tanggalLahir,
      Kelas: s.className || '-',
      'Tahun Masuk': s.tahunMasuk,
      'Nama Ayah': s.namaAyah || '-',
      'Nama Ibu': s.namaIbu || '-',
      'No HP Ortu': s.noHpOrtu || '-',
      Alamat: s.alamat,
      Status: s.status,
    }));
    exportTableToExcel(rows, 'Data Siswa', 'Data_Siswa_SMPN4_Lahomi');
    showToast('File Excel data siswa berhasil diunduh.');
  };

  const handleExportPDF = () => {
    const cols = ['No', 'NIS', 'NISN', 'Nama Lengkap', 'L/P', 'Kelas', 'TTL', 'Tahun Masuk', 'Status'];
    const rows = filtered.map((s, idx) => [
      idx + 1,
      s.nis,
      s.nisn,
      s.nama,
      s.jenisKelamin,
      s.className || '-',
      `${s.tempatLahir}, ${s.tanggalLahir}`,
      s.tahunMasuk,
      s.status,
    ]);
    exportTableToPDF(
      'Laporan Data Peserta Didik',
      `Total ${filtered.length} siswa · Filter Status: ${filterStatus}`,
      cols,
      rows,
      schoolSetting,
      'Laporan_Siswa_SMPN4_Lahomi'
    );
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0F294A]">Buku Induk Peserta Didik</h2>
            <p className="text-xs text-slate-500">
              Total terdaftar: <span className="font-semibold tabular-nums">{students.length}</span> siswa · Aktif:{' '}
              <span className="font-semibold tabular-nums">{students.filter((s) => s.status === 'AKTIF').length}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canImport && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('import_students')}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0F294A] bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 whitespace-nowrap min-h-[40px]"
              >
                <Upload className="w-4 h-4 text-[#0284C7]" />
                <span>Import Data Siswa</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap min-h-[40px]"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>Ekspor Excel</span>
            </button>
            <button
              type="button"
              onClick={handleExportPDF}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap min-h-[40px]"
            >
              <FileText className="w-4 h-4 text-rose-700" />
              <span>Cetak PDF</span>
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] whitespace-nowrap min-h-[40px]"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Siswa</span>
              </button>
            )}
          </div>
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari nama, NIS, atau NISN..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0284C7] min-h-[40px]"
            />
          </div>
          <select
            value={filterClass}
            onChange={(e) => setFilterClass(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0284C7] min-h-[40px]"
          >
            <option value="ALL">Semua Kelas</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.namaKelas} ({c.tingkat})
              </option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0284C7] min-h-[40px]"
          >
            <option value="ALL">Semua Status Siswa</option>
            <option value="AKTIF">Aktif</option>
            <option value="MUTASI">Mutasi</option>
            <option value="LULUS">Lulus</option>
            <option value="NONAKTIF">Nonaktif</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        {loading ? (
          <LoadingTableSkeleton />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="Belum Ada Data Siswa"
            description="Tambahkan data peserta didik satu per satu atau impor massal menggunakan file Excel (.xlsx)."
            actionLabel={canEdit ? 'Tambah Siswa Pertama' : undefined}
            onAction={canEdit ? openAdd : undefined}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-3">NIS / NISN</th>
                    <th className="py-3 px-3">Nama Lengkap</th>
                    <th className="py-3 px-3">L/P</th>
                    <th className="py-3 px-3">Kelas</th>
                    <th className="py-3 px-3">Tahun Masuk</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginated.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                        <div>{s.nis}</div>
                        <div className="text-slate-400">{s.nisn}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-900">{s.nama}</div>
                        <div className="text-xs text-slate-500">
                          {s.tempatLahir}, {s.tanggalLahir}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700">{s.jenisKelamin}</td>
                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap">{s.className || 'Belum diatur'}</td>
                      <td className="py-3 px-3 tabular-nums text-slate-700">{s.tahunMasuk}</td>
                      <td className="py-3 px-3">
                        <StatusLabel value={s.status} />
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailStudent(s)}
                            className="p-2 text-slate-600 hover:text-[#0284C7] rounded-lg hover:bg-slate-100"
                            title="Detail Siswa"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(s)}
                              className="p-2 text-slate-600 hover:text-[#0F294A] rounded-lg hover:bg-slate-100"
                              title="Edit Siswa"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(s)}
                              className="p-2 text-slate-600 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                              title="Hapus Siswa"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={page}
              totalPages={totalPages}
              totalItems={filtered.length}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      {/* Add/Edit Modal */}
      <Modal
        open={modalOpen}
        title={editingId ? 'Ubah Data Siswa' : 'Tambah Siswa Baru'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">NIS *</label>
              <input
                required
                value={form.nis}
                onChange={(e) => setForm({ ...form, nis: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Nomor Induk Siswa"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">NISN *</label>
              <input
                required
                value={form.nisn}
                onChange={(e) => setForm({ ...form, nisn: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="10 digit NISN"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap *</label>
              <input
                required
                value={form.nama}
                onChange={(e) => setForm({ ...form, nama: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tempat Lahir *</label>
              <input
                required
                value={form.tempatLahir}
                onChange={(e) => setForm({ ...form, tempatLahir: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Lahir *</label>
              <input
                type="date"
                required
                value={form.tanggalLahir}
                onChange={(e) => setForm({ ...form, tanggalLahir: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Kelamin *</label>
              <select
                value={form.jenisKelamin}
                onChange={(e) => setForm({ ...form, jenisKelamin: e.target.value as 'L' | 'P' })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas / Rombel</label>
              <select
                value={form.classId}
                onChange={(e) => setForm({ ...form, classId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Pilih Kelas --</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.namaKelas} ({c.tingkat})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Masuk *</label>
              <input
                required
                value={form.tahunMasuk}
                onChange={(e) => setForm({ ...form, tahunMasuk: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status Siswa *</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as Student['status'] })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="AKTIF">AKTIF</option>
                <option value="MUTASI">MUTASI</option>
                <option value="LULUS">LULUS</option>
                <option value="NONAKTIF">NONAKTIF</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Ayah</label>
              <input
                value={form.namaAyah}
                onChange={(e) => setForm({ ...form, namaAyah: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Ibu</label>
              <input
                value={form.namaIbu}
                onChange={(e) => setForm({ ...form, namaIbu: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">No. HP Orang Tua / Wali</label>
              <input
                value={form.noHpOrtu}
                onChange={(e) => setForm({ ...form, noHpOrtu: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat Lengkap *</label>
              <textarea
                required
                rows={2}
                value={form.alamat}
                onChange={(e) => setForm({ ...form, alamat: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            {form.status !== 'AKTIF' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Catatan Mutasi / Kelulusan</label>
                <input
                  value={form.catatanMutasi}
                  onChange={(e) => setForm({ ...form, catatanMutasi: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  placeholder="Tujuan sekolah pindah atau tahun kelulusan"
                />
              </div>
            )}
          </div>
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Simpan Data Siswa'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Detail Modal */}
      <Modal
        open={Boolean(detailStudent)}
        title="Detail Data Peserta Didik"
        onClose={() => setDetailStudent(null)}
      >
        {detailStudent && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div><p className="text-xs text-slate-500">Nama Lengkap</p><p className="font-semibold text-slate-900">{detailStudent.nama}</p></div>
            <div><p className="text-xs text-slate-500">Status</p><StatusLabel value={detailStudent.status} /></div>
            <div><p className="text-xs text-slate-500">NIS / NISN</p><p className="font-mono tabular-nums">{detailStudent.nis} / {detailStudent.nisn}</p></div>
            <div><p className="text-xs text-slate-500">Kelas</p><p>{detailStudent.className || '-'}</p></div>
            <div><p className="text-xs text-slate-500">Tempat, Tanggal Lahir</p><p>{detailStudent.tempatLahir}, {detailStudent.tanggalLahir}</p></div>
            <div><p className="text-xs text-slate-500">Jenis Kelamin</p><p>{detailStudent.jenisKelamin === 'L' ? 'Laki-laki' : 'Perempuan'}</p></div>
            <div><p className="text-xs text-slate-500">Tahun Masuk / Pelajaran</p><p className="tabular-nums">{detailStudent.tahunPelajaran || detailStudent.tahunMasuk}</p></div>
            <div><p className="text-xs text-slate-500">Nama Ayah / Ibu</p><p>{detailStudent.namaAyah || '-'} / {detailStudent.namaIbu || '-'}</p></div>
            <div><p className="text-xs text-slate-500">No. HP Orang Tua</p><p className="tabular-nums">{detailStudent.noHpOrtu || '-'}</p></div>
            <div className="sm:col-span-2"><p className="text-xs text-slate-500">Alamat</p><p>{detailStudent.alamat}</p></div>
            {detailStudent.catatanMutasi && (
              <div className="sm:col-span-2"><p className="text-xs text-slate-500">Catatan Mutasi/Lulus</p><p>{detailStudent.catatanMutasi}</p></div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        itemName={deleteTarget?.nama || ''}
        loading={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
};
