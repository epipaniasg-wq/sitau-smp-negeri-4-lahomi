import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Edit2, ExternalLink, FileSpreadsheet, FileText, Plus, Search, Trash2, Upload } from 'lucide-react';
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
import { canCreateOrEditModule, canDeleteInModule, canViewModule, FinanceRecord } from '../types';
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

function formatRupiah(n: number): string {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n);
}

export const FinancesModule: React.FC = () => {
  const { profile, schoolSetting } = useAuth();
  const { showToast } = useToast();

  const [records, setRecords] = useState<FinanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterJenis, setFilterJenis] = useState('ALL');
  const [filterBulan, setFilterBulan] = useState('ALL');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FinanceRecord | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    jenis: 'PENGELUARAN' as FinanceRecord['jenis'],
    kategori: 'Operasional Sekolah',
    nomorBukti: '',
    tanggal: today,
    uraian: '',
    nominal: 0,
    fileUrl: '',
    fileName: '',
    status: 'TERCATAT' as FinanceRecord['status'],
  });

  const hasAccess = canViewModule(profile, 'finances');
  const canEdit = canCreateOrEditModule(profile, 'finances');
  const canDelete = canDeleteInModule(profile, 'finances');

  const loadData = useCallback(async () => {
    if (!hasAccess) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await listCollection<FinanceRecord>('finances', [], 500);
      list.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
      setRecords(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat data keuangan.', 'error');
    } finally {
      setLoading(false);
    }
  }, [hasAccess, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const months = useMemo(() => {
    return Array.from(new Set(records.map((r) => r.tanggal.slice(0, 7)))).sort().reverse();
  }, [records]);

  const filtered = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return records.filter((r) => {
      const matchSearch =
        !q ||
        r.nomorBukti.toLowerCase().includes(q) ||
        r.uraian.toLowerCase().includes(q) ||
        r.kategori.toLowerCase().includes(q);
      const matchJenis = filterJenis === 'ALL' || r.jenis === filterJenis;
      const matchBulan = filterBulan === 'ALL' || r.tanggal.startsWith(filterBulan);
      return matchSearch && matchJenis && matchBulan;
    });
  }, [records, searchTerm, filterJenis, filterBulan]);

  const summary = useMemo(() => {
    const pemasukan = filtered.filter((r) => r.jenis === 'PEMASUKAN').reduce((a, b) => a + b.nominal, 0);
    const pengeluaran = filtered.filter((r) => r.jenis === 'PENGELUARAN').reduce((a, b) => a + b.nominal, 0);
    return { pemasukan, pengeluaran, saldo: pemasukan - pengeluaran };
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  if (!hasAccess) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <h2 className="text-base font-bold text-rose-700 mb-1">Akses Keuangan Dibatasi</h2>
        <p className="text-sm text-slate-600">
          Modul keuangan hanya dapat diakses oleh Kepala Sekolah, Kepala TU, Super Admin, atau Staf TU yang diberi izin khusus.
        </p>
      </div>
    );
  }

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadDocumentFile('finances', file);
      setForm((prev) => ({ ...prev, fileUrl: uploaded.url, fileName: uploaded.fileName }));
      showToast('Bukti transaksi berhasil diunggah.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunggah bukti.', 'error');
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
        jenis: form.jenis,
        kategori: cleanStr(form.kategori, 80),
        nomorBukti: cleanStr(form.nomorBukti, 60),
        tanggal: cleanStr(form.tanggal, 20),
        uraian: cleanStr(form.uraian, 300),
        nominal: Math.max(0, Number(form.nominal) || 0),
        fileUrl: cleanStr(form.fileUrl, 500),
        fileName: cleanStr(form.fileName, 160),
        status: form.status,
      };
      if (editingId) {
        await updateDocument('finances', editingId, payload);
        await logActivity(profile, 'UBAH_KEUANGAN', 'finances', `Memperbarui transaksi ${payload.nomorBukti}`, editingId);
        showToast('Transaksi keuangan diperbarui.');
      } else {
        const id = await createDocument('finances', payload);
        await logActivity(profile, 'TAMBAH_KEUANGAN', 'finances', `Mencatat ${payload.jenis} ${payload.nomorBukti} sebesar ${formatRupiah(payload.nominal)}`, id);
        showToast('Transaksi keuangan dicatat.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan transaksi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !profile) return;
    setSaving(true);
    try {
      await deleteDocument('finances', deleteTarget.id);
      await logActivity(profile, 'HAPUS_KEUANGAN', 'finances', `Menghapus transaksi ${deleteTarget.nomorBukti}`, deleteTarget.id);
      showToast('Transaksi keuangan dihapus.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus transaksi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    const rows = filtered.map((r, idx) => ({
      No: idx + 1,
      Tanggal: r.tanggal,
      'Nomor Bukti': r.nomorBukti,
      Jenis: r.jenis,
      Kategori: r.kategori,
      Uraian: r.uraian,
      Nominal: r.nominal,
      Status: r.status,
    }));
    exportTableToExcel(rows, 'Keuangan', 'Laporan_Keuangan_SMPN4_Lahomi');
  };

  const handleExportPDF = () => {
    const cols = ['No', 'Tanggal', 'No. Bukti', 'Jenis', 'Kategori', 'Uraian', 'Nominal (Rp)', 'Status'];
    const rows = filtered.map((r, idx) => [
      idx + 1,
      r.tanggal,
      r.nomorBukti,
      r.jenis,
      r.kategori,
      r.uraian,
      formatRupiah(r.nominal),
      r.status,
    ]);
    exportTableToPDF(
      'Laporan Keuangan Sekolah',
      `Pemasukan: ${formatRupiah(summary.pemasukan)} | Pengeluaran: ${formatRupiah(summary.pengeluaran)} | Saldo: ${formatRupiah(summary.saldo)}`,
      cols,
      rows,
      schoolSetting,
      'Laporan_Keuangan_SMPN4_Lahomi'
    );
  };

  return (
    <div className="space-y-5">
      {/* Rekap Ringkas */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Pemasukan</p>
          <p className="text-xl font-bold text-emerald-700 tabular-nums mt-1">{formatRupiah(summary.pemasukan)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Pengeluaran</p>
          <p className="text-xl font-bold text-rose-700 tabular-nums mt-1">{formatRupiah(summary.pengeluaran)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Saldo Periode Terpilih</p>
          <p className="text-xl font-bold text-[#0F294A] tabular-nums mt-1">{formatRupiah(summary.saldo)}</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0F294A]">Buku Kas & Transaksi Keuangan</h2>
            <p className="text-xs text-slate-500">Akses terproteksi sesuai kewenangan bendahara dan pimpinan sekolah.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleExportExcel} className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 min-h-[40px]">
              <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
              <span>Ekspor Excel</span>
            </button>
            <button type="button" onClick={handleExportPDF} className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 min-h-[40px]">
              <FileText className="w-4 h-4 text-rose-700" />
              <span>Cetak PDF</span>
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setForm({
                    jenis: 'PENGELUARAN',
                    kategori: 'Operasional Sekolah',
                    nomorBukti: '',
                    tanggal: today,
                    uraian: '',
                    nominal: 0,
                    fileUrl: '',
                    fileName: '',
                    status: 'TERCATAT',
                  });
                  setModalOpen(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] min-h-[40px]"
              >
                <Plus className="w-4 h-4" />
                <span>Catat Transaksi</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari nomor bukti, uraian..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg min-h-[40px]"
            />
          </div>
          <select value={filterJenis} onChange={(e) => setFilterJenis(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[40px]">
            <option value="ALL">Semua Jenis Transaksi</option>
            <option value="PEMASUKAN">PEMASUKAN</option>
            <option value="PENGELUARAN">PENGELUARAN</option>
          </select>
          <select value={filterBulan} onChange={(e) => setFilterBulan(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[40px]">
            <option value="ALL">Semua Bulan (Rekap Tahunan)</option>
            {months.map((m) => (
              <option key={m} value={m}>Bulan {m}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        {loading ? (
          <LoadingTableSkeleton />
        ) : filtered.length === 0 ? (
          <EmptyState title="Belum Ada Transaksi Keuangan" description="Catat pemasukan dan pengeluaran sekolah lengkap dengan nomor bukti." actionLabel={canEdit ? 'Catat Transaksi' : undefined} onAction={canEdit ? () => setModalOpen(true) : undefined} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-3">Tanggal & No. Bukti</th>
                    <th className="py-3 px-3">Jenis & Kategori</th>
                    <th className="py-3 px-3">Uraian</th>
                    <th className="py-3 px-3 text-right">Nominal</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginated.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-3 font-mono text-xs tabular-nums">
                        <div className="font-semibold text-slate-900">{r.tanggal}</div>
                        <div className="text-slate-500">{r.nomorBukti}</div>
                      </td>
                      <td className="py-3 px-3">
                        <StatusLabel value={r.jenis} />
                        <div className="text-xs text-slate-500">{r.kategori}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-900">
                        <div>{r.uraian}</div>
                        {(() => {
                          const safeUrl = sanitizeExternalUrl(r.fileUrl);
                          return safeUrl ? (
                            <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-[#0284C7] hover:underline mt-0.5">
                              <ExternalLink className="w-3 h-3" /> Bukti ({r.fileName || 'Lampiran'})
                            </a>
                          ) : null;
                        })()}
                      </td>
                      <td className={`py-3 px-3 text-right font-mono tabular-nums font-semibold ${r.jenis === 'PEMASUKAN' ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {formatRupiah(r.nominal)}
                      </td>
                      <td className="py-3 px-3"><StatusLabel value={r.status} /></td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(r.id);
                                setForm({
                                  jenis: r.jenis,
                                  kategori: r.kategori,
                                  nomorBukti: r.nomorBukti,
                                  tanggal: r.tanggal,
                                  uraian: r.uraian,
                                  nominal: r.nominal,
                                  fileUrl: r.fileUrl || '',
                                  fileName: r.fileName || '',
                                  status: r.status,
                                });
                                setModalOpen(true);
                              }}
                              className="p-2 text-slate-600 hover:text-[#0F294A] rounded-lg hover:bg-slate-100"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button type="button" onClick={() => setDeleteTarget(r)} className="p-2 text-slate-600 hover:text-rose-600 rounded-lg hover:bg-rose-50">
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

      <Modal open={modalOpen} title={editingId ? 'Ubah Transaksi Keuangan' : 'Catat Transaksi Keuangan'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Transaksi *</label>
              <select value={form.jenis} onChange={(e) => setForm({ ...form, jenis: e.target.value as FinanceRecord['jenis'] })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="PEMASUKAN">PEMASUKAN</option>
                <option value="PENGELUARAN">PENGELUARAN</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori *</label>
              <input required value={form.kategori} onChange={(e) => setForm({ ...form, kategori: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" placeholder="BOS Reguler / ATK / Pemeliharaan" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Bukti / Kwitansi *</label>
              <input required value={form.nomorBukti} onChange={(e) => setForm({ ...form, nomorBukti: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Transaksi *</label>
              <input type="date" required value={form.tanggal} onChange={(e) => setForm({ ...form, tanggal: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nominal (Rp) *</label>
              <input type="number" min={0} required value={form.nominal} onChange={(e) => setForm({ ...form, nominal: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status Verifikasi</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as FinanceRecord['status'] })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="TERCATAT">TERCATAT</option>
                <option value="TERVERIFIKASI">TERVERIFIKASI</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Uraian Transaksi *</label>
              <textarea required rows={2} value={form.uraian} onChange={(e) => setForm({ ...form, uraian: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div className="sm:col-span-2 space-y-2">
              <label className="block text-xs font-semibold text-slate-700">Upload Bukti Pembayaran (PDF/Foto)</label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                  <Upload className="w-4 h-4 text-[#0284C7]" />
                  <span>{uploading ? 'Mengunggah...' : 'Unggah Bukti'}</span>
                  <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={handleUpload} className="hidden" disabled={uploading} />
                </label>
                {form.fileName && <span className="text-xs text-emerald-700 font-medium">{form.fileName}</span>}
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">Batal</button>
            <button type="submit" disabled={saving || uploading} className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg">{saving ? 'Menyimpan...' : 'Simpan Transaksi'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDeleteModal open={Boolean(deleteTarget)} itemName={deleteTarget?.nomorBukti || ''} loading={saving} onCancel={() => setDeleteTarget(null)} onConfirm={handleDelete} />
    </div>
  );
};
