import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Edit2, FileSpreadsheet, FileText, Plus, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  cleanStr,
  createDocument,
  deleteDocument,
  listCollection,
  logActivity,
  updateDocument,
} from '../services/firestoreService';
import { canCreateOrEditModule, canDeleteInModule, InventoryItem } from '../types';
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

const PAGE_SIZE = 10;

export const InventoryModule: React.FC = () => {
  const { profile, schoolSetting } = useAuth();
  const { showToast } = useToast();

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterKondisi, setFilterKondisi] = useState('ALL');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InventoryItem | null>(null);

  const [form, setForm] = useState({
    kodeBarang: '',
    namaBarang: '',
    kategori: 'Elektronik & TIK',
    jumlah: 1,
    satuan: 'Unit',
    tahunPengadaan: String(new Date().getFullYear()),
    sumberPengadaan: 'Dana BOS',
    kondisi: 'BAIK' as InventoryItem['kondisi'],
    lokasi: 'Ruang Tata Usaha',
    penanggungJawab: '',
    riwayatPemeliharaan: '',
    status: 'AKTIF' as InventoryItem['status'],
  });

  const canEdit = canCreateOrEditModule(profile, 'inventory');
  const canDelete = canDeleteInModule(profile, 'inventory');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listCollection<InventoryItem>('inventory', [], 400);
      list.sort((a, b) => a.kodeBarang.localeCompare(b.kodeBarang));
      setItems(list);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat inventaris.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return items.filter((item) => {
      const matchSearch =
        !q ||
        item.kodeBarang.toLowerCase().includes(q) ||
        item.namaBarang.toLowerCase().includes(q) ||
        item.lokasi.toLowerCase().includes(q) ||
        item.penanggungJawab.toLowerCase().includes(q);
      const matchKondisi = filterKondisi === 'ALL' || item.kondisi === filterKondisi;
      return matchSearch && matchKondisi;
    });
  }, [items, searchTerm, filterKondisi]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openAdd = () => {
    setEditingId(null);
    setForm({
      kodeBarang: '',
      namaBarang: '',
      kategori: 'Elektronik & TIK',
      jumlah: 1,
      satuan: 'Unit',
      tahunPengadaan: String(new Date().getFullYear()),
      sumberPengadaan: 'Dana BOS',
      kondisi: 'BAIK',
      lokasi: 'Ruang Tata Usaha',
      penanggungJawab: profile?.displayName || '',
      riwayatPemeliharaan: '',
      status: 'AKTIF',
    });
    setModalOpen(true);
  };

  const openEdit = (item: InventoryItem) => {
    setEditingId(item.id);
    setForm({
      kodeBarang: item.kodeBarang,
      namaBarang: item.namaBarang,
      kategori: item.kategori,
      jumlah: item.jumlah,
      satuan: item.satuan || 'Unit',
      tahunPengadaan: item.tahunPengadaan,
      sumberPengadaan: item.sumberPengadaan,
      kondisi: item.kondisi,
      lokasi: item.lokasi,
      penanggungJawab: item.penanggungJawab,
      riwayatPemeliharaan: item.riwayatPemeliharaan || '',
      status: item.status,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      const payload = {
        kodeBarang: cleanStr(form.kodeBarang, 50),
        namaBarang: cleanStr(form.namaBarang, 150),
        kategori: cleanStr(form.kategori, 60),
        jumlah: Math.max(0, Number(form.jumlah) || 0),
        satuan: cleanStr(form.satuan, 30),
        tahunPengadaan: cleanStr(form.tahunPengadaan, 10),
        sumberPengadaan: cleanStr(form.sumberPengadaan, 100),
        kondisi: form.kondisi,
        lokasi: cleanStr(form.lokasi, 120),
        penanggungJawab: cleanStr(form.penanggungJawab, 120),
        riwayatPemeliharaan: cleanStr(form.riwayatPemeliharaan, 1500),
        status: form.status,
      };
      if (editingId) {
        await updateDocument('inventory', editingId, payload);
        await logActivity(profile, 'UBAH_INVENTARIS', 'inventory', `Memperbarui barang ${payload.kodeBarang} - ${payload.namaBarang}`, editingId);
        showToast('Data inventaris berhasil diperbarui.');
      } else {
        const id = await createDocument('inventory', payload);
        await logActivity(profile, 'TAMBAH_INVENTARIS', 'inventory', `Menambahkan barang ${payload.kodeBarang} - ${payload.namaBarang}`, id);
        showToast('Barang inventaris berhasil ditambahkan.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan inventaris.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !profile) return;
    setSaving(true);
    try {
      await deleteDocument('inventory', deleteTarget.id);
      await logActivity(profile, 'HAPUS_INVENTARIS', 'inventory', `Menghapus barang ${deleteTarget.kodeBarang}`, deleteTarget.id);
      showToast('Barang inventaris berhasil dihapus.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus barang.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    const rows = filtered.map((i, idx) => ({
      No: idx + 1,
      'Kode Barang': i.kodeBarang,
      'Nama Barang': i.namaBarang,
      Kategori: i.kategori,
      Jumlah: `${i.jumlah} ${i.satuan || ''}`,
      'Tahun Pengadaan': i.tahunPengadaan,
      Sumber: i.sumberPengadaan,
      Kondisi: i.kondisi,
      Lokasi: i.lokasi,
      'Penanggung Jawab': i.penanggungJawab,
      Status: i.status,
    }));
    exportTableToExcel(rows, 'Inventaris', 'Inventaris_SMPN4_Lahomi');
  };

  const handleExportPDF = () => {
    const cols = ['No', 'Kode', 'Nama Barang', 'Jml', 'Tahun', 'Sumber', 'Kondisi', 'Lokasi', 'PJ'];
    const rows = filtered.map((i, idx) => [
      idx + 1,
      i.kodeBarang,
      i.namaBarang,
      `${i.jumlah} ${i.satuan || ''}`,
      i.tahunPengadaan,
      i.sumberPengadaan,
      i.kondisi.replace(/_/g, ' '),
      i.lokasi,
      i.penanggungJawab,
    ]);
    exportTableToPDF('Laporan Inventaris Barang Sekolah', `Total ${filtered.length} jenis barang`, cols, rows, schoolSetting, 'Laporan_Inventaris_SMPN4_Lahomi');
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0F294A]">Inventaris & Sarana Prasarana Sekolah</h2>
            <p className="text-xs text-slate-500">
              Total tercatat: <span className="font-semibold tabular-nums">{items.length}</span> aset · Baik:{' '}
              <span className="font-semibold tabular-nums">{items.filter((i) => i.kondisi === 'BAIK').length}</span>
            </p>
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
              <button type="button" onClick={openAdd} className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] min-h-[40px]">
                <Plus className="w-4 h-4" />
                <span>Tambah Barang</span>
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
              placeholder="Cari kode barang, nama barang, lokasi..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg min-h-[40px]"
            />
          </div>
          <select
            value={filterKondisi}
            onChange={(e) => setFilterKondisi(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[40px]"
          >
            <option value="ALL">Semua Kondisi Barang</option>
            <option value="BAIK">BAIK</option>
            <option value="RUSAK_RINGAN">RUSAK RINGAN</option>
            <option value="RUSAK_BERAT">RUSAK BERAT</option>
          </select>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        {loading ? (
          <LoadingTableSkeleton />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="Belum Ada Data Inventaris"
            description="Catat aset sarana prasarana sekolah beserta lokasi dan kondisi pemeliharaannya."
            actionLabel={canEdit ? 'Tambah Barang Pertama' : undefined}
            onAction={canEdit ? openAdd : undefined}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-3">Kode & Nama Barang</th>
                    <th className="py-3 px-3">Jumlah</th>
                    <th className="py-3 px-3">Pengadaan</th>
                    <th className="py-3 px-3">Lokasi & PJ</th>
                    <th className="py-3 px-3">Kondisi</th>
                    <th className="py-3 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginated.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-3">
                        <div className="font-mono text-xs text-[#0284C7]">{item.kodeBarang}</div>
                        <div className="font-medium text-slate-900">{item.namaBarang}</div>
                        <div className="text-xs text-slate-500">{item.kategori}</div>
                      </td>
                      <td className="py-3 px-3 tabular-nums font-medium">{item.jumlah} {item.satuan || 'Unit'}</td>
                      <td className="py-3 px-3 text-slate-700">
                        <div className="tabular-nums">{item.tahunPengadaan}</div>
                        <div className="text-xs text-slate-500">{item.sumberPengadaan}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-700">
                        <div>{item.lokasi}</div>
                        <div className="text-xs text-slate-500">PJ: {item.penanggungJawab}</div>
                      </td>
                      <td className="py-3 px-3"><StatusLabel value={item.kondisi} /></td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canEdit && (
                            <button type="button" onClick={() => openEdit(item)} className="p-2 text-slate-600 hover:text-[#0F294A] rounded-lg hover:bg-slate-100">
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}
                          {canDelete && (
                            <button type="button" onClick={() => setDeleteTarget(item)} className="p-2 text-slate-600 hover:text-rose-600 rounded-lg hover:bg-rose-50">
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

      <Modal open={modalOpen} title={editingId ? 'Ubah Data Inventaris' : 'Tambah Barang Inventaris'} onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kode Barang *</label>
              <input required value={form.kodeBarang} onChange={(e) => setForm({ ...form, kodeBarang: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori *</label>
              <select value={form.kategori} onChange={(e) => setForm({ ...form, kategori: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="Elektronik & TIK">Elektronik & TIK</option>
                <option value="Mebelair">Mebelair</option>
                <option value="Laboratorium">Laboratorium</option>
                <option value="Perpustakaan">Perpustakaan</option>
                <option value="Olahraga & Seni">Olahraga & Seni</option>
                <option value="Sarana Umum">Sarana Umum</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Barang *</label>
              <input required value={form.namaBarang} onChange={(e) => setForm({ ...form, namaBarang: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jumlah *</label>
              <input type="number" min={0} required value={form.jumlah} onChange={(e) => setForm({ ...form, jumlah: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Satuan</label>
              <input value={form.satuan} onChange={(e) => setForm({ ...form, satuan: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Pengadaan *</label>
              <input required value={form.tahunPengadaan} onChange={(e) => setForm({ ...form, tahunPengadaan: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Sumber Pengadaan *</label>
              <input required value={form.sumberPengadaan} onChange={(e) => setForm({ ...form, sumberPengadaan: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kondisi *</label>
              <select value={form.kondisi} onChange={(e) => setForm({ ...form, kondisi: e.target.value as InventoryItem['kondisi'] })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="BAIK">BAIK</option>
                <option value="RUSAK_RINGAN">RUSAK RINGAN</option>
                <option value="RUSAK_BERAT">RUSAK BERAT</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Lokasi Penyimpanan *</label>
              <input required value={form.lokasi} onChange={(e) => setForm({ ...form, lokasi: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Penanggung Jawab *</label>
              <input required value={form.penanggungJawab} onChange={(e) => setForm({ ...form, penanggungJawab: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Riwayat Pemeliharaan</label>
              <textarea rows={2} value={form.riwayatPemeliharaan} onChange={(e) => setForm({ ...form, riwayatPemeliharaan: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">Batal</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg">{saving ? 'Menyimpan...' : 'Simpan Barang'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDeleteModal open={Boolean(deleteTarget)} itemName={deleteTarget?.namaBarang || ''} loading={saving} onCancel={() => setDeleteTarget(null)} onConfirm={handleDelete} />
    </div>
  );
};
