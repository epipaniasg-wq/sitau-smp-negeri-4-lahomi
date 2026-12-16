import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Eye, Lock, Plus, Search, Trash2, Upload } from 'lucide-react';
import { where } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { uploadDocumentFile } from '../firebase';
import {
  cleanStr,
  createDocument,
  deleteDocument,
  listCollection,
  logActivity,
} from '../services/firestoreService';
import { ArchiveItem, canCreateOrEditModule, canDeleteInModule } from '../types';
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

export const ArchivesModule: React.FC = () => {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [items, setItems] = useState<ArchiveItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterKategori, setFilterKategori] = useState('ALL');
  const [filterTahun, setFilterTahun] = useState('ALL');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [previewItem, setPreviewItem] = useState<ArchiveItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ArchiveItem | null>(null);

  const [form, setForm] = useState({
    judul: '',
    kategori: 'Surat Keputusan',
    tahun: String(new Date().getFullYear()),
    nomorDokumen: '',
    keterangan: '',
    fileUrl: '',
    fileName: '',
    fileType: '',
    accessLevel: 'SEMUA_STAF' as ArchiveItem['accessLevel'],
  });

  const canCreate = canCreateOrEditModule(profile, 'archives');
  const canDelete = canDeleteInModule(profile, 'archives');
  const isLeadership = profile && ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'KEPALA_TU'].includes(profile.role);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      let list: ArchiveItem[] = [];
      if (isLeadership) {
        list = await listCollection<ArchiveItem>('archives', [], 300);
      } else {
        const [publicStaff, ownDocs] = await Promise.all([
          listCollection<ArchiveItem>('archives', [where('accessLevel', '==', 'SEMUA_STAF')], 200),
          listCollection<ArchiveItem>('archives', [where('createdBy', '==', profile.uid)], 100),
        ]);
        const map = new Map<string, ArchiveItem>();
        [...publicStaff, ...ownDocs].forEach((a) => map.set(a.id, a));
        list = Array.from(map.values());
      }
      list.sort((a, b) => b.tahun.localeCompare(a.tahun));
      setItems(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat arsip digital.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isLeadership, profile, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const years = useMemo(() => Array.from(new Set(items.map((i) => i.tahun))).sort().reverse(), [items]);
  const categories = useMemo(() => Array.from(new Set(items.map((i) => i.kategori))).sort(), [items]);

  const filtered = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return items.filter((i) => {
      const matchSearch =
        !q ||
        i.judul.toLowerCase().includes(q) ||
        (i.nomorDokumen || '').toLowerCase().includes(q) ||
        (i.keterangan || '').toLowerCase().includes(q);
      const matchKat = filterKategori === 'ALL' || i.kategori === filterKategori;
      const matchTh = filterTahun === 'ALL' || i.tahun === filterTahun;
      return matchSearch && matchKat && matchTh;
    });
  }, [items, searchTerm, filterKategori, filterTahun]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadDocumentFile('archives', file);
      setForm((prev) => ({
        ...prev,
        fileUrl: uploaded.url,
        fileName: uploaded.fileName,
        fileType: uploaded.fileType,
      }));
      showToast('Dokumen arsip berhasil diunggah.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunggah arsip.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      const payload = {
        judul: cleanStr(form.judul, 200),
        kategori: cleanStr(form.kategori, 60),
        tahun: cleanStr(form.tahun, 10),
        nomorDokumen: cleanStr(form.nomorDokumen, 80),
        keterangan: cleanStr(form.keterangan, 500),
        fileUrl: cleanStr(form.fileUrl, 500),
        fileName: cleanStr(form.fileName, 160),
        fileType: cleanStr(form.fileType, 40),
        accessLevel: form.accessLevel,
        status: 'AKTIF' as const,
      };
      const id = await createDocument('archives', payload);
      await logActivity(profile, 'UNGGAH_ARSIP', 'archives', `Mengunggah arsip ${payload.judul} (${payload.accessLevel})`, id);
      showToast('Arsip digital berhasil disimpan.');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan arsip.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !profile) return;
    setSaving(true);
    try {
      await deleteDocument('archives', deleteTarget.id);
      await logActivity(profile, 'HAPUS_ARSIP', 'archives', `Menghapus arsip ${deleteTarget.judul}`, deleteTarget.id);
      showToast('Arsip berhasil dihapus.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus arsip.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0F294A]">Arsip Digital Sekolah</h2>
            <p className="text-xs text-slate-500">
              Penyimpanan dokumen PDF, JPG, dan PNG dengan pembatasan hak akses berbasis peran.
            </p>
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setForm({
                  judul: '',
                  kategori: 'Surat Keputusan',
                  tahun: String(new Date().getFullYear()),
                  nomorDokumen: '',
                  keterangan: '',
                  fileUrl: '',
                  fileName: '',
                  fileType: '',
                  accessLevel: 'SEMUA_STAF',
                });
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] min-h-[40px]"
            >
              <Plus className="w-4 h-4" />
              <span>Unggah Arsip Baru</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari judul, nomor dokumen..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg min-h-[40px]"
            />
          </div>
          <select
            value={filterKategori}
            onChange={(e) => setFilterKategori(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[40px]"
          >
            <option value="ALL">Semua Kategori</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            value={filterTahun}
            onChange={(e) => setFilterTahun(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[40px]"
          >
            <option value="ALL">Semua Tahun</option>
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        {loading ? (
          <LoadingTableSkeleton />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="Belum Ada Arsip Digital"
            description="Unggah dokumen PDF, JPG, atau PNG agar tersimpan rapi dan mudah dicari."
            actionLabel={canCreate ? 'Unggah Arsip' : undefined}
            onAction={canCreate ? () => setModalOpen(true) : undefined}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-3">Judul Dokumen</th>
                    <th className="py-3 px-3">Kategori & Tahun</th>
                    <th className="py-3 px-3">Hak Akses</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginated.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-900">{item.judul}</div>
                        <div className="text-xs font-mono text-slate-500">{item.nomorDokumen || item.fileName || '-'}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-700">
                        <div>{item.kategori}</div>
                        <div className="text-xs tabular-nums text-slate-500">{item.tahun}</div>
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700">
                          <Lock className="w-3.5 h-3.5 text-slate-400" />
                          {item.accessLevel.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-3"><StatusLabel value={item.status} /></td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setPreviewItem(item)}
                            className="p-2 text-slate-600 hover:text-[#0284C7] rounded-lg hover:bg-slate-100"
                            title="Pratinjau"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {(() => {
                            const safeFileUrl = sanitizeExternalUrl(item.fileUrl);
                            return safeFileUrl ? (
                              <a
                                href={safeFileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                download={item.fileName || 'dokumen'}
                                className="p-2 text-slate-600 hover:text-emerald-700 rounded-lg hover:bg-slate-100"
                                title="Unduh Dokumen"
                              >
                                <Download className="w-4 h-4" />
                              </a>
                            ) : null;
                          })()}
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

      <Modal open={modalOpen} title="Unggah Arsip Digital" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Judul Dokumen *</label>
              <input
                required
                value={form.judul}
                onChange={(e) => setForm({ ...form, judul: e.target.value })}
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
                <option value="Surat Keputusan">Surat Keputusan</option>
                <option value="Surat Masuk">Surat Masuk</option>
                <option value="Surat Keluar">Surat Keluar</option>
                <option value="Kepegawaian">Kepegawaian</option>
                <option value="Kesiswaan">Kesiswaan</option>
                <option value="Keuangan">Keuangan</option>
                <option value="Akreditasi">Akreditasi</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Arsip *</label>
              <input
                required
                value={form.tahun}
                onChange={(e) => setForm({ ...form, tahun: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Dokumen</label>
              <input
                value={form.nomorDokumen}
                onChange={(e) => setForm({ ...form, nomorDokumen: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Hak Akses Dokumen *</label>
              <select
                value={form.accessLevel}
                onChange={(e) => setForm({ ...form, accessLevel: e.target.value as ArchiveItem['accessLevel'] })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="SEMUA_STAF">Semua Petugas Aktif</option>
                <option value="PIMPINAN_TU">Khusus Pimpinan & Kepala TU</option>
                <option value="TERBATAS">Terbatas (Pemilik & Pimpinan)</option>
              </select>
            </div>
            <div className="sm:col-span-2 space-y-2">
              <label className="block text-xs font-semibold text-slate-700">Unggah Berkas (PDF / JPG / PNG)</label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                  <Upload className="w-4 h-4 text-[#0284C7]" />
                  <span>{uploading ? 'Mengunggah...' : 'Pilih File'}</span>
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">Keterangan</label>
              <textarea
                rows={2}
                value={form.keterangan}
                onChange={(e) => setForm({ ...form, keterangan: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">
              Batal
            </button>
            <button type="submit" disabled={saving || uploading} className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg">
              {saving ? 'Menyimpan...' : 'Simpan Arsip'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(previewItem)} title={previewItem?.judul || 'Pratinjau Arsip'} onClose={() => setPreviewItem(null)} maxWidth="max-w-3xl">
        {previewItem && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <span>Kategori: <strong className="text-slate-800">{previewItem.kategori}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Tahun: <strong className="text-slate-800">{previewItem.tahun}</strong></span>
              <span aria-hidden="true">·</span>
              <span>Akses: <strong className="text-slate-800">{previewItem.accessLevel.replace(/_/g, ' ')}</strong></span>
            </div>
            {previewItem.keterangan && <p className="text-slate-700">{previewItem.keterangan}</p>}
            {(() => {
              const safePreviewUrl = sanitizeExternalUrl(previewItem.fileUrl);
              if (!safePreviewUrl) {
                return (
                  <p className="text-xs text-slate-500 italic">Tidak ada lampiran file eksternal yang valid untuk entri arsip ini.</p>
                );
              }
              return previewItem.fileType?.startsWith('image/') ? (
                <img
                  src={safePreviewUrl}
                  alt={previewItem.judul}
                  referrerPolicy="no-referrer"
                  className="max-h-[460px] w-full object-contain rounded-lg border border-slate-200"
                />
              ) : (
                <div className="p-4 border border-slate-200 rounded-lg bg-slate-50 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-700">{previewItem.fileName || 'Berkas Dokumen'}</span>
                  <a
                    href={safePreviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0F294A] rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Buka / Unduh
                  </a>
                </div>
              );
            })()}
          </div>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        itemName={deleteTarget?.judul || ''}
        loading={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
};
