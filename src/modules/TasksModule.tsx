import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle, ExternalLink, Plus, Search, Send, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { uploadDocumentFile } from '../firebase';
import {
  cleanStr,
  createDocument,
  deleteDocument,
  listCollection,
  logActivity,
  sendNotification,
  updateDocument,
} from '../services/firestoreService';
import { canCreateOrEditModule, canDeleteInModule, TaskItem, UserProfile } from '../types';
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

export const TasksModule: React.FC = () => {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [submitModal, setSubmitModal] = useState<TaskItem | null>(null);
  const [reviewModal, setReviewModal] = useState<TaskItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskItem | null>(null);

  const [form, setForm] = useState({
    judul: '',
    instruksi: '',
    assigneeUid: '',
    tenggatWaktu: new Date().toISOString().slice(0, 10),
    prioritas: 'SEDANG' as TaskItem['prioritas'],
  });

  const [submitForm, setSubmitForm] = useState({
    resultNote: '',
    resultFileUrl: '',
    resultFileName: '',
    status: 'MENUNGGU_PEMERIKSAAN' as 'DIKERJAKAN' | 'MENUNGGU_PEMERIKSAAN',
  });

  const [reviewForm, setReviewForm] = useState({
    status: 'SELESAI' as 'SELESAI' | 'REVISI',
    reviewNote: '',
  });

  const canCreate = canCreateOrEditModule(profile, 'tasks');
  const canDelete = canDeleteInModule(profile, 'tasks');
  const canReview = profile && ['SUPER_ADMIN', 'KEPALA_TU', 'KEPALA_SEKOLAH'].includes(profile.role);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const taskList = await listCollection<TaskItem>('tasks', [], 300);
      taskList.sort((a, b) => a.tenggatWaktu.localeCompare(b.tenggatWaktu));
      setTasks(taskList);

      if (canCreate) {
        const usrList = await listCollection<UserProfile>('users', [], 100);
        setUsers(usrList.filter((u) => u.isActive));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat tugas TU.', 'error');
    } finally {
      setLoading(false);
    }
  }, [canCreate, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return tasks.filter((t) => {
      const matchSearch =
        !q ||
        t.judul.toLowerCase().includes(q) ||
        t.assigneeNama.toLowerCase().includes(q) ||
        t.instruksi.toLowerCase().includes(q);
      const matchStatus = filterStatus === 'ALL' || t.status === filterStatus;
      return matchSearch && matchStatus;
    });
  }, [tasks, searchTerm, filterStatus]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const assignee = users.find((u) => u.uid === form.assigneeUid) || profile;
    setSaving(true);
    try {
      const payload = {
        judul: cleanStr(form.judul, 160),
        instruksi: cleanStr(form.instruksi, 1500),
        assigneeUid: assignee.uid,
        assigneeNama: cleanStr(assignee.displayName, 120),
        tenggatWaktu: cleanStr(form.tenggatWaktu, 20),
        prioritas: form.prioritas,
        resultNote: '',
        resultFileUrl: '',
        resultFileName: '',
        reviewNote: '',
        status: 'BARU' as const,
      };
      const id = await createDocument('tasks', payload);
      await sendNotification({
        judul: `Tugas TU Baru: ${payload.judul}`,
        pesan: `Batas waktu ${payload.tenggatWaktu} · ${payload.instruksi}`,
        kategori: 'TUGAS',
        targetRole: assignee.role,
        targetUid: assignee.uid,
      });
      await logActivity(profile, 'BUAT_TUGAS', 'tasks', `Memberikan tugas "${payload.judul}" kepada ${payload.assigneeNama}`, id);
      showToast('Tugas baru berhasil diberikan.');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat tugas.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadResult = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadDocumentFile('tasks', file);
      setSubmitForm((prev) => ({ ...prev, resultFileUrl: res.url, resultFileName: res.fileName }));
      showToast('Berkas hasil pekerjaan diunggah.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunggah hasil pekerjaan.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitModal || !profile) return;
    setSaving(true);
    try {
      await updateDocument('tasks', submitModal.id, {
        status: submitForm.status,
        resultNote: cleanStr(submitForm.resultNote, 1000),
        resultFileUrl: cleanStr(submitForm.resultFileUrl, 500),
        resultFileName: cleanStr(submitForm.resultFileName, 160),
      });
      await sendNotification({
        judul: `Laporan Tugas: ${submitModal.judul}`,
        pesan: `${profile.displayName} melaporkan progres (${submitForm.status.replace(/_/g, ' ')}).`,
        kategori: 'TUGAS',
        targetRole: 'KEPALA_TU',
      });
      await logActivity(profile, 'LAPOR_TUGAS', 'tasks', `Mengirim laporan tugas "${submitModal.judul}"`, submitModal.id);
      showToast('Laporan pekerjaan berhasil dikirim.');
      setSubmitModal(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengirim hasil pekerjaan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModal || !profile) return;
    setSaving(true);
    try {
      await updateDocument('tasks', reviewModal.id, {
        status: reviewForm.status,
        reviewNote: cleanStr(reviewForm.reviewNote, 500),
      });
      await sendNotification({
        judul: `Hasil Pemeriksaan Tugas: ${reviewModal.judul}`,
        pesan: `Status: ${reviewForm.status} · ${reviewForm.reviewNote}`,
        kategori: 'TUGAS',
        targetRole: 'STAF_TU',
        targetUid: reviewModal.assigneeUid,
      });
      await logActivity(profile, 'PERIKSA_TUGAS', 'tasks', `Memeriksa tugas "${reviewModal.judul}" -> ${reviewForm.status}`, reviewModal.id);
      showToast('Hasil pemeriksaan Kepala TU disimpan.');
      setReviewModal(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pemeriksaan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !profile) return;
    setSaving(true);
    try {
      await deleteDocument('tasks', deleteTarget.id);
      await logActivity(profile, 'HAPUS_TUGAS', 'tasks', `Menghapus tugas "${deleteTarget.judul}"`, deleteTarget.id);
      showToast('Tugas berhasil dihapus.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus tugas.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0F294A]">Manajemen Tugas Tata Usaha</h2>
            <p className="text-xs text-slate-500">Pembagian tugas staf, pelaporan hasil pekerjaan, dan pemeriksaan Kepala TU.</p>
          </div>
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setForm({
                  judul: '',
                  instruksi: '',
                  assigneeUid: users[0]?.uid || profile?.uid || '',
                  tenggatWaktu: new Date().toISOString().slice(0, 10),
                  prioritas: 'SEDANG',
                });
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] min-h-[40px]"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Tugas Baru</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input type="text" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Cari judul tugas, staf..." className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg min-h-[40px]" />
          </div>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[40px]">
            <option value="ALL">Semua Status Tugas</option>
            <option value="BARU">BARU</option>
            <option value="DIKERJAKAN">DIKERJAKAN</option>
            <option value="MENUNGGU_PEMERIKSAAN">MENUNGGU PEMERIKSAAN</option>
            <option value="REVISI">REVISI</option>
            <option value="SELESAI">SELESAI</option>
          </select>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
        {loading ? (
          <LoadingTableSkeleton />
        ) : filtered.length === 0 ? (
          <EmptyState title="Belum Ada Tugas TU" description="Kepala TU atau Kepala Sekolah dapat membuat penugasan untuk staf Tata Usaha." actionLabel={canCreate ? 'Buat Tugas Pertama' : undefined} onAction={canCreate ? () => setModalOpen(true) : undefined} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-3">Tugas & Instruksi</th>
                    <th className="py-3 px-3">Petugas & Tenggat</th>
                    <th className="py-3 px-3">Prioritas</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginated.map((t) => {
                    const isAssignee = profile?.uid === t.assigneeUid;
                    return (
                      <tr key={t.id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-900">{t.judul}</div>
                          <div className="text-xs text-slate-600 mt-0.5">{t.instruksi}</div>
                          {t.resultNote && (
                            <div className="text-xs text-emerald-700 mt-1">Laporan Staf: {t.resultNote}</div>
                          )}
                          {(() => {
                            const safeFileUrl = sanitizeExternalUrl(t.resultFileUrl);
                            return safeFileUrl ? (
                              <a href={safeFileUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-[#0284C7] hover:underline mt-0.5">
                                <ExternalLink className="w-3 h-3" /> {t.resultFileName || 'Berkas Hasil'}
                              </a>
                            ) : null;
                          })()}
                          {t.reviewNote && (
                            <div className="text-xs text-amber-700 mt-0.5">Catatan Pemeriksa: {t.reviewNote}</div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-900">{t.assigneeNama}</div>
                          <div className="text-xs tabular-nums text-slate-500">Batas: {t.tenggatWaktu}</div>
                        </td>
                        <td className="py-3 px-3"><StatusLabel value={t.prioritas} /></td>
                        <td className="py-3 px-3"><StatusLabel value={t.status} /></td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {(isAssignee || canReview) && t.status !== 'SELESAI' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSubmitModal(t);
                                  setSubmitForm({
                                    resultNote: t.resultNote || '',
                                    resultFileUrl: t.resultFileUrl || '',
                                    resultFileName: t.resultFileName || '',
                                    status: 'MENUNGGU_PEMERIKSAAN',
                                  });
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0284C7] hover:bg-sky-50 rounded-lg"
                              >
                                <Send className="w-3.5 h-3.5" />
                                Kirim Hasil
                              </button>
                            )}
                            {canReview && t.status !== 'SELESAI' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewModal(t);
                                  setReviewForm({ status: 'SELESAI', reviewNote: t.reviewNote || '' });
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 rounded-lg"
                              >
                                <CheckCircle className="w-3.5 h-3.5" />
                                Periksa
                              </button>
                            )}
                            {canDelete && (
                              <button type="button" onClick={() => setDeleteTarget(t)} className="p-2 text-slate-600 hover:text-rose-600 rounded-lg hover:bg-rose-50">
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

      {/* Modal Buat Tugas */}
      <Modal open={modalOpen} title="Buat Tugas Staf Tata Usaha" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreateTask} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Judul Tugas *</label>
              <input required value={form.judul} onChange={(e) => setForm({ ...form, judul: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Ditugaskan Kepada *</label>
              <select required value={form.assigneeUid} onChange={(e) => setForm({ ...form, assigneeUid: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>{u.displayName} ({u.role})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Prioritas</label>
              <select value={form.prioritas} onChange={(e) => setForm({ ...form, prioritas: e.target.value as TaskItem['prioritas'] })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="RENDAH">RENDAH</option>
                <option value="SEDANG">SEDANG</option>
                <option value="TINGGI">TINGGI</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tenggat Waktu *</label>
              <input type="date" required value={form.tenggatWaktu} onChange={(e) => setForm({ ...form, tenggatWaktu: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Instruksi Detail *</label>
              <textarea required rows={3} value={form.instruksi} onChange={(e) => setForm({ ...form, instruksi: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">Batal</button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg">{saving ? 'Menyimpan...' : 'Kirim Tugas'}</button>
          </div>
        </form>
      </Modal>

      {/* Modal Kirim Hasil Pekerjaan */}
      <Modal open={Boolean(submitModal)} title="Kirim Laporan Hasil Pekerjaan" onClose={() => setSubmitModal(null)} maxWidth="max-w-lg">
        {submitModal && (
          <form onSubmit={handleSubmitResult} className="space-y-4">
            <p className="text-sm font-semibold text-slate-900">{submitModal.judul}</p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status Pengerjaan</label>
              <select value={submitForm.status} onChange={(e) => setSubmitForm({ ...submitForm, status: e.target.value as 'DIKERJAKAN' | 'MENUNGGU_PEMERIKSAAN' })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="DIKERJAKAN">Sedang Dikerjakan</option>
                <option value="MENUNGGU_PEMERIKSAAN">Selesai — Ajukan Pemeriksaan Kepala TU</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Catatan Hasil Pekerjaan *</label>
              <textarea required rows={3} value={submitForm.resultNote} onChange={(e) => setSubmitForm({ ...submitForm, resultNote: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">Unggah Berkas Hasil (PDF/JPG/PNG)</label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                  <Upload className="w-4 h-4 text-[#0284C7]" />
                  <span>{uploading ? 'Mengunggah...' : 'Pilih Berkas'}</span>
                  <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={handleUploadResult} className="hidden" disabled={uploading} />
                </label>
                {submitForm.resultFileName && <span className="text-xs text-emerald-700 font-medium">{submitForm.resultFileName}</span>}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSubmitModal(null)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">Batal</button>
              <button type="submit" disabled={saving || uploading} className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg">Kirim Laporan</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal Pemeriksaan Kepala TU */}
      <Modal open={Boolean(reviewModal)} title="Pemeriksaan Hasil Tugas" onClose={() => setReviewModal(null)} maxWidth="max-w-md">
        {reviewModal && (
          <form onSubmit={handleReviewSubmit} className="space-y-4">
            <p className="text-sm font-semibold text-slate-900">{reviewModal.judul}</p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Keputusan Pemeriksaan</label>
              <select value={reviewForm.status} onChange={(e) => setReviewForm({ ...reviewForm, status: e.target.value as 'SELESAI' | 'REVISI' })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="SELESAI">SELESAI (Diterima)</option>
                <option value="REVISI">REVISI (Perlu Perbaikan)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Catatan Kepala TU</label>
              <textarea rows={3} value={reviewForm.reviewNote} onChange={(e) => setReviewForm({ ...reviewForm, reviewNote: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReviewModal(null)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg">Batal</button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-semibold text-white bg-emerald-700 rounded-lg">Simpan Keputusan</button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDeleteModal open={Boolean(deleteTarget)} itemName={deleteTarget?.judul || ''} loading={saving} onCancel={() => setDeleteTarget(null)} onConfirm={handleDelete} />
    </div>
  );
};
