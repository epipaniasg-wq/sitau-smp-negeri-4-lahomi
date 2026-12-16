import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Edit2, Plus, Trash2, Users } from 'lucide-react';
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
  SchoolClass,
  SchoolYear,
  Student,
  Teacher,
} from '../types';
import {
  ConfirmDeleteModal,
  EmptyState,
  LoadingTableSkeleton,
  Modal,
  StatusLabel,
  useToast,
} from '../components/ui/SharedUI';

export const ClassesModule: React.FC = () => {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [schoolYears, setSchoolYears] = useState<SchoolYear[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [filterTingkat, setFilterTingkat] = useState<string>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedClass, setSelectedClass] = useState<SchoolClass | null>(null);
  const [moveStudent, setMoveStudent] = useState<Student | null>(null);
  const [targetClassId, setTargetClassId] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<SchoolClass | null>(null);

  const [form, setForm] = useState({
    namaKelas: '',
    tingkat: 'VII' as 'VII' | 'VIII' | 'IX',
    rombel: 'A',
    schoolYearId: '',
    waliKelasId: '',
    kapasitas: 32,
    status: 'AKTIF' as 'AKTIF' | 'ARSIP',
  });

  const canEdit = canCreateOrEditModule(profile, 'classes');
  const canDelete = canDeleteInModule(profile, 'classes');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [clsList, stuList, tchList, yrList] = await Promise.all([
        listCollection<SchoolClass>('classes', [], 100),
        listCollection<Student>('students', [], 500),
        listCollection<Teacher>('teachers', [], 200),
        listCollection<SchoolYear>('school_years', [], 50),
      ]);
      clsList.sort((a, b) => a.namaKelas.localeCompare(b.namaKelas));
      setClasses(clsList);
      setStudents(stuList);
      setTeachers(tchList);
      setSchoolYears(yrList);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat data kelas.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredClasses = useMemo(() => {
    return classes.filter((c) => filterTingkat === 'ALL' || c.tingkat === filterTingkat);
  }, [classes, filterTingkat]);

  const openAdd = () => {
    const activeYr = schoolYears.find((y) => y.isActive) || schoolYears[0];
    setEditingId(null);
    setForm({
      namaKelas: 'VII-A',
      tingkat: 'VII',
      rombel: 'A',
      schoolYearId: activeYr?.id || 'ta_2026_2027_ganjil',
      waliKelasId: '',
      kapasitas: 32,
      status: 'AKTIF',
    });
    setModalOpen(true);
  };

  const openEdit = (c: SchoolClass) => {
    setEditingId(c.id);
    setForm({
      namaKelas: c.namaKelas,
      tingkat: c.tingkat,
      rombel: c.rombel,
      schoolYearId: c.schoolYearId,
      waliKelasId: c.waliKelasId || '',
      kapasitas: c.kapasitas || 32,
      status: c.status,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      const wali = teachers.find((t) => t.id === form.waliKelasId);
      const yr = schoolYears.find((y) => y.id === form.schoolYearId);
      const payload = {
        namaKelas: cleanStr(form.namaKelas, 40),
        tingkat: form.tingkat,
        rombel: cleanStr(form.rombel, 20),
        schoolYearId: cleanStr(form.schoolYearId, 128),
        schoolYearName: cleanStr(yr ? `${yr.nama} ${yr.semester}` : '2026/2027', 40),
        waliKelasId: cleanStr(form.waliKelasId, 128),
        waliKelasNama: cleanStr(wali?.nama || '', 120),
        kapasitas: Number(form.kapasitas) || 32,
        status: form.status,
      };
      if (editingId) {
        await updateDocument('classes', editingId, payload);
        await logActivity(profile, 'UBAH_KELAS', 'classes', `Memperbarui kelas ${payload.namaKelas}`, editingId);
        showToast('Data kelas berhasil diperbarui.');
      } else {
        const id = await createDocument('classes', payload);
        await logActivity(profile, 'TAMBAH_KELAS', 'classes', `Menambahkan kelas ${payload.namaKelas}`, id);
        showToast('Kelas baru berhasil dibuat.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan data kelas.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleMoveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveStudent || !targetClassId || !profile) return;
    const targetCls = classes.find((c) => c.id === targetClassId);
    if (!targetCls) return;
    setSaving(true);
    try {
      await updateDocument('students', moveStudent.id, {
        classId: targetCls.id,
        className: targetCls.namaKelas,
      });
      await logActivity(
        profile,
        'PINDAH_KELAS',
        'classes',
        `Memindahkan ${moveStudent.nama} ke kelas ${targetCls.namaKelas}`,
        moveStudent.id
      );
      showToast(`${moveStudent.nama} dipindahkan ke ${targetCls.namaKelas}.`);
      setMoveStudent(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memindahkan siswa.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !profile) return;
    setSaving(true);
    try {
      await deleteDocument('classes', deleteTarget.id);
      await logActivity(profile, 'HAPUS_KELAS', 'classes', `Menghapus kelas ${deleteTarget.namaKelas}`, deleteTarget.id);
      showToast('Kelas berhasil dihapus.');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus kelas.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const classMembers = useMemo(() => {
    if (!selectedClass) return [];
    return students.filter((s) => s.classId === selectedClass.id && s.status === 'AKTIF');
  }, [selectedClass, students]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#0F294A]">Rombongan Belajar (Kelas VII, VIII, IX)</h2>
          <p className="text-xs text-slate-500">Kelola wali kelas, anggota rombel, dan pemindahan kelas siswa.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {['ALL', 'VII', 'VIII', 'IX'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilterTingkat(t)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filterTingkat === t ? 'bg-white text-[#0F294A] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t === 'ALL' ? 'Semua' : `Kelas ${t}`}
              </button>
            ))}
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] whitespace-nowrap min-h-[40px]"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Kelas</span>
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <LoadingTableSkeleton />
        </div>
      ) : filteredClasses.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <EmptyState
            title="Belum Ada Data Kelas"
            description="Buat rombongan belajar untuk tingkat VII, VIII, dan IX beserta wali kelasnya."
            actionLabel={canEdit ? 'Buat Kelas Pertama' : undefined}
            onAction={canEdit ? openAdd : undefined}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredClasses.map((c) => {
            const count = students.filter((s) => s.classId === c.id && s.status === 'AKTIF').length;
            return (
              <div key={c.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <h3 className="text-lg font-bold text-[#0F294A]">{c.namaKelas}</h3>
                    <StatusLabel value={c.status} />
                  </div>
                  <p className="text-xs text-slate-500">
                    Tingkat {c.tingkat} · Rombel {c.rombel} · {c.schoolYearName || 'TA Aktif'}
                  </p>
                  <div className="mt-4 pt-3 border-t border-slate-100 space-y-1.5 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Wali Kelas</span>
                      <span className="font-medium text-slate-900">{c.waliKelasNama || 'Belum dipilih'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Jumlah Siswa</span>
                      <span className="font-semibold tabular-nums text-[#0284C7]">
                        {count} / {c.kapasitas || 32}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setSelectedClass(c)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F294A] bg-sky-50 hover:bg-sky-100 rounded-lg transition-colors"
                  >
                    <Users className="w-3.5 h-3.5" />
                    Daftar Siswa
                  </button>
                  <div className="flex items-center gap-1">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        className="p-2 text-slate-600 hover:text-[#0F294A] rounded-lg hover:bg-slate-100"
                        title="Edit Kelas"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(c)}
                        className="p-2 text-slate-600 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                        title="Hapus Kelas"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Tambah/Edit Kelas */}
      <Modal
        open={modalOpen}
        title={editingId ? 'Ubah Data Kelas' : 'Tambah Kelas Baru'}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tingkat *</label>
              <select
                value={form.tingkat}
                onChange={(e) => setForm({ ...form, tingkat: e.target.value as 'VII' | 'VIII' | 'IX' })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="VII">VII</option>
                <option value="VIII">VIII</option>
                <option value="IX">IX</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Rombel *</label>
              <input
                required
                value={form.rombel}
                onChange={(e) => setForm({ ...form, rombel: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="A, B, C..."
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Kelas *</label>
              <input
                required
                value={form.namaKelas}
                onChange={(e) => setForm({ ...form, namaKelas: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Contoh: VII-A"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kapasitas</label>
              <input
                type="number"
                min={1}
                max={100}
                value={form.kapasitas}
                onChange={(e) => setForm({ ...form, kapasitas: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Wali Kelas</label>
              <select
                value={form.waliKelasId}
                onChange={(e) => setForm({ ...form, waliKelasId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Pilih Guru Wali Kelas --</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nama}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Pelajaran</label>
              <select
                value={form.schoolYearId}
                onChange={(e) => setForm({ ...form, schoolYearId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {schoolYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.nama} - {y.semester}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as 'AKTIF' | 'ARSIP' })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="AKTIF">AKTIF</option>
                <option value="ARSIP">ARSIP</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium border border-slate-300 rounded-lg"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg"
            >
              {saving ? 'Menyimpan...' : 'Simpan Kelas'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Anggota Kelas & Pemindahan Siswa */}
      <Modal
        open={Boolean(selectedClass)}
        title={`Daftar Siswa Kelas ${selectedClass?.namaKelas || ''}`}
        onClose={() => setSelectedClass(null)}
      >
        {selectedClass && (
          <div className="space-y-4">
            <p className="text-xs text-slate-500">
              Wali Kelas: <strong>{selectedClass.waliKelasNama || '-'}</strong> · Anggota aktif: {classMembers.length} siswa
            </p>
            {classMembers.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">Belum ada siswa aktif pada kelas ini.</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {classMembers.map((stu, idx) => (
                  <div key={stu.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                    <div>
                      <span className="text-xs text-slate-400 mr-2 tabular-nums">{idx + 1}.</span>
                      <span className="font-medium text-slate-900">{stu.nama}</span>
                      <span className="text-xs text-slate-500 ml-2 font-mono tabular-nums">({stu.nis})</span>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoveStudent(stu);
                          setTargetClassId('');
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#0284C7] hover:underline"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                        Pindah Kelas
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Modal Pemindahan Siswa */}
      <Modal
        open={Boolean(moveStudent)}
        title="Pindahkan Siswa ke Kelas Lain"
        onClose={() => setMoveStudent(null)}
        maxWidth="max-w-md"
      >
        {moveStudent && (
          <form onSubmit={handleMoveStudent} className="space-y-4">
            <p className="text-sm text-slate-600">
              Memindahkan <strong>{moveStudent.nama}</strong> dari kelas{' '}
              <strong>{moveStudent.className || 'Belum diatur'}</strong>.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas Tujuan *</label>
              <select
                required
                value={targetClassId}
                onChange={(e) => setTargetClassId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Pilih Kelas Tujuan --</option>
                {classes
                  .filter((c) => c.id !== moveStudent.classId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.namaKelas} ({c.tingkat})
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMoveStudent(null)}
                className="px-4 py-2 text-sm border border-slate-300 rounded-lg"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg"
              >
                Pindahkan Siswa
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        itemName={deleteTarget?.namaKelas || ''}
        loading={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
};
