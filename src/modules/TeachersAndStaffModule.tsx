import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Edit2,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { uploadDocumentFile } from '../firebase';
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
  Staff,
  Teacher,
} from '../types';
import { exportTableToExcel, exportTableToPDF } from '../utils/exportUtils';
import { sanitizeExternalUrl } from '../utils/authHelpers';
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

export const TeachersAndStaffModule: React.FC<{
  mode: 'teachers' | 'staff';
  onNavigate?: (key: ModuleKey) => void;
}> = ({ mode, onNavigate }) => {
  const { profile, schoolSetting } = useAuth();
  const { showToast } = useToast();

  const isTeacher = mode === 'teachers';
  const collectionName = isTeacher ? 'teachers' : 'staff';
  const titleLabel = isTeacher ? 'Data Guru & Tenaga Pendidik' : 'Data Pegawai & Staf Tata Usaha';

  const [items, setItems] = useState<(Teacher | Staff)[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterKepegawaian, setFilterKepegawaian] = useState('ALL');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [detailItem, setDetailItem] = useState<(Teacher | Staff) | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<(Teacher | Staff) | null>(null);

  const [form, setForm] = useState({
    nama: '',
    nip: '',
    nuptk: '',
    jenisKelamin: '' as 'L' | 'P' | '',
    tempatLahir: '',
    tanggalLahir: '',
    jabatan: isTeacher ? 'Guru Mata Pelajaran' : 'Staf Tata Usaha',
    mataPelajaran: '',
    pendidikan: 'S1',
    pangkat: '',
    golongan: '',
    statusKepegawaian: 'PNS' as 'PNS' | 'PPPK' | 'HONORER' | 'GTT' | 'PTT',
    noHp: '',
    email: '',
    alamat: '',
    dokumenUrl: '',
    dokumenNama: '',
    riwayatPekerjaan: '',
    status: 'AKTIF' as 'AKTIF' | 'CUTI' | 'PENSIUN' | 'MUTASI',
  });

  const canEdit = canCreateOrEditModule(profile, mode);
  const canDelete = canDeleteInModule(profile, mode);
  const canImportTeachers = isTeacher && canImportMasterData(profile);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listCollection<Teacher | Staff>(collectionName, [], 300);
      list.sort((a, b) => a.nama.localeCompare(b.nama));
      setItems(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [collectionName, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return items.filter((item) => {
      const matchSearch =
        !q ||
        item.nama.toLowerCase().includes(q) ||
        (item.nip || '').toLowerCase().includes(q) ||
        (item.nuptk || '').toLowerCase().includes(q) ||
        item.jabatan.toLowerCase().includes(q);
      const matchStatus =
        filterKepegawaian === 'ALL' || item.statusKepegawaian === filterKepegawaian;
      return matchSearch && matchStatus;
    });
  }, [items, searchTerm, filterKepegawaian]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openAdd = () => {
    setEditingId(null);
    setForm({
      nama: '',
      nip: '',
      nuptk: '',
      jenisKelamin: '',
      tempatLahir: '',
      tanggalLahir: '',
      jabatan: isTeacher ? 'Guru Mata Pelajaran' : 'Staf Tata Usaha',
      mataPelajaran: '',
      pendidikan: 'S1',
      pangkat: '',
      golongan: '',
      statusKepegawaian: 'PNS',
      noHp: '',
      email: '',
      alamat: '',
      dokumenUrl: '',
      dokumenNama: '',
      riwayatPekerjaan: '',
      status: 'AKTIF',
    });
    setModalOpen(true);
  };

  const openEdit = (item: Teacher | Staff) => {
    setEditingId(item.id);
    const t = item as Teacher;
    setForm({
      nama: item.nama,
      nip: item.nip || '',
      nuptk: item.nuptk || '',
      jenisKelamin: t.jenisKelamin || '',
      tempatLahir: t.tempatLahir || '',
      tanggalLahir: t.tanggalLahir || '',
      jabatan: item.jabatan,
      mataPelajaran: t.mataPelajaran || '',
      pendidikan: item.pendidikan,
      pangkat: item.pangkat || '',
      golongan: item.golongan || '',
      statusKepegawaian: item.statusKepegawaian,
      noHp: item.noHp || '',
      email: t.email || '',
      alamat: item.alamat || '',
      dokumenUrl: item.dokumenUrl || '',
      dokumenNama: item.dokumenNama || '',
      riwayatPekerjaan: item.riwayatPekerjaan || '',
      status: item.status,
    });
    setModalOpen(true);
  };

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadDocumentFile(collectionName, file);
      setForm((prev) => ({ ...prev, dokumenUrl: uploaded.url, dokumenNama: uploaded.fileName }));
      showToast('Dokumen pendukung berhasil diunggah.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunggah dokumen.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      const basePayload: Record<string, unknown> = {
        nama: cleanStr(form.nama, 120),
        nip: cleanStr(form.nip, 40),
        nuptk: cleanStr(form.nuptk, 40),
        jabatan: cleanStr(form.jabatan, 100),
        pendidikan: cleanStr(form.pendidikan, 80),
        pangkat: cleanStr(form.pangkat, 60),
        golongan: cleanStr(form.golongan, 30),
        statusKepegawaian: form.statusKepegawaian,
        noHp: cleanStr(form.noHp, 30),
        alamat: cleanStr(form.alamat, 300),
        dokumenUrl: cleanStr(form.dokumenUrl, 500),
        dokumenNama: cleanStr(form.dokumenNama, 160),
        riwayatPekerjaan: cleanStr(form.riwayatPekerjaan, 1000),
        status: form.status,
      };
      if (isTeacher) {
        basePayload.mataPelajaran = cleanStr(form.mataPelajaran, 100);
        basePayload.jenisKelamin = form.jenisKelamin;
        basePayload.tempatLahir = cleanStr(form.tempatLahir, 80);
        basePayload.tanggalLahir = cleanStr(form.tanggalLahir, 20);
        basePayload.email = cleanStr(form.email, 160);
      }

      if (editingId) {
        await updateDocument(collectionName, editingId, basePayload);
        await logActivity(profile, `UBAH_${mode.toUpperCase()}`, collectionName, `Memperbarui ${form.nama}`, editingId);
        showToast('Data berhasil diperbarui.');
      } else {
        const id = await createDocument(collectionName, basePayload);
        await logActivity(profile, `TAMBAH_${mode.toUpperCase()}`, collectionName, `Menambahkan ${form.nama}`, id);
        showToast('Data baru berhasil ditambahkan.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan data.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !profile) return;
    setSaving(true);
    try {
      await deleteDocument(collectionName, deleteTarget.id);
      await logActivity(profile, `HAPUS_${mode.toUpperCase()}`, collectionName, `Menghapus ${deleteTarget.nama}`, deleteTarget.id);
      showToast('Data berhasil dihapus.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus data.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    const rows = filtered.map((item, idx) => ({
      No: idx + 1,
      Nama: item.nama,
      NIP: item.nip || '-',
      NUPTK: item.nuptk || '-',
      ...(isTeacher
        ? {
            'Jenis Kelamin': (item as Teacher).jenisKelamin || '-',
            'Tempat Lahir': (item as Teacher).tempatLahir || '-',
            'Tanggal Lahir': (item as Teacher).tanggalLahir || '-',
          }
        : {}),
      Jabatan: item.jabatan,
      ...(isTeacher ? { 'Mata Pelajaran': (item as Teacher).mataPelajaran || '-' } : {}),
      Pendidikan: item.pendidikan,
      'Pangkat / Gol': `${item.pangkat || '-'} / ${item.golongan || '-'}`,
      'Status Kepegawaian': item.statusKepegawaian,
      'No HP': item.noHp || '-',
      ...(isTeacher ? { Email: (item as Teacher).email || '-' } : {}),
      Status: item.status,
    }));
    exportTableToExcel(rows, isTeacher ? 'Data Guru' : 'Data Pegawai', `${collectionName}_SMPN4_Lahomi`);
  };

  const handleExportPDF = () => {
    const cols = ['No', 'Nama', 'NIP', 'NUPTK', 'Jabatan', 'Pendidikan', 'Pangkat/Gol', 'Kepegawaian', 'Status'];
    const rows = filtered.map((item, idx) => [
      idx + 1,
      item.nama,
      item.nip || '-',
      item.nuptk || '-',
      item.jabatan,
      item.pendidikan,
      `${item.pangkat || '-'} ${item.golongan || ''}`,
      item.statusKepegawaian,
      item.status,
    ]);
    exportTableToPDF(
      `Laporan ${titleLabel}`,
      `Jumlah: ${filtered.length} orang`,
      cols,
      rows,
      schoolSetting,
      `Laporan_${collectionName}_SMPN4_Lahomi`
    );
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0F294A]">{titleLabel}</h2>
            <p className="text-xs text-slate-500">
              Total tercatat: <span className="font-semibold tabular-nums">{items.length}</span> orang
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canImportTeachers && onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('import_teachers')}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0F294A] bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 whitespace-nowrap min-h-[40px]"
              >
                <Upload className="w-4 h-4 text-[#0284C7]" />
                <span>Import Data Guru</span>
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
                <span>{isTeacher ? 'Tambah Guru' : 'Tambah Pegawai'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari nama, NIP, NUPTK, atau jabatan..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg min-h-[40px]"
            />
          </div>
          <select
            value={filterKepegawaian}
            onChange={(e) => setFilterKepegawaian(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[40px]"
          >
            <option value="ALL">Semua Status Kepegawaian</option>
            <option value="PNS">PNS</option>
            <option value="PPPK">PPPK</option>
            <option value="HONORER">Honorer</option>
            <option value={isTeacher ? 'GTT' : 'PTT'}>{isTeacher ? 'GTT' : 'PTT'}</option>
          </select>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        {loading ? (
          <LoadingTableSkeleton />
        ) : filtered.length === 0 ? (
          <EmptyState
            title={`Belum Ada ${isTeacher ? 'Data Guru' : 'Data Pegawai'}`}
            description="Tambahkan data kepegawaian, dokumen pendukung, dan riwayat pekerjaan."
            actionLabel={canEdit ? (isTeacher ? 'Tambah Guru' : 'Tambah Pegawai') : undefined}
            onAction={canEdit ? openAdd : undefined}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-3">Nama & NIP/NUPTK</th>
                    <th className="py-3 px-3">Jabatan</th>
                    <th className="py-3 px-3">Pangkat / Gol</th>
                    <th className="py-3 px-3">Kepegawaian</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginated.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-900">{item.nama}</div>
                        <div className="text-xs font-mono tabular-nums text-slate-500">
                          NIP: {item.nip || '-'} · NUPTK: {item.nuptk || '-'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700">
                        <div>{item.jabatan}</div>
                        {isTeacher && (item as Teacher).mataPelajaran && (
                          <div className="text-xs text-slate-500">{(item as Teacher).mataPelajaran}</div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-700">
                        {item.pangkat || '-'} {item.golongan ? `(${item.golongan})` : ''}
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-700">{item.statusKepegawaian}</td>
                      <td className="py-3 px-3">
                        <StatusLabel value={item.status} />
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailItem(item)}
                            className="p-2 text-slate-600 hover:text-[#0284C7] rounded-lg hover:bg-slate-100"
                            title="Detail"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(item)}
                              className="p-2 text-slate-600 hover:text-[#0F294A] rounded-lg hover:bg-slate-100"
                              title="Edit"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              className="p-2 text-slate-600 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                              title="Hapus"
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
            <PaginationBar page={page} totalPages={totalPages} totalItems={filtered.length} onPageChange={setPage} />
          </>
        )}
      </div>

      <Modal
        open={modalOpen}
        title={editingId ? `Ubah ${isTeacher ? 'Data Guru' : 'Data Pegawai'}` : `Tambah ${isTeacher ? 'Guru' : 'Pegawai'}`}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap & Gelar *</label>
              <input
                required
                value={form.nama}
                onChange={(e) => setForm({ ...form, nama: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">NIP</label>
              <input
                value={form.nip}
                onChange={(e) => setForm({ ...form, nip: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">NUPTK</label>
              <input
                value={form.nuptk}
                onChange={(e) => setForm({ ...form, nuptk: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jabatan *</label>
              <input
                required
                value={form.jabatan}
                onChange={(e) => setForm({ ...form, jabatan: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            {isTeacher && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mata Pelajaran</label>
                <input
                  value={form.mataPelajaran}
                  onChange={(e) => setForm({ ...form, mataPelajaran: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Pendidikan Terakhir *</label>
              <input
                required
                value={form.pendidikan}
                onChange={(e) => setForm({ ...form, pendidikan: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status Kepegawaian *</label>
              <select
                value={form.statusKepegawaian}
                onChange={(e) => setForm({ ...form, statusKepegawaian: e.target.value as typeof form.statusKepegawaian })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="PNS">PNS</option>
                <option value="PPPK">PPPK</option>
                <option value="HONORER">HONORER</option>
                <option value={isTeacher ? 'GTT' : 'PTT'}>{isTeacher ? 'GTT' : 'PTT'}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Pangkat</label>
              <input
                value={form.pangkat}
                onChange={(e) => setForm({ ...form, pangkat: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Golongan</label>
              <input
                value={form.golongan}
                onChange={(e) => setForm({ ...form, golongan: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Contoh: III/a"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor HP</label>
              <input
                value={form.noHp}
                onChange={(e) => setForm({ ...form, noHp: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            {isTeacher && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Kelamin</label>
                  <select
                    value={form.jenisKelamin}
                    onChange={(e) => setForm({ ...form, jenisKelamin: e.target.value as 'L' | 'P' | '' })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Pilih --</option>
                    <option value="L">Laki-laki</option>
                    <option value="P">Perempuan</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tempat Lahir</label>
                  <input
                    value={form.tempatLahir}
                    onChange={(e) => setForm({ ...form, tempatLahir: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Lahir</label>
                  <input
                    type="date"
                    value={form.tanggalLahir}
                    onChange={(e) => setForm({ ...form, tanggalLahir: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status *</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as typeof form.status })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="AKTIF">AKTIF</option>
                <option value="CUTI">CUTI</option>
                <option value="PENSIUN">PENSIUN</option>
                <option value="MUTASI">MUTASI</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat</label>
              <input
                value={form.alamat}
                onChange={(e) => setForm({ ...form, alamat: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Riwayat Pekerjaan</label>
              <textarea
                rows={2}
                value={form.riwayatPekerjaan}
                onChange={(e) => setForm({ ...form, riwayatPekerjaan: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Contoh: 2018-2022 Guru Honorer; 2023-sekarang PPPK SMPN 4 Lahomi"
              />
            </div>
            <div className="sm:col-span-2 space-y-2">
              <label className="block text-xs font-semibold text-slate-700">Dokumen Pendukung (SK/Ijazah - PDF/JPG/PNG)</label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                  <Upload className="w-4 h-4 text-[#0284C7]" />
                  <span>{uploading ? 'Mengunggah...' : 'Unggah Berkas'}</span>
                  <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={handleUploadDoc} className="hidden" disabled={uploading} />
                </label>
                {form.dokumenNama && <span className="text-xs text-emerald-700 font-medium">{form.dokumenNama}</span>}
              </div>
              <input
                value={form.dokumenUrl}
                onChange={(e) => setForm({ ...form, dokumenUrl: e.target.value })}
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-600"
                placeholder="Atau tempel URL dokumen (jika ada)"
              />
            </div>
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
              disabled={saving || uploading}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Simpan Data'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(detailItem)} title={`Detail ${isTeacher ? 'Guru' : 'Pegawai'}`} onClose={() => setDetailItem(null)}>
        {detailItem && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div><p className="text-xs text-slate-500">Nama</p><p className="font-semibold">{detailItem.nama}</p></div>
            <div><p className="text-xs text-slate-500">Status</p><StatusLabel value={detailItem.status} /></div>
            <div><p className="text-xs text-slate-500">NIP / NUPTK</p><p className="font-mono tabular-nums">{detailItem.nip || '-'} / {detailItem.nuptk || '-'}</p></div>
            <div><p className="text-xs text-slate-500">Jabatan</p><p>{detailItem.jabatan}</p></div>
            <div><p className="text-xs text-slate-500">Pendidikan</p><p>{detailItem.pendidikan}</p></div>
            <div><p className="text-xs text-slate-500">Pangkat / Golongan</p><p>{detailItem.pangkat || '-'} / {detailItem.golongan || '-'}</p></div>
            <div><p className="text-xs text-slate-500">Status Kepegawaian</p><p>{detailItem.statusKepegawaian}</p></div>
            <div><p className="text-xs text-slate-500">Nomor HP</p><p className="tabular-nums">{detailItem.noHp || '-'}</p></div>
            {isTeacher && (
              <>
                <div><p className="text-xs text-slate-500">Jenis Kelamin</p><p>{(detailItem as Teacher).jenisKelamin === 'L' ? 'Laki-laki' : (detailItem as Teacher).jenisKelamin === 'P' ? 'Perempuan' : '-'}</p></div>
                <div><p className="text-xs text-slate-500">Tempat, Tanggal Lahir</p><p>{(detailItem as Teacher).tempatLahir || '-'}, {(detailItem as Teacher).tanggalLahir || '-'}</p></div>
                <div><p className="text-xs text-slate-500">Email</p><p>{(detailItem as Teacher).email || '-'}</p></div>
              </>
            )}
            <div className="sm:col-span-2"><p className="text-xs text-slate-500">Alamat</p><p>{detailItem.alamat || '-'}</p></div>
            <div className="sm:col-span-2"><p className="text-xs text-slate-500">Riwayat Pekerjaan</p><p className="whitespace-pre-line">{detailItem.riwayatPekerjaan || '-'}</p></div>
            {(() => {
              const safeDocUrl = sanitizeExternalUrl(detailItem.dokumenUrl);
              return safeDocUrl ? (
                <div className="sm:col-span-2">
                  <a
                    href={safeDocUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284C7] hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Buka Dokumen Pendukung ({detailItem.dokumenNama || 'Berkas'})
                  </a>
                </div>
              ) : null;
            })()}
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
