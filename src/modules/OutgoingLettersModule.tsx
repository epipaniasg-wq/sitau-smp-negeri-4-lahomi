import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle,
  Edit2,
  Eye,
  FileDown,
  Plus,
  Search,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  cleanStr,
  createDocument,
  DEFAULT_DOCUMENT_TEMPLATES,
  deleteDocument,
  formatOutgoingLetterNumber,
  generateNextSequence,
  listCollection,
  logActivity,
  sendNotification,
  updateDocument,
} from '../services/firestoreService';
import {
  canCreateOrEditModule,
  canDeleteInModule,
  DocumentTemplate,
  OutgoingLetter,
} from '../types';
import { exportOutgoingLetterPDF } from '../utils/exportUtils';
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

export const OutgoingLettersModule: React.FC = () => {
  const { profile, schoolSetting } = useAuth();
  const { showToast } = useToast();

  const [letters, setLetters] = useState<OutgoingLetter[]>([]);
  const [templates, setTemplates] = useState<DocumentTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [page, setPage] = useState(1);

  const [editorOpen, setEditorOpen] = useState(false);
  const [previewLetter, setPreviewLetter] = useState<OutgoingLetter | null>(null);
  const [editingLetter, setEditingLetter] = useState<OutgoingLetter | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OutgoingLetter | null>(null);
  const [approvalModal, setApprovalModal] = useState<{ letter: OutgoingLetter; action: 'APPROVE' | 'REJECT' } | null>(null);
  const [approvalNote, setApprovalNote] = useState('');

  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    jenisSurat: 'Surat Undangan',
    kodeJenis: '005',
    nomorSurat: '',
    tanggalSurat: today,
    tujuan: '',
    perihal: '',
    lampiran: '-',
    isiSurat: '',
    submitForApproval: false,
  });

  const canCreate = canCreateOrEditModule(profile, 'outgoing_letters');
  const canDelete = canDeleteInModule(profile, 'outgoing_letters');
  const canApprove = profile?.role === 'KEPALA_SEKOLAH' || profile?.role === 'SUPER_ADMIN';

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [ltrList, tmplList] = await Promise.all([
        listCollection<OutgoingLetter>('outgoing_letters', [], 300),
        listCollection<DocumentTemplate>('document_templates', [], 50),
      ]);
      ltrList.sort((a, b) => b.tanggalSurat.localeCompare(a.tanggalSurat));
      setLetters(ltrList);
      setTemplates(tmplList);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat surat keluar.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const availableTemplates = useMemo(() => {
    if (templates.length > 0) return templates;
    return DEFAULT_DOCUMENT_TEMPLATES.map((t, i) => ({
      ...t,
      id: `def_${i}`,
      createdBy: '',
      updatedBy: '',
    }));
  }, [templates]);

  const filtered = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return letters.filter((l) => {
      const matchSearch =
        !q ||
        l.nomorSurat.toLowerCase().includes(q) ||
        l.tujuan.toLowerCase().includes(q) ||
        l.perihal.toLowerCase().includes(q) ||
        l.jenisSurat.toLowerCase().includes(q);
      const matchStatus = filterStatus === 'ALL' || l.status === filterStatus;
      return matchSearch && matchStatus;
    });
  }, [letters, searchTerm, filterStatus]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const applyTemplate = (templateName: string) => {
    const t = availableTemplates.find((x) => x.nama === templateName);
    if (!t) return;
    setForm((prev) => ({
      ...prev,
      jenisSurat: t.nama,
      kodeJenis: t.kodeJenis,
      perihal: prev.perihal || t.perihalDefault,
      isiSurat: t.isiDefault,
    }));
  };

  const openAdd = () => {
    const first = availableTemplates[0];
    setEditingLetter(null);
    setForm({
      jenisSurat: first.nama,
      kodeJenis: first.kodeJenis,
      nomorSurat: '',
      tanggalSurat: today,
      tujuan: '',
      perihal: first.perihalDefault,
      lampiran: '-',
      isiSurat: first.isiDefault,
      submitForApproval: true,
    });
    setEditorOpen(true);
  };

  const openEdit = (l: OutgoingLetter) => {
    setEditingLetter(l);
    setForm({
      jenisSurat: l.jenisSurat,
      kodeJenis: '421.3',
      nomorSurat: l.nomorSurat,
      tanggalSurat: l.tanggalSurat,
      tujuan: l.tujuan,
      perihal: l.perihal,
      lampiran: l.lampiran || '-',
      isiSurat: l.isiSurat,
      submitForApproval: l.status === 'MENUNGGU_PERSETUJUAN',
    });
    setEditorOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      const year = new Date(form.tanggalSurat || today).getFullYear();
      let nomorSurat = form.nomorSurat.trim();
      let nomorUrut = editingLetter?.nomorUrut || 0;

      if (!editingLetter && !nomorSurat) {
        nomorUrut = await generateNextSequence('outgoing_letter', year);
        nomorSurat = formatOutgoingLetterNumber(
          schoolSetting?.formatNomorSurat || '{KODE}/{NO}/{SATKER}/{BULAN_ROMAWI}/{TAHUN}',
          nomorUrut,
          form.kodeJenis,
          schoolSetting?.kodeSatker || 'SMPN4-LHM',
          form.tanggalSurat
        );
      }

      const nextStatus: OutgoingLetter['status'] = form.submitForApproval
        ? 'MENUNGGU_PERSETUJUAN'
        : 'DRAFT';

      const payload = {
        nomorUrut,
        nomorSurat: cleanStr(nomorSurat, 100),
        jenisSurat: cleanStr(form.jenisSurat, 80),
        tanggalSurat: cleanStr(form.tanggalSurat, 20),
        tujuan: cleanStr(form.tujuan, 180),
        perihal: cleanStr(form.perihal, 250),
        lampiran: cleanStr(form.lampiran, 80),
        isiSurat: cleanStr(form.isiSurat, 8000),
        penandatanganNama: cleanStr(schoolSetting?.kepalaSekolah || 'Kepala Sekolah', 120),
        penandatanganNip: cleanStr(schoolSetting?.nipKepalaSekolah || '-', 40),
        status: nextStatus,
      };

      if (editingLetter) {
        await updateDocument('outgoing_letters', editingLetter.id, payload);
        await logActivity(profile, 'UBAH_SURAT_KELUAR', 'outgoing_letters', `Memperbarui surat ${payload.nomorSurat}`, editingLetter.id);
        showToast('Surat keluar berhasil diperbarui.');
      } else {
        const id = await createDocument('outgoing_letters', payload);
        await logActivity(profile, 'BUAT_SURAT_KELUAR', 'outgoing_letters', `Membuat surat keluar ${payload.nomorSurat} (${nextStatus})`, id);
        if (nextStatus === 'MENUNGGU_PERSETUJUAN') {
          await sendNotification({
            judul: `Persetujuan Surat Keluar (${payload.nomorSurat})`,
            pesan: `${payload.jenisSurat} - ${payload.perihal} menunggu persetujuan Kepala Sekolah.`,
            kategori: 'SURAT_KELUAR',
            targetRole: 'KEPALA_SEKOLAH',
          });
        }
        showToast(`Surat keluar dibuat dengan nomor ${payload.nomorSurat}.`);
      }
      setEditorOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan surat keluar.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleApprovalConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approvalModal || !profile) return;
    setSaving(true);
    try {
      const { letter, action } = approvalModal;
      const newStatus: OutgoingLetter['status'] = action === 'APPROVE' ? 'DISETUJUI' : 'REVISI';
      await updateDocument('outgoing_letters', letter.id, {
        status: newStatus,
        approvedBy: profile.uid,
        approvedByName: cleanStr(profile.displayName, 120),
        approvalNote: cleanStr(approvalNote, 300),
        penandatanganNama: cleanStr(schoolSetting?.kepalaSekolah || profile.displayName, 120),
        penandatanganNip: cleanStr(schoolSetting?.nipKepalaSekolah || profile.nip || '-', 40),
      });
      await logActivity(
        profile,
        action === 'APPROVE' ? 'SETUJUI_SURAT' : 'REVISI_SURAT',
        'outgoing_letters',
        `Surat ${letter.nomorSurat} berstatus ${newStatus}`,
        letter.id
      );
      await sendNotification({
        judul: `Surat ${letter.nomorSurat} ${newStatus === 'DISETUJUI' ? 'Disetujui' : 'Perlu Revisi'}`,
        pesan: approvalNote || `Keputusan pimpinan atas surat ${letter.perihal}.`,
        kategori: 'SURAT_KELUAR',
        targetRole: 'STAF_TU',
        targetUid: letter.createdBy,
      });
      showToast(newStatus === 'DISETUJUI' ? 'Surat telah disetujui secara resmi.' : 'Surat dikembalikan untuk revisi.');
      setApprovalModal(null);
      setApprovalNote('');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memproses persetujuan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveLetter = async (letter: OutgoingLetter) => {
    if (!profile) return;
    setSaving(true);
    try {
      const archiveId = await createDocument('archives', {
        judul: `${letter.jenisSurat} - ${letter.perihal}`.slice(0, 200),
        kategori: 'Surat Keluar',
        tahun: (letter.tanggalSurat || today).slice(0, 4),
        nomorDokumen: letter.nomorSurat,
        keterangan: `Diarsipkan otomatis dari Surat Keluar tujuan ${letter.tujuan}.`,
        fileUrl: '',
        fileName: `${letter.nomorSurat}.pdf`,
        fileType: 'application/pdf',
        accessLevel: 'SEMUA_STAF',
        status: 'DIARSIPKAN',
      });
      await updateDocument('outgoing_letters', letter.id, {
        status: 'DIARSIPKAN',
        archiveId,
      });
      await logActivity(profile, 'ARSIP_SURAT_KELUAR', 'outgoing_letters', `Mengarsipkan otomatis surat ${letter.nomorSurat}`, letter.id);
      showToast('Surat berhasil diarsipkan ke Arsip Digital.');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengarsipkan surat.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !profile) return;
    setSaving(true);
    try {
      await deleteDocument('outgoing_letters', deleteTarget.id);
      await logActivity(profile, 'HAPUS_SURAT_KELUAR', 'outgoing_letters', `Menghapus surat ${deleteTarget.nomorSurat}`, deleteTarget.id);
      showToast('Surat keluar berhasil dihapus.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus surat.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0F294A]">Pembuat Surat Keluar Resmi & Persetujuan</h2>
            <p className="text-xs text-slate-500">
              Nomor surat dibuat otomatis secara unik. Surat belum disetujui tidak menampilkan tanda tangan resmi.
            </p>
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] min-h-[40px] whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Surat Keluar</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari nomor surat, tujuan, perihal, jenis..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg min-h-[40px]"
            />
          </div>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[40px]"
          >
            <option value="ALL">Semua Status Surat</option>
            <option value="DRAFT">DRAFT</option>
            <option value="MENUNGGU_PERSETUJUAN">MENUNGGU PERSETUJUAN</option>
            <option value="REVISI">REVISI</option>
            <option value="DISETUJUI">DISETUJUI</option>
            <option value="DIARSIPKAN">DIARSIPKAN</option>
          </select>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        {loading ? (
          <LoadingTableSkeleton />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="Belum Ada Surat Keluar"
            description="Buat surat resmi sekolah dengan template dan kop surat otomatis."
            actionLabel={canCreate ? 'Buat Surat Pertama' : undefined}
            onAction={canCreate ? openAdd : undefined}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-3">Nomor & Tanggal</th>
                    <th className="py-3 px-3">Jenis Surat</th>
                    <th className="py-3 px-3">Tujuan & Perihal</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginated.map((l) => {
                    const isEditableStatus = ['DRAFT', 'MENUNGGU_PERSETUJUAN', 'REVISI'].includes(l.status);
                    return (
                      <tr key={l.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-3 font-mono text-xs tabular-nums">
                          <div className="font-semibold text-[#0F294A]">{l.nomorSurat}</div>
                          <div className="text-slate-500">{l.tanggalSurat}</div>
                        </td>
                        <td className="py-3 px-3 text-slate-700">{l.jenisSurat}</td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-900">{l.perihal}</div>
                          <div className="text-xs text-slate-500">Kepada: {l.tujuan}</div>
                        </td>
                        <td className="py-3 px-3">
                          <StatusLabel value={l.status} />
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setPreviewLetter(l)}
                              className="p-2 text-slate-600 hover:text-[#0284C7] rounded-lg hover:bg-slate-100"
                              title="Pratinjau Kop Surat"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => exportOutgoingLetterPDF(l, schoolSetting)}
                              className="p-2 text-slate-600 hover:text-rose-700 rounded-lg hover:bg-slate-100"
                              title="Cetak PDF"
                            >
                              <FileDown className="w-4 h-4" />
                            </button>
                            {canApprove && l.status === 'MENUNGGU_PERSETUJUAN' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setApprovalModal({ letter: l, action: 'APPROVE' })}
                                  className="p-2 text-emerald-700 hover:bg-emerald-50 rounded-lg"
                                  title="Setujui Surat"
                                >
                                  <CheckCircle className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setApprovalModal({ letter: l, action: 'REJECT' })}
                                  className="p-2 text-amber-700 hover:bg-amber-50 rounded-lg"
                                  title="Minta Revisi"
                                >
                                  <XCircle className="w-4 h-4" />
                                </button>
                              </>
                            )}
                            {canCreate && l.status === 'DISETUJUI' && (
                              <button
                                type="button"
                                onClick={() => handleArchiveLetter(l)}
                                className="p-2 text-[#0284C7] hover:bg-sky-50 rounded-lg"
                                title="Arsipkan Otomatis"
                              >
                                <Archive className="w-4 h-4" />
                              </button>
                            )}
                            {canCreate && isEditableStatus && (
                              <button
                                type="button"
                                onClick={() => openEdit(l)}
                                className="p-2 text-slate-600 hover:text-[#0F294A] rounded-lg hover:bg-slate-100"
                                title="Edit Surat"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                            )}
                            {canDelete && (isEditableStatus || profile?.role === 'SUPER_ADMIN') && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(l)}
                                className="p-2 text-slate-600 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                                title="Hapus"
                              >
                                <Trash2 className="w-4 h-4" />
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
            <PaginationBar page={page} totalPages={totalPages} totalItems={filtered.length} onPageChange={setPage} />
          </>
        )}
      </div>

      {/* Editor Modal */}
      <Modal
        open={editorOpen}
        title={editingLetter ? 'Ubah Draf Surat Keluar' : 'Buat Surat Keluar Otomatis'}
        onClose={() => setEditorOpen(false)}
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Template Jenis Surat *</label>
              <select
                value={form.jenisSurat}
                onChange={(e) => applyTemplate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {availableTemplates.map((t) => (
                  <option key={t.id} value={t.nama}>
                    {t.nama}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Surat *</label>
              <input
                type="date"
                required
                value={form.tanggalSurat}
                onChange={(e) => setForm({ ...form, tanggalSurat: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nomor Surat {editingLetter ? '*' : '(Kosongkan untuk Otomatis)'}
              </label>
              <input
                value={form.nomorSurat}
                onChange={(e) => setForm({ ...form, nomorSurat: e.target.value })}
                disabled={Boolean(editingLetter)}
                placeholder="Dibuat otomatis secara unik saat disimpan"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Lampiran</label>
              <input
                value={form.lampiran}
                onChange={(e) => setForm({ ...form, lampiran: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tujuan Surat *</label>
              <input
                required
                value={form.tujuan}
                onChange={(e) => setForm({ ...form, tujuan: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Contoh: Kepala Dinas Pendidikan Kabupaten Nias Barat / Orang Tua Siswa"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Perihal *</label>
              <input
                required
                value={form.perihal}
                onChange={(e) => setForm({ ...form, perihal: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Isi Surat *</label>
              <textarea
                required
                rows={9}
                value={form.isiSurat}
                onChange={(e) => setForm({ ...form, isiSurat: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg leading-relaxed"
              />
            </div>
            <div className="sm:col-span-2 flex items-center gap-2 pt-1">
              <input
                id="submitApproval"
                type="checkbox"
                checked={form.submitForApproval}
                onChange={(e) => setForm({ ...form, submitForApproval: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300"
              />
              <label htmlFor="submitApproval" className="text-sm text-slate-700">
                Ajukan langsung ke Kepala Sekolah untuk persetujuan (jika tidak dicentang, simpan sebagai DRAFT)
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setEditorOpen(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg"
            >
              <Send className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : form.submitForApproval ? 'Simpan & Ajukan' : 'Simpan Draft'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Pratinjau Kop Surat Resmi */}
      <Modal
        open={Boolean(previewLetter)}
        title="Pratinjau Dokumen Surat Resmi"
        onClose={() => setPreviewLetter(null)}
        maxWidth="max-w-3xl"
      >
        {previewLetter && (
          <div className="space-y-4">
            <div className="border border-slate-300 rounded-lg p-6 sm:p-8 bg-white text-slate-900 space-y-5">
              {/* Kop Surat */}
              <div className="flex items-center gap-4 pb-3 border-b-2 border-slate-900">
                <img
                  src={schoolSetting?.logoUrl || '/src/assets/images/logo_smpn4_lahomi_1796611003985.jpg'}
                  alt="Logo Sekolah"
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 object-contain shrink-0"
                />
                <div className="flex-1 text-center">
                  <p className="text-xs font-bold uppercase tracking-wide">
                    {schoolSetting?.kopInstansiAtas || 'PEMERINTAH KABUPATEN NIAS BARAT'}
                  </p>
                  <p className="text-xs font-bold uppercase tracking-wide">
                    {schoolSetting?.kopDinas || 'DINAS PENDIDIKAN'}
                  </p>
                  <h3 className="text-base font-bold uppercase tracking-wide">
                    {schoolSetting?.namaSekolah || 'SMP NEGERI 4 LAHOMI'}
                  </h3>
                  <p className="text-[11px] text-slate-600">
                    {schoolSetting?.alamat || 'Kec. Lahomi'}, {schoolSetting?.kabupaten || 'Nias Barat'},{' '}
                    {schoolSetting?.provinsi || 'Sumatera Utara'} · NPSN: {schoolSetting?.npsn || '-'}
                  </p>
                </div>
              </div>

              {previewLetter.status !== 'DISETUJUI' && previewLetter.status !== 'DIARSIPKAN' && (
                <div className="p-2.5 text-center text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded">
                  STATUS: {previewLetter.status.replace(/_/g, ' ')} — DOKUMEN BELUM DISETUJUI KEPALA SEKOLAH
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:justify-between gap-2 text-sm">
                <div className="space-y-1">
                  <p><span className="inline-block w-20">Nomor</span>: <span className="font-mono">{previewLetter.nomorSurat}</span></p>
                  <p><span className="inline-block w-20">Lampiran</span>: {previewLetter.lampiran || '-'}</p>
                  <p><span className="inline-block w-20">Perihal</span>: <strong>{previewLetter.perihal}</strong></p>
                </div>
                <p className="text-sm">Lahomi, {previewLetter.tanggalSurat}</p>
              </div>

              <div className="text-sm">
                <p>Kepada Yth.</p>
                <p className="font-semibold">{previewLetter.tujuan}</p>
                <p>di Tempat</p>
              </div>

              <div className="text-sm whitespace-pre-line leading-relaxed">{previewLetter.isiSurat}</div>

              <div className="pt-6 flex justify-end">
                {previewLetter.status === 'DISETUJUI' || previewLetter.status === 'DIARSIPKAN' ? (
                  <div className="text-sm min-w-[220px]">
                    <p>Kepala Sekolah,</p>
                    <p className="text-xs italic text-emerald-700 my-3">
                      Disahkan oleh {previewLetter.approvedByName || 'Kepala Sekolah'}
                    </p>
                    <p className="font-bold underline">
                      {previewLetter.penandatanganNama || schoolSetting?.kepalaSekolah}
                    </p>
                    <p className="text-xs font-mono">
                      NIP. {previewLetter.penandatanganNip || schoolSetting?.nipKepalaSekolah || '-'}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs italic text-slate-500">
                    Blok tanda tangan akan muncul setelah disetujui oleh Kepala Sekolah.
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => exportOutgoingLetterPDF(previewLetter, schoolSetting)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg"
              >
                <FileDown className="w-4 h-4" />
                <span>Unduh PDF</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Persetujuan Kepala Sekolah */}
      <Modal
        open={Boolean(approvalModal)}
        title={approvalModal?.action === 'APPROVE' ? 'Setujui Surat Keluar' : 'Kembalikan Surat untuk Revisi'}
        onClose={() => setApprovalModal(null)}
        maxWidth="max-w-md"
      >
        {approvalModal && (
          <form onSubmit={handleApprovalConfirm} className="space-y-4">
            <p className="text-sm text-slate-600">
              Surat <strong className="font-mono">{approvalModal.letter.nomorSurat}</strong> — {approvalModal.letter.perihal}
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Catatan Pimpinan</label>
              <textarea
                rows={3}
                value={approvalNote}
                onChange={(e) => setApprovalNote(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Tambahkan catatan persetujuan atau arahan revisi..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setApprovalModal(null)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className={`px-4 py-2 text-sm font-semibold text-white rounded-lg ${
                  approvalModal.action === 'APPROVE' ? 'bg-emerald-700' : 'bg-amber-600'
                }`}
              >
                {approvalModal.action === 'APPROVE' ? 'Setujui Surat' : 'Kirim Revisi'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        itemName={deleteTarget?.nomorSurat || ''}
        loading={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
};
