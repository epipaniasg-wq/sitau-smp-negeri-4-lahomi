import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ExternalLink, Plus, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  cleanStr,
  createDocument,
  deleteDocument,
  listCollection,
  logActivity,
  sendNotification,
  updateDocument,
} from '../services/firestoreService';
import {
  canCreateOrEditModule,
  canDeleteInModule,
  Disposition,
  IncomingLetter,
  UserProfile,
} from '../types';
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

export const DispositionsModule: React.FC = () => {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [dispositions, setDispositions] = useState<Disposition[]>([]);
  const [incomingLetters, setIncomingLetters] = useState<IncomingLetter[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [followUpModal, setFollowUpModal] = useState<Disposition | null>(null);
  const [followUpNote, setFollowUpNote] = useState('');
  const [followUpStatus, setFollowUpStatus] = useState<Disposition['status']>('DIPROSES');
  const [deleteTarget, setDeleteTarget] = useState<Disposition | null>(null);

  const [form, setForm] = useState({
    incomingLetterId: '',
    instruksi: '',
    sifat: 'PENTING' as Disposition['sifat'],
    penerimaUid: '',
    penerimaNama: '',
    tenggatWaktu: new Date().toISOString().slice(0, 10),
  });

  const canCreate = canCreateOrEditModule(profile, 'dispositions');
  const canDelete = canDeleteInModule(profile, 'dispositions');
  const canFollowUp = Boolean(
    profile?.isActive && ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'KEPALA_TU', 'STAF_TU'].includes(profile.role)
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [dispList, incList] = await Promise.all([
        listCollection<Disposition>('dispositions', [], 300),
        listCollection<IncomingLetter>('incoming_letters', [], 300),
      ]);
      dispList.sort((a, b) => b.tenggatWaktu.localeCompare(a.tenggatWaktu));
      setDispositions(dispList);
      setIncomingLetters(incList);

      if (profile && ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'KEPALA_TU'].includes(profile.role)) {
        const usrList = await listCollection<UserProfile>('users', [], 100);
        setUsers(usrList.filter((u) => u.isActive));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat disposisi.', 'error');
    } finally {
      setLoading(false);
    }
  }, [profile, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return dispositions.filter((d) => {
      const matchSearch =
        !q ||
        d.nomorAgenda.toLowerCase().includes(q) ||
        d.perihalSurat.toLowerCase().includes(q) ||
        d.penerimaNama.toLowerCase().includes(q) ||
        d.instruksi.toLowerCase().includes(q);
      const matchStatus = filterStatus === 'ALL' || d.status === filterStatus;
      return matchSearch && matchStatus;
    });
  }, [dispositions, searchTerm, filterStatus]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const selectedIncoming = incomingLetters.find((l) => l.id === form.incomingLetterId);

  const handleCreateDisposition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !selectedIncoming) return;
    setSaving(true);
    try {
      const chosenUser = users.find((u) => u.uid === form.penerimaUid);
      const penerimaNama = chosenUser?.displayName || form.penerimaNama || 'Kepala Tata Usaha';
      const payload = {
        incomingLetterId: selectedIncoming.id,
        nomorAgenda: cleanStr(selectedIncoming.nomorAgenda, 50),
        perihalSurat: cleanStr(selectedIncoming.perihal, 250),
        instruksi: cleanStr(form.instruksi, 1000),
        sifat: form.sifat,
        penerimaUid: cleanStr(form.penerimaUid, 128),
        penerimaNama: cleanStr(penerimaNama, 120),
        tenggatWaktu: cleanStr(form.tenggatWaktu, 20),
        followUpNote: '',
        status: 'BARU' as const,
      };
      const id = await createDocument('dispositions', payload);
      await updateDocument('incoming_letters', selectedIncoming.id, {
        status: 'DIDISPOSISI',
        riwayatPenanganan: `${selectedIncoming.riwayatPenanganan || ''}\n[${new Date().toISOString().slice(0, 10)}] Disposisi ke ${penerimaNama}: ${payload.instruksi}`.slice(0, 1500),
      });
      await sendNotification({
        judul: `Disposisi Baru (${payload.nomorAgenda})`,
        pesan: `Instruksi (${payload.sifat}): ${payload.instruksi}`,
        kategori: 'DISPOSISI',
        targetRole: chosenUser?.role || 'KEPALA_TU',
        targetUid: chosenUser?.uid,
      });
      await logActivity(profile, 'BUAT_DISPOSISI', 'dispositions', `Disposisi surat ${payload.nomorAgenda} kepada ${penerimaNama}`, id);
      showToast('Disposisi berhasil diterbitkan dan dikirim.');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat disposisi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpModal || !profile || !canFollowUp) return;
    setSaving(true);
    try {
      await updateDocument('dispositions', followUpModal.id, {
        status: followUpStatus,
        followUpNote: cleanStr(followUpNote, 1000),
      });
      if (followUpStatus === 'SELESAI' && followUpModal.incomingLetterId) {
        await updateDocument('incoming_letters', followUpModal.incomingLetterId, {
          status: 'SELESAI',
        });
      }
      await logActivity(profile, 'TINDAK_LANJUT_DISPOSISI', 'dispositions', `Memperbarui disposisi ${followUpModal.nomorAgenda} ke ${followUpStatus}`, followUpModal.id);
      showToast('Tindak lanjut disposisi berhasil diperbarui.');
      setFollowUpModal(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui tindak lanjut.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !profile) return;
    setSaving(true);
    try {
      await deleteDocument('dispositions', deleteTarget.id);
      await logActivity(profile, 'HAPUS_DISPOSISI', 'dispositions', `Menghapus disposisi ${deleteTarget.nomorAgenda}`, deleteTarget.id);
      showToast('Disposisi berhasil dihapus.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus disposisi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0F294A]">Disposisi Kepala Sekolah</h2>
            <p className="text-xs text-slate-500">
              Pemberian instruksi tindak lanjut atas surat masuk beserta pemantauan tenggat waktu.
            </p>
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setForm({
                  incomingLetterId: incomingLetters[0]?.id || '',
                  instruksi: '',
                  sifat: 'PENTING',
                  penerimaUid: users[0]?.uid || '',
                  penerimaNama: users[0]?.displayName || 'Kepala Tata Usaha',
                  tenggatWaktu: new Date().toISOString().slice(0, 10),
                });
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] min-h-[40px]"
            >
              <Plus className="w-4 h-4" />
              <span>Terbitkan Disposisi</span>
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
              placeholder="Cari nomor agenda, perihal, penerima, atau instruksi..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg min-h-[40px]"
            />
          </div>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[40px]"
          >
            <option value="ALL">Semua Status Disposisi</option>
            <option value="BARU">BARU</option>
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
            title="Belum Ada Disposisi"
            description="Kepala Sekolah atau Kepala TU dapat menerbitkan disposisi dari daftar surat masuk."
            actionLabel={canCreate && incomingLetters.length > 0 ? 'Terbitkan Disposisi' : undefined}
            onAction={canCreate && incomingLetters.length > 0 ? () => setModalOpen(true) : undefined}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-3">Agenda & Perihal Surat</th>
                    <th className="py-3 px-3">Instruksi Pimpinan</th>
                    <th className="py-3 px-3">Penerima & Tenggat</th>
                    <th className="py-3 px-3">Sifat</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginated.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-3">
                        <div className="font-mono text-xs font-semibold text-[#0F294A]">{d.nomorAgenda}</div>
                        <div className="text-slate-800">{d.perihalSurat}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-slate-900">{d.instruksi}</div>
                        {d.followUpNote && (
                          <div className="text-xs text-slate-500 mt-0.5">Tindak lanjut: {d.followUpNote}</div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-900">{d.penerimaNama}</div>
                        <div className="text-xs tabular-nums text-slate-500">Batas: {d.tenggatWaktu}</div>
                      </td>
                      <td className="py-3 px-3"><StatusLabel value={d.sifat} /></td>
                      <td className="py-3 px-3"><StatusLabel value={d.status} /></td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canFollowUp && (
                            <button
                              type="button"
                              onClick={() => {
                                setFollowUpModal(d);
                                setFollowUpNote(d.followUpNote || '');
                                setFollowUpStatus(d.status);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0284C7] hover:bg-sky-50 rounded-lg"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Tindak Lanjut
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(d)}
                              className="p-2 text-slate-600 hover:text-rose-600 rounded-lg hover:bg-rose-50"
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

      {/* Create Disposition Modal */}
      <Modal open={modalOpen} title="Terbitkan Disposisi Surat Masuk" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreateDisposition} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Pilih Surat Masuk *</label>
            <select
              required
              value={form.incomingLetterId}
              onChange={(e) => setForm({ ...form, incomingLetterId: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">-- Pilih Surat Masuk --</option>
              {incomingLetters.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nomorAgenda} — {l.pengirim} ({l.perihal})
                </option>
              ))}
            </select>
            {(() => {
              const safeUrl = sanitizeExternalUrl(selectedIncoming?.fileUrl);
              return safeUrl ? (
                <a
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#0284C7] mt-1.5 hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Baca Lampiran Surat Masuk
                </a>
              ) : null;
            })()}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Penerima Disposisi *</label>
              {users.length > 0 ? (
                <select
                  value={form.penerimaUid}
                  onChange={(e) => {
                    const u = users.find((x) => x.uid === e.target.value);
                    setForm({ ...form, penerimaUid: e.target.value, penerimaNama: u?.displayName || '' });
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Pilih Petugas --</option>
                  {users.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} ({u.role})
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  required
                  value={form.penerimaNama}
                  onChange={(e) => setForm({ ...form, penerimaNama: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Sifat Disposisi *</label>
              <select
                value={form.sifat}
                onChange={(e) => setForm({ ...form, sifat: e.target.value as Disposition['sifat'] })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="BIASA">BIASA</option>
                <option value="PENTING">PENTING</option>
                <option value="SEGERA">SEGERA</option>
                <option value="RAHASIA">RAHASIA</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tenggat Waktu *</label>
              <input
                type="date"
                required
                value={form.tenggatWaktu}
                onChange={(e) => setForm({ ...form, tenggatWaktu: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Instruksi Kepala Sekolah *</label>
            <textarea
              required
              rows={3}
              value={form.instruksi}
              onChange={(e) => setForm({ ...form, instruksi: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              placeholder="Tuliskan arahan tindak lanjut..."
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || !form.incomingLetterId}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg disabled:opacity-50"
            >
              {saving ? 'Menyimpan...' : 'Kirim Disposisi'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Follow-up Modal */}
      <Modal open={Boolean(followUpModal)} title="Update Tindak Lanjut Disposisi" onClose={() => setFollowUpModal(null)} maxWidth="max-w-md">
        {followUpModal && (
          <form onSubmit={handleFollowUp} className="space-y-4">
            <div className="text-sm">
              <p className="font-mono text-xs text-slate-500">{followUpModal.nomorAgenda}</p>
              <p className="font-semibold text-slate-900">{followUpModal.instruksi}</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status Tindak Lanjut</label>
              <select
                value={followUpStatus}
                onChange={(e) => setFollowUpStatus(e.target.value as Disposition['status'])}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="BARU">BARU</option>
                <option value="DIPROSES">DIPROSES</option>
                <option value="SELESAI">SELESAI</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Catatan Tindak Lanjut</label>
              <textarea
                rows={3}
                value={followUpNote}
                onChange={(e) => setFollowUpNote(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Ringkasan hasil pelaksanaan instruksi..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setFollowUpModal(null)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">
                Batal
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg">
                Simpan Tindak Lanjut
              </button>
            </div>
          </form>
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
