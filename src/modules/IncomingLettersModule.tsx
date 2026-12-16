import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Edit2, ExternalLink, Eye, FileText, Plus, Search, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { uploadDocumentFile } from '../firebase';
import {
  cleanStr,
  createDocument,
  deleteDocument,
  generateNextSequence,
  listCollection,
  logActivity,
  sendNotification,
  updateDocument,
} from '../services/firestoreService';
import { canCreateOrEditModule, canDeleteInModule, IncomingLetter } from '../types';
import { exportTableToPDF } from '../utils/exportUtils';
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

export const IncomingLettersModule: React.FC = () => {
  const { profile, schoolSetting } = useAuth();
  const { showToast } = useToast();

  const [letters, setLetters] = useState<IncomingLetter[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [detailLetter, setDetailLetter] = useState<IncomingLetter | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<IncomingLetter | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    nomorAgenda: '',
    nomorSurat: '',
    tanggalSurat: today,
    tanggalDiterima: today,
    pengirim: '',
    perihal: '',
    kategori: 'Dinas Pendidikan',
    fileUrl: '',
    fileName: '',
    riwayatPenanganan: '',
    status: 'BARU' as IncomingLetter['status'],
  });

  const canEdit = canCreateOrEditModule(profile, 'incoming_letters');
  const canDelete = canDeleteInModule(profile, 'incoming_letters');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listCollection<IncomingLetter>('incoming_letters', [], 300);
      list.sort((a, b) => b.tanggalDiterima.localeCompare(a.tanggalDiterima));
      setLetters(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat surat masuk.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return letters.filter((l) => {
      const matchSearch =
        !q ||
        l.nomorAgenda.toLowerCase().includes(q) ||
        l.nomorSurat.toLowerCase().includes(q) ||
        l.pengirim.toLowerCase().includes(q) ||
        l.perihal.toLowerCase().includes(q);
      const matchStatus = filterStatus === 'ALL' || l.status === filterStatus;
      return matchSearch && matchStatus;
    });
  }, [letters, searchTerm, filterStatus]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openAdd = () => {
    setEditingId(null);
    setForm({
      nomorAgenda: 'Otomatis saat disimpan',
      nomorSurat: '',
      tanggalSurat: today,
      tanggalDiterima: today,
      pengirim: '',
      perihal: '',
      kategori: 'Dinas Pendidikan',
      fileUrl: '',
      fileName: '',
      riwayatPenanganan: `[${today}] Surat diterima oleh Tata Usaha.`,
      status: 'BARU',
    });
    setModalOpen(true);
  };

  const openEdit = (l: IncomingLetter) => {
    setEditingId(l.id);
    setForm({
      nomorAgenda: l.nomorAgenda,
      nomorSurat: l.nomorSurat,
      tanggalSurat: l.tanggalSurat,
      tanggalDiterima: l.tanggalDiterima,
      pengirim: l.pengirim,
      perihal: l.perihal,
      kategori: l.kategori,
      fileUrl: l.fileUrl || '',
      fileName: l.fileName || '',
      riwayatPenanganan: l.riwayatPenanganan || '',
      status: l.status,
    });
    setModalOpen(true);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadDocumentFile('incoming_letters', file);
      setForm((prev) => ({ ...prev, fileUrl: res.url, fileName: res.fileName }));
      showToast('Berkas surat masuk berhasil diunggah.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunggah berkas.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      const year = new Date(form.tanggalDiterima || today).getFullYear();
      let nomorAgenda = form.nomorAgenda;
      if (!editingId) {
        const seq = await generateNextSequence('incoming_agenda', year);
        nomorAgenda = `AGD-${year}-${String(seq).padStart(4, '0')}`;
      }

      const payload = {
        nomorAgenda: cleanStr(nomorAgenda, 50),
        nomorSurat: cleanStr(form.nomorSurat, 80),
        tanggalSurat: cleanStr(form.tanggalSurat, 20),
        tanggalDiterima: cleanStr(form.tanggalDiterima, 20),
        pengirim: cleanStr(form.pengirim, 150),
        perihal: cleanStr(form.perihal, 250),
        kategori: cleanStr(form.kategori, 60),
        fileUrl: cleanStr(form.fileUrl, 500),
        fileName: cleanStr(form.fileName, 160),
        riwayatPenanganan: cleanStr(form.riwayatPenanganan, 1500),
        status: form.status,
      };

      if (editingId) {
        await updateDocument('incoming_letters', editingId, payload);
        await logActivity(profile, 'UBAH_SURAT_MASUK', 'incoming_letters', `Memperbarui agenda ${payload.nomorAgenda}`, editingId);
        showToast('Surat masuk berhasil diperbarui.');
      } else {
        const id = await createDocument('incoming_letters', payload);
        await logActivity(profile, 'TAMBAH_SURAT_MASUK', 'incoming_letters', `Mencatat surat masuk ${payload.nomorAgenda} dari ${payload.pengirim}`, id);
        await sendNotification({
          judul: `Surat Masuk Baru (${payload.nomorAgenda})`,
          pesan: `Dari ${payload.pengirim}: ${payload.perihal}`,
          kategori: 'SURAT_MASUK',
          targetRole: 'KEPALA_SEKOLAH',
        });
        showToast(`Surat masuk dicatat dengan Nomor Agenda ${payload.nomorAgenda}.`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan surat masuk.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !profile) return;
    setSaving(true);
    try {
      await deleteDocument('incoming_letters', deleteTarget.id);
      await logActivity(profile, 'HAPUS_SURAT_MASUK', 'incoming_letters', `Menghapus agenda ${deleteTarget.nomorAgenda}`, deleteTarget.id);
      showToast('Surat masuk berhasil dihapus.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus surat.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePrintPDF = () => {
    const cols = ['No', 'No. Agenda', 'No. Surat', 'Tgl Diterima', 'Pengirim', 'Perihal', 'Status'];
    const rows = filtered.map((l, idx) => [
      idx + 1,
      l.nomorAgenda,
      l.nomorSurat,
      l.tanggalDiterima,
      l.pengirim,
      l.perihal,
      l.status,
    ]);
    exportTableToPDF(
      'Buku Agenda Surat Masuk',
      `Total ${filtered.length} surat masuk`,
      cols,
      rows,
      schoolSetting,
      'Agenda_Surat_Masuk_SMPN4_Lahomi'
    );
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0F294A]">Buku Agenda Surat Masuk</h2>
            <p className="text-xs text-slate-500">
              Penomoran agenda otomatis menggunakan transaksi database untuk menjamin keunikan.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrintPDF}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 min-h-[40px]"
            >
              <FileText className="w-4 h-4 text-rose-700" />
              <span>Cetak Agenda PDF</span>
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] min-h-[40px]"
              >
                <Plus className="w-4 h-4" />
                <span>Catat Surat Masuk</span>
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
              placeholder="Cari nomor agenda, nomor surat, pengirim, perihal..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg min-h-[40px]"
            />
          </div>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[40px]"
          >
            <option value="ALL">Semua Status Penanganan</option>
            <option value="BARU">BARU</option>
            <option value="DIDISPOSISI">DIDISPOSISI</option>
            <option value="DIPROSES">DIPROSES</option>
            <option value="SELESAI">SELESAI</option>
          </select>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        {loading ? (
          <LoadingTableSkeleton />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="Belum Ada Surat Masuk"
            description="Catat surat masuk yang diterima sekolah beserta lampiran scan PDF atau foto."
            actionLabel={canEdit ? 'Catat Surat Masuk' : undefined}
            onAction={canEdit ? openAdd : undefined}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-3">No. Agenda & Surat</th>
                    <th className="py-3 px-3">Tanggal Diterima</th>
                    <th className="py-3 px-3">Pengirim</th>
                    <th className="py-3 px-3">Perihal & Kategori</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginated.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-3 font-mono text-xs tabular-nums">
                        <div className="font-semibold text-[#0F294A]">{l.nomorAgenda}</div>
                        <div className="text-slate-500">{l.nomorSurat}</div>
                      </td>
                      <td className="py-3 px-3 tabular-nums text-slate-700 whitespace-nowrap">{l.tanggalDiterima}</td>
                      <td className="py-3 px-3 font-medium text-slate-900">{l.pengirim}</td>
                      <td className="py-3 px-3">
                        <div className="text-slate-900">{l.perihal}</div>
                        <div className="text-xs text-slate-500">{l.kategori}</div>
                      </td>
                      <td className="py-3 px-3">
                        <StatusLabel value={l.status} />
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailLetter(l)}
                            className="p-2 text-slate-600 hover:text-[#0284C7] rounded-lg hover:bg-slate-100"
                            title="Detail"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(l)}
                              className="p-2 text-slate-600 hover:text-[#0F294A] rounded-lg hover:bg-slate-100"
                              title="Edit"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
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
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar page={page} totalPages={totalPages} totalItems={filtered.length} onPageChange={setPage} />
          </>
        )}
      </div>

      <Modal open={modalOpen} title={editingId ? 'Ubah Surat Masuk' : 'Catat Surat Masuk Baru'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Agenda</label>
              <input
                disabled
                value={form.nomorAgenda}
                className="w-full px-3 py-2 text-sm border border-slate-200 bg-slate-50 rounded-lg font-mono text-slate-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Surat Asal *</label>
              <input
                required
                value={form.nomorSurat}
                onChange={(e) => setForm({ ...form, nomorSurat: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Diterima *</label>
              <input
                type="date"
                required
                value={form.tanggalDiterima}
                onChange={(e) => setForm({ ...form, tanggalDiterima: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Pengirim / Instansi *</label>
              <input
                required
                value={form.pengirim}
                onChange={(e) => setForm({ ...form, pengirim: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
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
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori *</label>
              <select
                value={form.kategori}
                onChange={(e) => setForm({ ...form, kategori: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Dinas Pendidikan">Dinas Pendidikan</option>
                <option value="Undangan">Undangan</option>
                <option value="Kepegawaian">Kepegawaian</option>
                <option value="Kesiswaan">Kesiswaan</option>
                <option value="Keuangan / BOS">Keuangan / BOS</option>
                <option value="Umum">Umum</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status Surat</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as IncomingLetter['status'] })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="BARU">BARU</option>
                <option value="DIDISPOSISI">DIDISPOSISI</option>
                <option value="DIPROSES">DIPROSES</option>
                <option value="SELESAI">SELESAI</option>
              </select>
            </div>
            <div className="sm:col-span-2 space-y-2">
              <label className="block text-xs font-semibold text-slate-700">Lampiran Scan (PDF / Foto JPG / PNG)</label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                  <Upload className="w-4 h-4 text-[#0284C7]" />
                  <span>{uploading ? 'Mengunggah...' : 'Unggah Berkas'}</span>
                  <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={handleUpload} className="hidden" disabled={uploading} />
                </label>
                {form.fileName && <span className="text-xs text-emerald-700 font-medium">{form.fileName}</span>}
              </div>
              <input
                value={form.fileUrl}
                onChange={(e) => setForm({ ...form, fileUrl: e.target.value })}
                className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                placeholder="Atau tempel tautan dokumen"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Riwayat Penanganan</label>
              <textarea
                rows={3}
                value={form.riwayatPenanganan}
                onChange={(e) => setForm({ ...form, riwayatPenanganan: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg"
            >
              {saving ? 'Menyimpan...' : 'Simpan Surat Masuk'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(detailLetter)} title="Detail Surat Masuk" onClose={() => setDetailLetter(null)}>
        {detailLetter && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div><p className="text-xs text-slate-500">Nomor Agenda</p><p className="font-mono font-semibold">{detailLetter.nomorAgenda}</p></div>
              <div><p className="text-xs text-slate-500">Status</p><StatusLabel value={detailLetter.status} /></div>
              <div><p className="text-xs text-slate-500">Nomor Surat</p><p className="font-mono">{detailLetter.nomorSurat}</p></div>
              <div><p className="text-xs text-slate-500">Tanggal Surat / Diterima</p><p className="tabular-nums">{detailLetter.tanggalSurat} / {detailLetter.tanggalDiterima}</p></div>
              <div className="sm:col-span-2"><p className="text-xs text-slate-500">Pengirim</p><p className="font-semibold">{detailLetter.pengirim}</p></div>
              <div className="sm:col-span-2"><p className="text-xs text-slate-500">Perihal</p><p>{detailLetter.perihal}</p></div>
            </div>
            <div>
              <p className="text-xs text-slate-500 mb-1">Riwayat Penanganan</p>
              <p className="p-3 bg-slate-50 border border-slate-200 rounded-lg whitespace-pre-line text-xs">
                {detailLetter.riwayatPenanganan || '-'}
              </p>
            </div>
            {(() => {
              const safeUrl = sanitizeExternalUrl(detailLetter.fileUrl);
              return safeUrl ? (
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284C7] hover:underline"
                >
                  <ExternalLink className="w-4 h-4" />
                  Buka Lampiran ({detailLetter.fileName || 'Dokumen'})
                </a>
              ) : null;
            })()}
          </div>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        itemName={deleteTarget?.nomorAgenda || ''}
        loading={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
};
