import React, { useCallback, useEffect, useState } from 'react';
import { Download, Plus, ShieldCheck, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { uploadDocumentFile } from '../firebase';
import {
  cleanStr,
  createDocument,
  createFullJsonBackup,
  fetchAllActivityLogs,
  listCollection,
  logActivity,
  parseBackupJson,
  ParsedBackupPayload,
  restoreFullJsonBackup,
  updateDocument,
} from '../services/firestoreService';
import {
  ActivityLog,
  BackupSnapshot,
  ROLE_LABELS,
  SchoolSetting,
  SchoolYear,
} from '../types';
import {
  EmptyState,
  LoadingTableSkeleton,
  Modal,
  StatusLabel,
  useToast,
} from '../components/ui/SharedUI';

/* 1. MANAJEMEN USER FULL (SUPER ADMIN) */
export { UsersManagementView } from './UserManagementFull';

/* 2. PENGATURAN SEKOLAH, TAHUN PELAJARAN & BACKUP */
export const SchoolSettingsView: React.FC = () => {
  const { profile, schoolSetting, refreshSchoolSetting } = useAuth();
  const { showToast } = useToast();

  const [form, setForm] = useState({
    namaSekolah: schoolSetting?.namaSekolah || 'SMP NEGERI 4 LAHOMI',
    npsn: schoolSetting?.npsn || '',
    alamat: schoolSetting?.alamat || '',
    desa: schoolSetting?.desa || '',
    kecamatan: schoolSetting?.kecamatan || 'Lahomi',
    kabupaten: schoolSetting?.kabupaten || 'Nias Barat',
    provinsi: schoolSetting?.provinsi || 'Sumatera Utara',
    email: schoolSetting?.email || '',
    telepon: schoolSetting?.telepon || '',
    kepalaSekolah: schoolSetting?.kepalaSekolah || '',
    nipKepalaSekolah: schoolSetting?.nipKepalaSekolah || '',
    tahunPelajaranAktif: schoolSetting?.tahunPelajaranAktif || '2026/2027 - Ganjil',
    logoUrl: schoolSetting?.logoUrl || '/src/assets/images/logo_smpn4_lahomi_1796611003985.jpg',
    kopInstansiAtas: schoolSetting?.kopInstansiAtas || 'PEMERINTAH KABUPATEN NIAS BARAT',
    kopDinas: schoolSetting?.kopDinas || 'DINAS PENDIDIKAN',
    formatNomorSurat: schoolSetting?.formatNomorSurat || '{KODE}/{NO}/{SATKER}/{BULAN_ROMAWI}/{TAHUN}',
    kodeSatker: schoolSetting?.kodeSatker || 'SMPN4-LHM',
  });

  const [schoolYears, setSchoolYears] = useState<SchoolYear[]>([]);
  const [backups, setBackups] = useState<BackupSnapshot[]>([]);
  const [yearModal, setYearModal] = useState(false);
  const [yearForm, setYearForm] = useState({ nama: '2026/2027', semester: 'GANJIL' as 'GANJIL' | 'GENAP', isActive: true });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [restorePreview, setRestorePreview] = useState<ParsedBackupPayload | null>(null);
  const [restoring, setRestoring] = useState(false);

  const loadExtras = useCallback(async () => {
    try {
      const yrList = await listCollection<SchoolYear>('school_years', [], 30);
      setSchoolYears(yrList);
      if (profile && ['SUPER_ADMIN', 'KEPALA_TU'].includes(profile.role)) {
        const bkList = await listCollection<BackupSnapshot>('backups', [], 20);
        setBackups(bkList);
      }
    } catch {
      // ignore
    }
  }, [profile]);

  useEffect(() => {
    loadExtras();
  }, [loadExtras]);

  useEffect(() => {
    if (!schoolSetting) return;
    setForm({
      namaSekolah: schoolSetting.namaSekolah || 'SMP NEGERI 4 LAHOMI',
      npsn: schoolSetting.npsn || '',
      alamat: schoolSetting.alamat || '',
      desa: schoolSetting.desa || '',
      kecamatan: schoolSetting.kecamatan || 'Lahomi',
      kabupaten: schoolSetting.kabupaten || 'Nias Barat',
      provinsi: schoolSetting.provinsi || 'Sumatera Utara',
      email: schoolSetting.email || '',
      telepon: schoolSetting.telepon || '',
      kepalaSekolah: schoolSetting.kepalaSekolah || '',
      nipKepalaSekolah: schoolSetting.nipKepalaSekolah || '',
      tahunPelajaranAktif: schoolSetting.tahunPelajaranAktif || '2026/2027 - Ganjil',
      logoUrl: schoolSetting.logoUrl || '/src/assets/images/logo_smpn4_lahomi_1796611003985.jpg',
      kopInstansiAtas: schoolSetting.kopInstansiAtas || 'PEMERINTAH KABUPATEN NIAS BARAT',
      kopDinas: schoolSetting.kopDinas || 'DINAS PENDIDIKAN',
      formatNomorSurat: schoolSetting.formatNomorSurat || '{KODE}/{NO}/{SATKER}/{BULAN_ROMAWI}/{TAHUN}',
      kodeSatker: schoolSetting.kodeSatker || 'SMPN4-LHM',
    });
  }, [schoolSetting]);

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadDocumentFile('school_logo', file);
      setForm((prev) => ({ ...prev, logoUrl: res.url }));
      showToast('Logo sekolah berhasil diunggah.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunggah logo.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      const payload = {
        namaSekolah: cleanStr(form.namaSekolah, 150),
        npsn: cleanStr(form.npsn, 30),
        alamat: cleanStr(form.alamat, 250),
        desa: cleanStr(form.desa, 80),
        kecamatan: cleanStr(form.kecamatan, 80),
        kabupaten: cleanStr(form.kabupaten, 80),
        provinsi: cleanStr(form.provinsi, 80),
        email: cleanStr(form.email, 120),
        telepon: cleanStr(form.telepon, 40),
        kepalaSekolah: cleanStr(form.kepalaSekolah, 120),
        nipKepalaSekolah: cleanStr(form.nipKepalaSekolah, 40),
        tahunPelajaranAktif: cleanStr(form.tahunPelajaranAktif, 40),
        logoUrl: cleanStr(form.logoUrl, 500),
        kopInstansiAtas: cleanStr(form.kopInstansiAtas, 180),
        kopDinas: cleanStr(form.kopDinas, 180),
        formatNomorSurat: cleanStr(form.formatNomorSurat, 120),
        kodeSatker: cleanStr(form.kodeSatker, 40),
        status: 'AKTIF' as const,
      };
      if (schoolSetting) {
        await updateDocument('school_settings', 'default', payload);
      } else {
        await createDocument('school_settings', payload, 'default');
      }
      await refreshSchoolSetting();
      await logActivity(profile, 'UBAH_PENGATURAN_SEKOLAH', 'school_settings', 'Memperbarui identitas sekolah dan format kop surat');
      showToast('Pengaturan identitas sekolah berhasil disimpan.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddYear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      await createDocument('school_years', {
        nama: cleanStr(yearForm.nama, 40),
        semester: yearForm.semester,
        isActive: yearForm.isActive,
        status: yearForm.isActive ? 'AKTIF' : 'RENCANA',
      });
      if (yearForm.isActive) {
        setForm((prev) => ({ ...prev, tahunPelajaranAktif: `${yearForm.nama} - ${yearForm.semester}` }));
      }
      await logActivity(profile, 'TAMBAH_TAHUN_PELAJARAN', 'school_years', `Menambahkan tahun pelajaran ${yearForm.nama} ${yearForm.semester}`);
      showToast('Tahun pelajaran berhasil ditambahkan.');
      setYearModal(false);
      await loadExtras();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menambah tahun pelajaran.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadBackup = async () => {
    if (!profile) return;
    setSaving(true);
    try {
      const { jsonString, totalDocs } = await createFullJsonBackup(profile);
      const blob = new Blob([jsonString], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Backup_SITAU_SMPN4_Lahomi_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      await logActivity(profile, 'BACKUP_DATA', 'backups', `Mengunduh backup penuh (${totalDocs} dokumen)`);
      showToast(`Backup JSON berhasil diunduh (${totalDocs} dokumen).`);
      await loadExtras();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat backup.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('Ukuran file backup maksimal 10 MB.', 'error');
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseBackupJson(text);
      setRestorePreview(parsed);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membaca file backup JSON.', 'error');
    }
  };

  const handleConfirmRestore = async () => {
    if (!profile || !restorePreview || restoring) return;
    setRestoring(true);
    try {
      const result = await restoreFullJsonBackup(profile, restorePreview);
      await logActivity(
        profile,
        'RESTORE_DATA',
        'backups',
        `Memulihkan cadangan JSON (${result.restored} berhasil, ${result.failed} gagal)`
      );
      showToast(`Pemulihan selesai: ${result.restored} dokumen dipulihkan${result.failed > 0 ? `, ${result.failed} dilewati` : ''}.`);
      setRestorePreview(null);
      await refreshSchoolSetting();
      await loadExtras();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memulihkan cadangan data.', 'error');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-base font-bold text-[#0F294A]">Identitas Sekolah & Kop Surat Resmi</h2>
            <p className="text-xs text-slate-500">Digunakan secara otomatis pada setiap dokumen PDF dan Surat Keluar.</p>
          </div>
          <button type="submit" disabled={saving || uploading} className="px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] min-h-[40px]">
            {saving ? 'Menyimpan...' : 'Simpan Pengaturan Sekolah'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Sekolah *</label>
            <input required value={form.namaSekolah} onChange={(e) => setForm({ ...form, namaSekolah: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">NPSN *</label>
            <input required value={form.npsn} onChange={(e) => setForm({ ...form, npsn: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kepala Sekolah *</label>
            <input required value={form.kepalaSekolah} onChange={(e) => setForm({ ...form, kepalaSekolah: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">NIP Kepala Sekolah</label>
            <input value={form.nipKepalaSekolah} onChange={(e) => setForm({ ...form, nipKepalaSekolah: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Pelajaran Aktif</label>
            <input value={form.tahunPelajaranAktif} onChange={(e) => setForm({ ...form, tahunPelajaranAktif: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat Jalan *</label>
            <input required value={form.alamat} onChange={(e) => setForm({ ...form, alamat: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Desa / Kelurahan</label>
            <input value={form.desa} onChange={(e) => setForm({ ...form, desa: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kecamatan</label>
            <input value={form.kecamatan} onChange={(e) => setForm({ ...form, kecamatan: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kabupaten *</label>
            <input required value={form.kabupaten} onChange={(e) => setForm({ ...form, kabupaten: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Provinsi *</label>
            <input required value={form.provinsi} onChange={(e) => setForm({ ...form, provinsi: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Email Resmi Sekolah</label>
            <input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Telepon</label>
            <input value={form.telepon} onChange={(e) => setForm({ ...form, telepon: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kode Satker Surat</label>
            <input value={form.kodeSatker} onChange={(e) => setForm({ ...form, kodeSatker: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Format Penomoran Surat Keluar *</label>
            <input required value={form.formatNomorSurat} onChange={(e) => setForm({ ...form, formatNomorSurat: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            <p className="text-[11px] text-slate-500 mt-1">Placeholder: {'{KODE}'}, {'{NO}'}, {'{SATKER}'}, {'{BULAN_ROMAWI}'}, {'{TAHUN}'}</p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Logo Sekolah</label>
            <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
              <Upload className="w-4 h-4 text-[#0284C7]" />
              <span>{uploading ? 'Mengunggah...' : 'Unggah Logo Baru'}</span>
              <input type="file" accept=".jpg,.jpeg,.png" onChange={handleUploadLogo} className="hidden" disabled={uploading} />
            </label>
          </div>
        </div>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Tahun Pelajaran */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#0F294A]">Daftar Tahun Pelajaran</h3>
            <button type="button" onClick={() => setYearModal(true)} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F294A] rounded-lg">
              <Plus className="w-3.5 h-3.5" /> Tambah
            </button>
          </div>
          <div className="divide-y divide-slate-100 text-sm">
            {schoolYears.map((y) => (
              <div key={y.id} className="py-2.5 flex items-center justify-between">
                <div>
                  <span className="font-semibold text-slate-900">{y.nama}</span>
                  <span className="text-xs text-slate-500 ml-2">Semester {y.semester}</span>
                </div>
                <StatusLabel value={y.status} />
              </div>
            ))}
          </div>
        </div>

        {/* Backup & Restore Berkala */}
        {profile && ['SUPER_ADMIN', 'KEPALA_TU'].includes(profile.role) && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0F294A]">Backup & Restore Data Sekolah</h3>
                <p className="text-xs text-slate-500">Unduh salinan JSON atau pulihkan data operasional (akun pengguna tetap terlindungi).</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={saving || restoring} onClick={handleDownloadBackup} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0284C7] rounded-lg hover:bg-sky-700 min-h-[38px]">
                  <Download className="w-3.5 h-3.5" /> Buat Backup JSON
                </button>
                {profile.role === 'SUPER_ADMIN' && (
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F294A] bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 cursor-pointer min-h-[38px]">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Pulihkan JSON</span>
                    <input type="file" accept=".json,application/json" onChange={handleSelectRestoreFile} className="hidden" disabled={restoring} />
                  </label>
                )}
              </div>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              {backups.slice(0, 5).map((b) => (
                <div key={b.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-800">{b.judul}</p>
                    <p className="text-slate-500">{b.ringkasan}</p>
                  </div>
                  <StatusLabel value={b.status} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <Modal open={yearModal} title="Tambah Tahun Pelajaran" onClose={() => setYearModal(false)} maxWidth="max-w-md">
        <form onSubmit={handleAddYear} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Pelajaran *</label>
            <input required value={yearForm.nama} onChange={(e) => setYearForm({ ...yearForm, nama: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" placeholder="2026/2027" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Semester *</label>
            <select value={yearForm.semester} onChange={(e) => setYearForm({ ...yearForm, semester: e.target.value as 'GANJIL' | 'GENAP' })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="GANJIL">GANJIL</option>
              <option value="GENAP">GENAP</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <input id="yrAct" type="checkbox" checked={yearForm.isActive} onChange={(e) => setYearForm({ ...yearForm, isActive: e.target.checked })} className="w-4 h-4" />
            <label htmlFor="yrAct" className="text-sm text-slate-700">Jadikan Tahun Pelajaran Aktif</label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setYearModal(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">Batal</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg">Simpan</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(restorePreview)} title="Konfirmasi Pemulihan Data (Restore JSON)" onClose={() => !restoring && setRestorePreview(null)} maxWidth="max-w-lg">
        {restorePreview && (
          <div className="space-y-4 text-sm">
            <p className="text-xs text-slate-600 leading-relaxed">
              Ditemukan <strong>{restorePreview.totalDocs} dokumen</strong> pada file backup
              {restorePreview.exportedAt ? ` (dibuat ${new Date(restorePreview.exportedAt).toLocaleString('id-ID')})` : ''}.
              Data pengguna, undangan, dan log audit tetap aman dan tidak akan ditimpa.
            </p>
            <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100 text-xs">
              {restorePreview.summary.map((item) => (
                <div key={item.collection} className="px-3 py-2 flex items-center justify-between">
                  <span className="font-mono text-slate-700">{item.collection}</span>
                  <span className="font-semibold text-[#0F294A] tabular-nums">{item.count} dokumen</span>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" disabled={restoring} onClick={() => setRestorePreview(null)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">
                Batal
              </button>
              <button type="button" disabled={restoring} onClick={handleConfirmRestore} className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] disabled:opacity-50">
                {restoring ? 'Memulihkan...' : 'Mulai Pemulihan Data'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

/* 3. LOG AKTIVITAS */
export const ActivityLogsView: React.FC = () => {
  const { showToast } = useToast();
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const list = await fetchAllActivityLogs(150);
        setLogs(list);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Gagal memuat log aktivitas.', 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, [showToast]);

  const filtered = logs.filter(
    (l) =>
      !searchTerm ||
      l.actorName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      l.action.toLowerCase().includes(searchTerm.toLowerCase()) ||
      l.detail.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0F294A]">Log Audit Aktivitas Sistem</h2>
          <p className="text-xs text-slate-500">Catatan aktivitas permanen (tidak dapat diubah atau dihapus oleh pengguna).</p>
        </div>
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Cari nama petugas atau aksi..."
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg w-full sm:w-72"
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5">
        {loading ? (
          <LoadingTableSkeleton />
        ) : filtered.length === 0 ? (
          <EmptyState title="Belum Ada Log Aktivitas" description="Aktivitas petugas akan terekam otomatis di sini." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-3">Petugas & Peran</th>
                  <th className="py-2.5 px-3">Aksi & Modul</th>
                  <th className="py-2.5 px-3">Rincian</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">{l.actorName}</div>
                      <div className="text-xs text-slate-500">{l.actorRole}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-xs">
                      <div className="font-semibold text-[#0F294A]">{l.action}</div>
                      <div className="text-slate-500">{l.module}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{l.detail}</td>
                    <td className="py-2.5 px-3"><StatusLabel value={l.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

/* 4. PROFIL PENGGUNA */
export const UserProfileView: React.FC = () => {
  const { profile, refreshProfile } = useAuth();
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    displayName: profile?.displayName || '',
    nip: profile?.nip || '',
    phone: profile?.phone || '',
    jabatan: profile?.jabatan || '',
  });

  if (!profile) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateDocument('users', profile.id, {
        displayName: cleanStr(form.displayName, 120),
        nip: cleanStr(form.nip, 40),
        phone: cleanStr(form.phone, 30),
        jabatan: cleanStr(form.jabatan, 80),
      });
      await refreshProfile();
      showToast('Profil pribadi berhasil diperbarui.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui profil.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-xl bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      <div className="flex items-center gap-3 pb-4 border-b border-slate-200">
        <div className="w-12 h-12 rounded-full bg-[#0F294A] text-white flex items-center justify-center font-bold">
          {profile.displayName.slice(0, 2).toUpperCase()}
        </div>
        <div>
          <h2 className="text-base font-bold text-[#0F294A]">{profile.displayName}</h2>
          <p className="text-xs text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#0284C7]" />
            {ROLE_LABELS[profile.role]} · {profile.email}
          </p>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Tampilan *</label>
          <input required value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Jabatan</label>
          <input value={form.jabatan} onChange={(e) => setForm({ ...form, jabatan: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">NIP</label>
            <input value={form.nip} onChange={(e) => setForm({ ...form, nip: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor HP</label>
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
        </div>
        <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg">
          {saving ? 'Menyimpan...' : 'Simpan Profil'}
        </button>
      </form>
    </div>
  );
};
