import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  limit,
  orderBy,
  where,
  runTransaction,
  serverTimestamp,
  writeBatch,
  QueryConstraint,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  ActivityLog,
  canImportMasterData,
  DocumentTemplate,
  ImportLog,
  NotificationItem,
  SchoolSetting,
  SchoolYear,
  Student,
  UserProfile,
} from '../types';
import {
  normalizeIdentifier,
  type DuplicateHandlingMode,
  type NormalizedStudentPayload,
  type NormalizedTeacherPayload,
  type PreviewRowItem,
} from '../utils/importUtils';

export function newDocId(collectionName: string): string {
  return doc(collection(db, collectionName)).id;
}

export function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result as Partial<T>;
}

export async function listCollection<T>(
  collectionName: string,
  constraints: QueryConstraint[] = [],
  maxDocs = 250
): Promise<T[]> {
  try {
    const q = query(collection(db, collectionName), ...constraints, limit(maxDocs));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Record<string, unknown>), id: d.id } as T));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionName);
  }
}

export async function getDocumentById<T>(
  collectionName: string,
  docId: string
): Promise<T | null> {
  try {
    const snap = await getDoc(doc(db, collectionName, docId));
    if (!snap.exists()) return null;
    return { ...(snap.data() as Record<string, unknown>), id: snap.id } as T;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${collectionName}/${docId}`);
  }
}

export async function createDocument<T extends Record<string, unknown>>(
  collectionName: string,
  payload: Omit<T, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>,
  customId?: string
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna belum login.');
  const id = customId || newDocId(collectionName);
  const cleanPayload = stripUndefined({
    ...payload,
    id,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: uid,
    updatedBy: uid,
  });

  try {
    await setDoc(doc(db, collectionName, id), cleanPayload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${collectionName}/${id}`);
  }
}

export async function updateDocument<T extends Record<string, unknown>>(
  collectionName: string,
  docId: string,
  updates: Partial<T>
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna belum login.');

  const safeUpdates: Record<string, unknown> = { ...updates };
  delete safeUpdates.id;
  delete safeUpdates.createdAt;
  delete safeUpdates.createdBy;

  const cleanPayload = stripUndefined({
    ...safeUpdates,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  });

  try {
    await updateDoc(doc(db, collectionName, docId), cleanPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${collectionName}/${docId}`);
  }
}

export async function deleteDocument(collectionName: string, docId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, collectionName, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${collectionName}/${docId}`);
  }
}

export async function generateNextSequence(
  counterId: 'incoming_agenda' | 'outgoing_letter',
  year: number
): Promise<number> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Pengguna belum login.');
  const counterRef = doc(db, 'counters', `${counterId}_${year}`);

  try {
    const nextValue = await runTransaction(db, async (tx) => {
      const snap = await tx.get(counterRef);
      if (!snap.exists()) {
        tx.set(counterRef, {
          id: `${counterId}_${year}`,
          value: 1,
          year,
          status: 'AKTIF',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid,
          updatedBy: uid,
        });
        return 1;
      }
      const currentVal = Number(snap.data().value || 0);
      const updatedVal = currentVal + 1;
      tx.update(counterRef, {
        value: updatedVal,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
      return updatedVal;
    });
    return nextValue;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `counters/${counterId}_${year}`);
  }
}

export function formatOutgoingLetterNumber(
  template: string,
  seq: number,
  kodeJenis: string,
  kodeSatker: string,
  tanggalSurat: string
): string {
  const d = tanggalSurat ? new Date(tanggalSurat) : new Date();
  const monthIdx = Number.isNaN(d.getTime()) ? new Date().getMonth() : d.getMonth();
  const year = Number.isNaN(d.getTime()) ? new Date().getFullYear() : d.getFullYear();
  const romanMonths = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  const paddedSeq = String(seq).padStart(3, '0');

  return (template || '{KODE}/{NO}/{SATKER}/{BULAN_ROMAWI}/{TAHUN}')
    .replace('{KODE}', kodeJenis || '421.3')
    .replace('{NO}', paddedSeq)
    .replace('{SATKER}', kodeSatker || 'SMPN4-LHM')
    .replace('{BULAN_ROMAWI}', romanMonths[monthIdx] || 'I')
    .replace('{TAHUN}', String(year));
}

export async function logActivity(
  actor: UserProfile,
  action: string,
  moduleName: string,
  detail: string,
  targetId?: string,
  status: 'SUKSES' | 'DITOLAK' = 'SUKSES'
): Promise<void> {
  try {
    const id = newDocId('activity_logs');
    const payload: Record<string, unknown> = {
      id,
      actorUid: actor.uid,
      actorName: cleanStr(actor.displayName || actor.email, 120),
      actorRole: cleanStr(actor.role, 40),
      action: cleanStr(action, 80),
      module: cleanStr(moduleName, 60),
      detail: cleanStr(detail, 500),
      status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: actor.uid,
      updatedBy: actor.uid,
    };
    if (targetId) payload.targetId = cleanStr(targetId, 128);
    await setDoc(doc(db, 'activity_logs', id), payload);
  } catch (err) {
    console.warn('Gagal mencatat log aktivitas:', err);
  }
}

export async function sendNotification(params: {
  judul: string;
  pesan: string;
  kategori: string;
  targetRole: string;
  targetUid?: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  try {
    const id = newDocId('notifications');
    const payload: Record<string, unknown> = {
      id,
      judul: cleanStr(params.judul, 140),
      pesan: cleanStr(params.pesan, 400),
      kategori: cleanStr(params.kategori, 40),
      targetRole: cleanStr(params.targetRole, 40),
      isRead: false,
      status: 'AKTIF',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: uid,
      updatedBy: uid,
    };
    if (params.targetUid) payload.targetUid = cleanStr(params.targetUid, 128);
    await setDoc(doc(db, 'notifications', id), payload);
  } catch (err) {
    console.warn('Gagal mengirim notifikasi:', err);
  }
}

export const DEFAULT_DOCUMENT_TEMPLATES: Array<
  Omit<DocumentTemplate, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>
> = [
  {
    nama: 'Surat Undangan',
    kodeJenis: '005',
    perihalDefault: 'Undangan Rapat Dinas Sekolah',
    isiDefault:
      'Dengan hormat,\n\nSehubungan dengan agenda kegiatan sekolah pada tahun pelajaran berjalan, bersama ini kami mengundang Bapak/Ibu untuk hadir pada:\n\nHari / Tanggal : ...\nWaktu          : 09.00 WIB s.d. Selesai\nTempat         : Ruang Pertemuan SMP Negeri 4 Lahomi\nAcara          : Koordinasi dan Evaluasi Program Sekolah\n\nDemikian surat undangan ini kami sampaikan. Atas perhatian dan kehadirannya diucapkan terima kasih.',
    status: 'AKTIF',
  },
  {
    nama: 'Surat Tugas',
    kodeJenis: '800',
    perihalDefault: 'Surat Perintah Tugas',
    isiDefault:
      'Yang bertanda tangan di bawah ini Kepala SMP Negeri 4 Lahomi menugaskan kepada:\n\nNama           : ...\nNIP            : ...\nJabatan        : ...\n\nUntuk melaksanakan tugas dinas mengikuti kegiatan dimaksud pada tanggal ... bertempat di ...\n\nDemikian surat tugas ini dibuat untuk dilaksanakan dengan penuh tanggung jawab dan melaporkan hasilnya kepada pimpinan.',
    status: 'AKTIF',
  },
  {
    nama: 'Surat Keterangan Siswa',
    kodeJenis: '421.3',
    perihalDefault: 'Surat Keterangan Peserta Didik',
    isiDefault:
      'Yang bertanda tangan di bawah ini Kepala SMP Negeri 4 Lahomi Kecamatan Lahomi Kabupaten Nias Barat menerangkan dengan sebenarnya bahwa:\n\nNama           : ...\nNIS / NISN     : ...\nTempat/Tgl Lahir : ...\nKelas          : ...\n\nAdalah benar peserta didik terdaftar di SMP Negeri 4 Lahomi dan berkelakuan baik. Surat keterangan ini diberikan untuk keperluan administrasi.',
    status: 'AKTIF',
  },
  {
    nama: 'Surat Keterangan Aktif Sekolah',
    kodeJenis: '421.3',
    perihalDefault: 'Surat Keterangan Aktif Belajar',
    isiDefault:
      'Kepala SMP Negeri 4 Lahomi menerangkan bahwa peserta didik yang tersebut di bawah ini:\n\nNama           : ...\nNISN           : ...\nKelas          : ...\n\nBenar-benar masih aktif mengikuti kegiatan belajar mengajar di SMP Negeri 4 Lahomi pada tahun pelajaran berjalan.\n\nDemikian surat keterangan ini dibuat untuk dipergunakan sebagaimana mestinya.',
    status: 'AKTIF',
  },
  {
    nama: 'Surat Pengantar',
    kodeJenis: '420',
    perihalDefault: 'Surat Pengantar Berkas Administrasi',
    isiDefault:
      'Dengan hormat,\n\nBersama ini kami kirimkan berkas/dokumen administrasi dari SMP Negeri 4 Lahomi untuk dapat diterima dan diproses lebih lanjut sesuai ketentuan yang berlaku.\n\nDaftar berkas terlampir.\n\nAtas kerja sama yang baik kami ucapkan terima kasih.',
    status: 'AKTIF',
  },
  {
    nama: 'Surat Izin',
    kodeJenis: '421',
    perihalDefault: 'Surat Pemberian Izin Kegiatan',
    isiDefault:
      'Berdasarkan permohonan yang diajukan kepada Kepala SMP Negeri 4 Lahomi, dengan ini memberikan izin kepada pihak yang bersangkutan untuk melaksanakan kegiatan dimaksud sesuai jadwal yang telah ditetapkan serta tetap menjaga ketertiban lingkungan sekolah.',
    status: 'AKTIF',
  },
  {
    nama: 'Surat Pemberitahuan',
    kodeJenis: '421',
    perihalDefault: 'Pemberitahuan Jadwal Kegiatan Sekolah',
    isiDefault:
      'Dengan hormat,\n\nMelalui surat ini kami memberitahukan kepada Bapak/Ibu Orang Tua/Wali Peserta Didik serta seluruh warga sekolah mengenai pelaksanaan agenda kegiatan sekolah pada jadwal yang telah ditentukan.\n\nMohon dukungan dan perhatiannya demi kelancaran kegiatan.',
    status: 'AKTIF',
  },
  {
    nama: 'Surat Rekomendasi',
    kodeJenis: '422',
    perihalDefault: 'Surat Rekomendasi Kepala Sekolah',
    isiDefault:
      'Kepala SMP Negeri 4 Lahomi dengan ini memberikan rekomendasi kepada:\n\nNama           : ...\nIdentitas      : ...\n\nUntuk mengikuti seleksi/program dimaksud karena yang bersangkutan memenuhi persyaratan administrasi dan akademik di sekolah.',
    status: 'AKTIF',
  },
  {
    nama: 'Surat Keputusan',
    kodeJenis: '421',
    perihalDefault: 'Keputusan Kepala SMP Negeri 4 Lahomi',
    isiDefault:
      'KEPUTUSAN KEPALA SMP NEGERI 4 LAHOMI\n\nMenimbang  : Bahwa demi kelancaran pelaksanaan tugas administrasi dan pembelajaran di sekolah perlu ditetapkan dalam Surat Keputusan.\nMengingat  : Peraturan perundang-undangan bidang pendidikan yang berlaku.\n\nMEMUTUSKAN:\nMenetapkan susunan tugas dan tanggung jawab sesuai lampiran keputusan ini sejak tanggal ditetapkan.',
    status: 'AKTIF',
  },
  {
    nama: 'Surat Lainnya',
    kodeJenis: '420',
    perihalDefault: 'Surat Resmi Sekolah',
    isiDefault:
      'Dengan hormat,\n\nSehubungan dengan keperluan kedinasan di SMP Negeri 4 Lahomi, bersama ini kami sampaikan informasi terkait perihal di atas agar dapat ditindaklanjuti sebagaimana mestinya.',
    status: 'AKTIF',
  },
];

export async function ensureBaseSchoolDefaults(user: UserProfile): Promise<void> {
  if (!['SUPER_ADMIN', 'OPERATOR', 'KEPALA_TU'].includes(user.role)) return;

  try {
    const settingRef = doc(db, 'school_settings', 'default');
    const settingSnap = await getDoc(settingRef);
    if (!settingSnap.exists()) {
      const defaultSetting: Omit<SchoolSetting, 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'> = {
        id: 'default',
        namaSekolah: 'SMP NEGERI 4 LAHOMI',
        npsn: '10260000',
        alamat: 'Jalan Raya Lahomi KM 4',
        desa: 'Sitolu Banua',
        kecamatan: 'Lahomi',
        kabupaten: 'Nias Barat',
        provinsi: 'Sumatera Utara',
        email: 'tu@smpn4lahomi.sch.id',
        telepon: '-',
        kepalaSekolah: 'Kepala SMP Negeri 4 Lahomi',
        nipKepalaSekolah: '-',
        tahunPelajaranAktif: '2026/2027 - Ganjil',
        logoUrl: '/src/assets/images/logo_smpn4_lahomi_1796611003985.jpg',
        kopInstansiAtas: 'PEMERINTAH KABUPATEN NIAS BARAT',
        kopDinas: 'DINAS PENDIDIKAN',
        formatNomorSurat: '{KODE}/{NO}/{SATKER}/{BULAN_ROMAWI}/{TAHUN}',
        kodeSatker: 'SMPN4-LHM',
        status: 'AKTIF',
      };
      await setDoc(settingRef, {
        ...defaultSetting,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: user.uid,
        updatedBy: user.uid,
      });
    }

    const yearsSnap = await getDocs(query(collection(db, 'school_years'), limit(1)));
    if (yearsSnap.empty) {
      const yearId = 'ta_2026_2027_ganjil';
      const defaultYear: Omit<SchoolYear, 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'> = {
        id: yearId,
        nama: '2026/2027',
        semester: 'GANJIL',
        tanggalMulai: '2026-07-13',
        tanggalSelesai: '2026-12-19',
        isActive: true,
        status: 'AKTIF',
      };
      await setDoc(doc(db, 'school_years', yearId), {
        ...defaultYear,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: user.uid,
        updatedBy: user.uid,
      });
    }

    const tmplSnap = await getDocs(query(collection(db, 'document_templates'), limit(1)));
    if (tmplSnap.empty) {
      const batch = writeBatch(db);
      DEFAULT_DOCUMENT_TEMPLATES.forEach((t, idx) => {
        const id = `tpl_${String(idx + 1).padStart(2, '0')}`;
        batch.set(doc(db, 'document_templates', id), {
          ...t,
          id,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: user.uid,
          updatedBy: user.uid,
        });
      });
      await batch.commit();
    }
  } catch (err) {
    console.warn('Inisialisasi pengaturan dasar dilewati:', err);
  }
}

export async function importStudentsBatch(
  rows: Array<Omit<Student, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>>,
  actorUid: string
): Promise<number> {
  let count = 0;
  const chunkSize = 350;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const row of chunk) {
      const id = newDocId('students');
      batch.set(
        doc(db, 'students', id),
        stripUndefined({
          ...row,
          id,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: actorUid,
          updatedBy: actorUid,
        })
      );
      count++;
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'students');
    }
  }
  return count;
}

export async function listNotificationsForUser(user: UserProfile): Promise<NotificationItem[]> {
  try {
    if (user.role === 'SUPER_ADMIN') {
      return await listCollection<NotificationItem>('notifications', [orderBy('createdAt', 'desc')], 40);
    }
    const qRole = query(
      collection(db, 'notifications'),
      where('targetRole', 'in', [user.role, 'ALL']),
      limit(30)
    );
    const qUser = query(
      collection(db, 'notifications'),
      where('targetUid', '==', user.uid),
      limit(20)
    );
    const [snapRole, snapUser] = await Promise.all([getDocs(qRole), getDocs(qUser)]);
    const map = new Map<string, NotificationItem>();
    for (const d of [...snapRole.docs, ...snapUser.docs]) {
      map.set(d.id, { ...(d.data() as Record<string, unknown>), id: d.id } as NotificationItem);
    }
    return Array.from(map.values());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'notifications');
  }
}

export async function fetchAllActivityLogs(maxDocs = 150): Promise<ActivityLog[]> {
  return listCollection<ActivityLog>('activity_logs', [orderBy('createdAt', 'desc')], maxDocs);
}

export async function createFullJsonBackup(actor: UserProfile): Promise<{ jsonString: string; totalDocs: number }> {
  const collections = [
    'students',
    'teachers',
    'staff',
    'classes',
    'school_years',
    'school_settings',
    'incoming_letters',
    'outgoing_letters',
    'dispositions',
    'archives',
    'inventory',
    'finances',
    'attendance',
    'tasks',
    'document_templates',
  ];

  const snapshot: Record<string, unknown[]> = {};
  let totalDocs = 0;

  for (const col of collections) {
    try {
      const items = await listCollection<Record<string, unknown>>(col, [], 500);
      snapshot[col] = items;
      totalDocs += items.length;
    } catch {
      snapshot[col] = [];
    }
  }

  await createDocument(
    'backups',
    {
      judul: `Backup Data SITAU ${new Date().toLocaleDateString('id-ID')}`,
      ringkasan: `Pencadangan berkala oleh ${actor.displayName} (${totalDocs} dokumen)`,
      totalDokumen: totalDocs,
      koleksiTercakup: collections.join(', ').slice(0, 400),
      status: 'SELESAI',
    }
  );

  return {
    jsonString: JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        exportedBy: actor.email,
        school: 'SMP Negeri 4 Lahomi',
        totalDocs,
        collections: snapshot,
      },
      null,
      2
    ),
    totalDocs,
  };
}

export const RESTORABLE_BACKUP_COLLECTIONS = [
  'school_settings',
  'school_years',
  'document_templates',
  'teachers',
  'staff',
  'classes',
  'students',
  'incoming_letters',
  'outgoing_letters',
  'dispositions',
  'archives',
  'inventory',
  'finances',
  'attendance',
  'tasks',
] as const;

export interface ParsedBackupPayload {
  exportedAt?: string;
  exportedBy?: string;
  school?: string;
  collections: Record<string, Array<Record<string, unknown>>>;
  summary: Array<{ collection: string; count: number }>;
  totalDocs: number;
}

export function parseBackupJson(jsonText: string): ParsedBackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('File JSON backup tidak valid atau rusak.');
  }
  if (!parsed || typeof parsed !== 'object' || !('collections' in parsed)) {
    throw new Error('Struktur backup JSON SITAU tidak dikenali (properti collections tidak ditemukan).');
  }
  const rawCollections = (parsed as { collections?: unknown }).collections;
  if (!rawCollections || typeof rawCollections !== 'object') {
    throw new Error('Data collections pada file backup kosong atau tidak valid.');
  }

  const collections: Record<string, Array<Record<string, unknown>>> = {};
  const summary: Array<{ collection: string; count: number }> = [];
  let totalDocs = 0;

  for (const colName of RESTORABLE_BACKUP_COLLECTIONS) {
    const arr = (rawCollections as Record<string, unknown>)[colName];
    if (Array.isArray(arr)) {
      const validDocs = arr.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string')
      );
      if (validDocs.length > 0) {
        collections[colName] = validDocs;
        summary.push({ collection: colName, count: validDocs.length });
        totalDocs += validDocs.length;
      }
    }
  }

  if (totalDocs === 0) {
    throw new Error('Tidak ada dokumen sekolah yang dapat dipulihkan dari file backup ini.');
  }

  const parsedObj = parsed as Record<string, unknown>;
  return {
    exportedAt: typeof parsedObj.exportedAt === 'string' ? parsedObj.exportedAt : undefined,
    exportedBy: typeof parsedObj.exportedBy === 'string' ? parsedObj.exportedBy : undefined,
    school: typeof parsedObj.school === 'string' ? parsedObj.school : undefined,
    collections,
    summary,
    totalDocs,
  };
}

export async function restoreFullJsonBackup(
  actor: UserProfile,
  backup: ParsedBackupPayload
): Promise<{ restored: number; failed: number }> {
  if (!actor.isActive || actor.role !== 'SUPER_ADMIN') {
    throw new Error('Akses ditolak: Hanya Super Admin yang dapat memulihkan cadangan data.');
  }

  let restored = 0;
  let failed = 0;
  const restoredCollections: string[] = [];

  for (const colName of RESTORABLE_BACKUP_COLLECTIONS) {
    const docsList = backup.collections[colName];
    if (!docsList || docsList.length === 0) continue;
    let colRestored = 0;

    for (const rawDoc of docsList) {
      const docId = typeof rawDoc.id === 'string' ? rawDoc.id.trim() : '';
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(docId)) {
        failed += 1;
        continue;
      }
      const cleanData: Record<string, unknown> = { ...rawDoc };
      delete cleanData.createdAt;
      delete cleanData.updatedAt;
      delete cleanData.createdBy;
      delete cleanData.updatedBy;

      try {
        const ref = doc(db, colName, docId);
        const existingSnap = await getDoc(ref);
        if (existingSnap.exists()) {
          const prev = existingSnap.data();
          await updateDoc(
            ref,
            stripUndefined({
              ...cleanData,
              id: docId,
              createdAt: prev.createdAt,
              createdBy: prev.createdBy,
              updatedAt: serverTimestamp(),
              updatedBy: actor.uid,
            })
          );
        } else {
          await setDoc(
            ref,
            stripUndefined({
              ...cleanData,
              id: docId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: actor.uid,
              updatedBy: actor.uid,
            })
          );
        }
        restored += 1;
        colRestored += 1;
      } catch {
        failed += 1;
      }
    }

    if (colRestored > 0) {
      restoredCollections.push(colName);
    }
  }

  await createDocument('backups', {
    judul: `Pemulihan Data SITAU ${new Date().toLocaleDateString('id-ID')}`,
    ringkasan: `Restore JSON oleh ${actor.displayName}: ${restored} berhasil, ${failed} gagal.`,
    totalDokumen: restored,
    koleksiTercakup: restoredCollections.join(', ').slice(0, 400) || '-',
    status: 'DIPULIHKAN',
  });

  return { restored, failed };
}

export interface MassImportRecordOutcome {
  rowIndex: number;
  nama: string;
  identifier: string;
  docId?: string;
  reason?: string;
}

export interface MassImportExecutionResult {
  logId: string;
  totalRead: number;
  added: MassImportRecordOutcome[];
  updated: MassImportRecordOutcome[];
  skipped: MassImportRecordOutcome[];
  failed: MassImportRecordOutcome[];
  succeededRowIndices: number[];
}

export interface PendingImportOp {
  rowIndex: number;
  nama: string;
  identifier: string;
  action: 'ADD' | 'UPDATE';
  docId: string;
  payload: Record<string, unknown>;
}

export interface ImportWriteAdapter {
  commitBatch: (chunk: PendingImportOp[]) => Promise<void>;
  commitSingle: (op: PendingImportOp) => Promise<void>;
}

function formatImportErrorReason(err: unknown): string {
  if (err instanceof Error) return err.message.slice(0, 160);
  return 'Gagal menulis ke Firestore';
}

export async function runChunkedImportOps(
  collectionName: 'teachers' | 'students',
  ops: PendingImportOp[],
  actorUid: string,
  onProgress?: (done: number, total: number) => void,
  adapterOverride?: ImportWriteAdapter,
  retryDelayMs = 450
): Promise<{
  added: MassImportRecordOutcome[];
  updated: MassImportRecordOutcome[];
  failed: MassImportRecordOutcome[];
  succeededRowIndices: number[];
}> {
  const added: MassImportRecordOutcome[] = [];
  const updated: MassImportRecordOutcome[] = [];
  const failed: MassImportRecordOutcome[] = [];
  const succeededRowIndices: number[] = [];

  const adapter: ImportWriteAdapter = adapterOverride ?? {
    commitBatch: async (chunk) => {
      const batch = writeBatch(db);
      for (const op of chunk) {
        const ref = doc(db, collectionName, op.docId);
        if (op.action === 'UPDATE') {
          batch.update(
            ref,
            stripUndefined({
              ...op.payload,
              updatedAt: serverTimestamp(),
              updatedBy: actorUid,
            })
          );
        } else {
          batch.set(
            ref,
            stripUndefined({
              ...op.payload,
              id: op.docId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              createdBy: actorUid,
              updatedBy: actorUid,
            })
          );
        }
      }
      await batch.commit();
    },
    commitSingle: async (op) => {
      const ref = doc(db, collectionName, op.docId);
      if (op.action === 'UPDATE') {
        await updateDoc(
          ref,
          stripUndefined({
            ...op.payload,
            updatedAt: serverTimestamp(),
            updatedBy: actorUid,
          })
        );
      } else {
        await setDoc(
          ref,
          stripUndefined({
            ...op.payload,
            id: op.docId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: actorUid,
            updatedBy: actorUid,
          })
        );
      }
    },
  };

  const CHUNK_SIZE = 200;
  let processed = 0;

  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);

    let chunkCommitted = false;
    try {
      await adapter.commitBatch(chunk);
      chunkCommitted = true;
    } catch {
      // Retry once after brief backoff for transient network errors
      try {
        if (retryDelayMs > 0) {
          await new Promise((r) => setTimeout(r, retryDelayMs));
        }
        await adapter.commitBatch(chunk);
        chunkCommitted = true;
      } catch {
        chunkCommitted = false;
      }
    }

    if (chunkCommitted) {
      for (const op of chunk) {
        const outcome: MassImportRecordOutcome = {
          rowIndex: op.rowIndex,
          nama: op.nama,
          identifier: op.identifier,
          docId: op.docId,
        };
        if (op.action === 'UPDATE') updated.push(outcome);
        else added.push(outcome);
        succeededRowIndices.push(op.rowIndex);
      }
      processed += chunk.length;
      onProgress?.(processed, ops.length);
    } else {
      // Partial-failure isolation: execute per-document so valid docs commit and exact failed rows are reported
      for (const op of chunk) {
        try {
          await adapter.commitSingle(op);
          const outcome: MassImportRecordOutcome = {
            rowIndex: op.rowIndex,
            nama: op.nama,
            identifier: op.identifier,
            docId: op.docId,
          };
          if (op.action === 'UPDATE') updated.push(outcome);
          else added.push(outcome);
          succeededRowIndices.push(op.rowIndex);
        } catch (docErr) {
          failed.push({
            rowIndex: op.rowIndex,
            nama: op.nama,
            identifier: op.identifier,
            reason: formatImportErrorReason(docErr),
          });
        } finally {
          processed += 1;
          onProgress?.(processed, ops.length);
        }
      }
    }
  }

  return { added, updated, failed, succeededRowIndices };
}

async function recordImportLogAndActivity(params: {
  actor: UserProfile;
  dataType: 'GURU' | 'SISWA';
  fileName: string;
  fileFormat: 'EXCEL' | 'WORD';
  duplicateMode: DuplicateHandlingMode;
  totalRead: number;
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
  failed: MassImportRecordOutcome[];
}): Promise<string> {
  const logId = newDocId('import_logs');
  const status: ImportLog['status'] =
    params.failed.length === 0
      ? 'SELESAI'
      : params.addedCount + params.updatedCount > 0
      ? 'SEBAGIAN'
      : 'GAGAL';

  const failureReasons =
    params.failed.length > 0
      ? params.failed
          .slice(0, 10)
          .map((f) => `Baris ${f.rowIndex} (${f.nama}): ${f.reason || 'Error'}`)
          .join(' | ')
          .slice(0, 1500)
      : '';

  try {
    await setDoc(
      doc(db, 'import_logs', logId),
      stripUndefined({
        id: logId,
        dataType: params.dataType,
        fileName: cleanStr(params.fileName, 180) || 'import_file',
        fileFormat: params.fileFormat,
        duplicateMode: params.duplicateMode,
        importedByUid: params.actor.uid,
        importedByName: cleanStr(params.actor.displayName || params.actor.email, 120),
        importedByRole: cleanStr(params.actor.role, 40),
        totalRead: params.totalRead,
        totalAdded: params.addedCount,
        totalUpdated: params.updatedCount,
        totalSkipped: params.skippedCount,
        totalFailed: params.failed.length,
        failureReasons,
        status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: params.actor.uid,
        updatedBy: params.actor.uid,
      })
    );
  } catch (err) {
    console.warn('Gagal menyimpan riwayat import_logs:', err);
  }

  await logActivity(
    params.actor,
    params.dataType === 'GURU' ? 'IMPORT_MASSAL_GURU' : 'IMPORT_MASSAL_SISWA',
    params.dataType === 'GURU' ? 'teachers' : 'students',
    `Import ${params.dataType} (${params.fileName}): +${params.addedCount} ditambah, ~${params.updatedCount} diperbarui, ${params.skippedCount} dilewati, ${params.failed.length} gagal.`,
    logId,
    status === 'GAGAL' ? 'DITOLAK' : 'SUKSES'
  );

  return logId;
}

export function buildTeacherImportPlan(
  rows: PreviewRowItem<NormalizedTeacherPayload>[],
  duplicateMode: DuplicateHandlingMode,
  idFactory: () => string = () => newDocId('teachers')
): {
  ops: PendingImportOp[];
  skipped: MassImportRecordOutcome[];
  preFailed: MassImportRecordOutcome[];
} {
  const ops: PendingImportOp[] = [];
  const skipped: MassImportRecordOutcome[] = [];
  const preFailed: MassImportRecordOutcome[] = [];
  const plannedByKey = new Map<string, PendingImportOp>();

  for (const row of rows) {
    const idLabel = row.data.nip || row.data.nuptk || '-';
    if (!row.included) {
      skipped.push({
        rowIndex: row.rowIndex,
        nama: row.data.nama || `Baris ${row.rowIndex}`,
        identifier: idLabel,
        reason: 'Dikecualikan oleh pengguna sebelum import',
      });
      continue;
    }

    if (row.missingRequired.length > 0 || row.validationErrors.length > 0) {
      preFailed.push({
        rowIndex: row.rowIndex,
        nama: row.data.nama || `Baris ${row.rowIndex}`,
        identifier: idLabel,
        reason: [...row.missingRequired.map((m) => `${m} kosong`), ...row.validationErrors].join(', '),
      });
      continue;
    }

    const nipKey = normalizeIdentifier(row.data.nip);
    const nuptkKey = normalizeIdentifier(row.data.nuptk);
    const existingOp = (nipKey && plannedByKey.get(`nip:${nipKey}`)) || (nuptkKey && plannedByKey.get(`nuptk:${nuptkKey}`));

    if (row.duplicateMatchId || existingOp) {
      if (duplicateMode === 'SKIP') {
        skipped.push({
          rowIndex: row.rowIndex,
          nama: row.data.nama,
          identifier: idLabel,
          reason: row.duplicateReason || 'Data ganda dilewati',
        });
        continue;
      }

      const payload: Record<string, unknown> = {
        nama: cleanStr(row.data.nama, 120),
        nip: cleanStr(row.data.nip, 40),
        nuptk: cleanStr(row.data.nuptk, 40),
        jenisKelamin: row.data.jenisKelamin,
        tempatLahir: cleanStr(row.data.tempatLahir, 80),
        tanggalLahir: cleanStr(row.data.tanggalLahir, 20),
        jabatan: cleanStr(row.data.jabatan, 100),
        mataPelajaran: cleanStr(row.data.mataPelajaran, 100),
        pendidikan: cleanStr(row.data.pendidikan, 80),
        pangkat: cleanStr(row.data.pangkat, 60),
        golongan: cleanStr(row.data.golongan, 30),
        statusKepegawaian: row.data.statusKepegawaian,
        noHp: cleanStr(row.data.noHp, 30),
        email: cleanStr(row.data.email, 160),
        alamat: cleanStr(row.data.alamat, 300),
        status: row.data.status,
      };

      if (existingOp) {
        // Merge intra-file duplicate cleanly into single pending operation
        existingOp.payload = { ...existingOp.payload, ...payload };
        existingOp.nama = row.data.nama;
        skipped.push({
          rowIndex: row.rowIndex,
          nama: row.data.nama,
          identifier: idLabel,
          reason: 'Digabungkan ke entri yang sama dalam batch upload ini (tanpa duplikasi)',
        });
        continue;
      }

      const op: PendingImportOp = {
        rowIndex: row.rowIndex,
        nama: row.data.nama,
        identifier: idLabel,
        action: 'UPDATE',
        docId: row.duplicateMatchId!,
        payload,
      };
      ops.push(op);
      if (nipKey) plannedByKey.set(`nip:${nipKey}`, op);
      if (nuptkKey) plannedByKey.set(`nuptk:${nuptkKey}`, op);
      continue;
    }

    if (row.duplicateInFile && duplicateMode === 'SKIP') {
      skipped.push({
        rowIndex: row.rowIndex,
        nama: row.data.nama,
        identifier: idLabel,
        reason: row.duplicateReason || 'Duplikat dalam file dilewati',
      });
      continue;
    }

    const op: PendingImportOp = {
      rowIndex: row.rowIndex,
      nama: row.data.nama,
      identifier: idLabel,
      action: 'ADD',
      docId: idFactory(),
      payload: {
        nama: cleanStr(row.data.nama, 120),
        nip: cleanStr(row.data.nip, 40),
        nuptk: cleanStr(row.data.nuptk, 40),
        jenisKelamin: row.data.jenisKelamin,
        tempatLahir: cleanStr(row.data.tempatLahir, 80),
        tanggalLahir: cleanStr(row.data.tanggalLahir, 20),
        jabatan: cleanStr(row.data.jabatan, 100),
        mataPelajaran: cleanStr(row.data.mataPelajaran, 100),
        pendidikan: cleanStr(row.data.pendidikan, 80),
        pangkat: cleanStr(row.data.pangkat, 60),
        golongan: cleanStr(row.data.golongan, 30),
        statusKepegawaian: row.data.statusKepegawaian,
        noHp: cleanStr(row.data.noHp, 30),
        email: cleanStr(row.data.email, 160),
        alamat: cleanStr(row.data.alamat, 300),
        dokumenUrl: '',
        dokumenNama: '',
        riwayatPekerjaan: '',
        status: row.data.status,
      },
    };
    ops.push(op);
    if (nipKey) plannedByKey.set(`nip:${nipKey}`, op);
    if (nuptkKey) plannedByKey.set(`nuptk:${nuptkKey}`, op);
  }

  return { ops, skipped, preFailed };
}

export async function executeMassImportTeachers(params: {
  rows: PreviewRowItem<NormalizedTeacherPayload>[];
  duplicateMode: DuplicateHandlingMode;
  fileName: string;
  fileFormat: 'EXCEL' | 'WORD';
  actor: UserProfile;
  onProgress?: (done: number, total: number) => void;
}): Promise<MassImportExecutionResult> {
  if (!canImportMasterData(params.actor)) {
    throw new Error('Akses ditolak: Hanya Super Admin, Kepala TU, atau Operator Sekolah yang diizinkan mengimpor data guru.');
  }

  const { ops, skipped, preFailed } = buildTeacherImportPlan(params.rows, params.duplicateMode);

  const chunkResult = await runChunkedImportOps('teachers', ops, params.actor.uid, params.onProgress);
  const allFailed = [...preFailed, ...chunkResult.failed];

  const logId = await recordImportLogAndActivity({
    actor: params.actor,
    dataType: 'GURU',
    fileName: params.fileName,
    fileFormat: params.fileFormat,
    duplicateMode: params.duplicateMode,
    totalRead: params.rows.length,
    addedCount: chunkResult.added.length,
    updatedCount: chunkResult.updated.length,
    skippedCount: skipped.length,
    failed: allFailed,
  });

  return {
    logId,
    totalRead: params.rows.length,
    added: chunkResult.added,
    updated: chunkResult.updated,
    skipped,
    failed: allFailed,
    succeededRowIndices: chunkResult.succeededRowIndices,
  };
}

export function buildStudentImportPlan(
  rows: PreviewRowItem<NormalizedStudentPayload>[],
  duplicateMode: DuplicateHandlingMode,
  idFactory: () => string = () => newDocId('students')
): {
  ops: PendingImportOp[];
  skipped: MassImportRecordOutcome[];
  preFailed: MassImportRecordOutcome[];
} {
  const ops: PendingImportOp[] = [];
  const skipped: MassImportRecordOutcome[] = [];
  const preFailed: MassImportRecordOutcome[] = [];
  const plannedByKey = new Map<string, PendingImportOp>();

  for (const row of rows) {
    const idLabel = `${row.data.nis || '-'} / ${row.data.nisn || '-'}`;
    if (!row.included) {
      skipped.push({
        rowIndex: row.rowIndex,
        nama: row.data.nama || `Baris ${row.rowIndex}`,
        identifier: idLabel,
        reason: 'Dikecualikan oleh pengguna sebelum import',
      });
      continue;
    }

    if (row.missingRequired.length > 0 || row.validationErrors.length > 0) {
      preFailed.push({
        rowIndex: row.rowIndex,
        nama: row.data.nama || `Baris ${row.rowIndex}`,
        identifier: idLabel,
        reason: [...row.missingRequired.map((m) => `${m} kosong`), ...row.validationErrors].join(', '),
      });
      continue;
    }

    const nisKey = normalizeIdentifier(row.data.nis);
    const nisnKey = normalizeIdentifier(row.data.nisn);
    const existingOp = (nisKey && plannedByKey.get(`nis:${nisKey}`)) || (nisnKey && plannedByKey.get(`nisn:${nisnKey}`));

    if (row.duplicateMatchId || existingOp) {
      if (duplicateMode === 'SKIP') {
        skipped.push({
          rowIndex: row.rowIndex,
          nama: row.data.nama,
          identifier: idLabel,
          reason: row.duplicateReason || 'Data ganda dilewati',
        });
        continue;
      }

      const payload: Record<string, unknown> = {
        nis: cleanStr(row.data.nis, 30),
        nisn: cleanStr(row.data.nisn, 30),
        nama: cleanStr(row.data.nama, 120),
        tempatLahir: cleanStr(row.data.tempatLahir, 80),
        tanggalLahir: cleanStr(row.data.tanggalLahir, 20),
        jenisKelamin: row.data.jenisKelamin,
        alamat: cleanStr(row.data.alamat, 300),
        namaAyah: cleanStr(row.data.namaAyah, 120),
        namaIbu: cleanStr(row.data.namaIbu, 120),
        noHpOrtu: cleanStr(row.data.noHpOrtu, 30),
        tahunMasuk: cleanStr(row.data.tahunMasuk, 10),
        tahunPelajaran: cleanStr(row.data.tahunPelajaran, 40),
        classId: cleanStr(row.data.classId, 128),
        className: cleanStr(row.data.className, 40),
        status: row.data.status,
        catatanMutasi: cleanStr(row.data.catatanMutasi, 300),
      };

      if (existingOp) {
        existingOp.payload = { ...existingOp.payload, ...payload };
        existingOp.nama = row.data.nama;
        skipped.push({
          rowIndex: row.rowIndex,
          nama: row.data.nama,
          identifier: idLabel,
          reason: 'Digabungkan ke entri yang sama dalam batch upload ini (tanpa duplikasi)',
        });
        continue;
      }

      const op: PendingImportOp = {
        rowIndex: row.rowIndex,
        nama: row.data.nama,
        identifier: idLabel,
        action: 'UPDATE',
        docId: row.duplicateMatchId!,
        payload,
      };
      ops.push(op);
      if (nisKey) plannedByKey.set(`nis:${nisKey}`, op);
      if (nisnKey) plannedByKey.set(`nisn:${nisnKey}`, op);
      continue;
    }

    if (row.duplicateInFile && duplicateMode === 'SKIP') {
      skipped.push({
        rowIndex: row.rowIndex,
        nama: row.data.nama,
        identifier: idLabel,
        reason: row.duplicateReason || 'Duplikat dalam file dilewati',
      });
      continue;
    }

    const op: PendingImportOp = {
      rowIndex: row.rowIndex,
      nama: row.data.nama,
      identifier: idLabel,
      action: 'ADD',
      docId: idFactory(),
      payload: {
        nis: cleanStr(row.data.nis, 30),
        nisn: cleanStr(row.data.nisn, 30),
        nama: cleanStr(row.data.nama, 120),
        tempatLahir: cleanStr(row.data.tempatLahir, 80),
        tanggalLahir: cleanStr(row.data.tanggalLahir, 20),
        jenisKelamin: row.data.jenisKelamin,
        alamat: cleanStr(row.data.alamat, 300),
        namaAyah: cleanStr(row.data.namaAyah, 120),
        namaIbu: cleanStr(row.data.namaIbu, 120),
        noHpOrtu: cleanStr(row.data.noHpOrtu, 30),
        tahunMasuk: cleanStr(row.data.tahunMasuk, 10),
        tahunPelajaran: cleanStr(row.data.tahunPelajaran, 40),
        classId: cleanStr(row.data.classId, 128),
        className: cleanStr(row.data.className, 40),
        status: row.data.status,
        catatanMutasi: '',
      },
    };
    ops.push(op);
    if (nisKey) plannedByKey.set(`nis:${nisKey}`, op);
    if (nisnKey) plannedByKey.set(`nisn:${nisnKey}`, op);
  }

  return { ops, skipped, preFailed };
}

export async function executeMassImportStudents(params: {
  rows: PreviewRowItem<NormalizedStudentPayload>[];
  duplicateMode: DuplicateHandlingMode;
  fileName: string;
  fileFormat: 'EXCEL' | 'WORD';
  actor: UserProfile;
  onProgress?: (done: number, total: number) => void;
}): Promise<MassImportExecutionResult> {
  if (!canImportMasterData(params.actor)) {
    throw new Error('Akses ditolak: Hanya Super Admin, Kepala TU, atau Operator Sekolah yang diizinkan mengimpor data siswa.');
  }

  const { ops, skipped, preFailed } = buildStudentImportPlan(params.rows, params.duplicateMode);

  const chunkResult = await runChunkedImportOps('students', ops, params.actor.uid, params.onProgress);
  const allFailed = [...preFailed, ...chunkResult.failed];

  const logId = await recordImportLogAndActivity({
    actor: params.actor,
    dataType: 'SISWA',
    fileName: params.fileName,
    fileFormat: params.fileFormat,
    duplicateMode: params.duplicateMode,
    totalRead: params.rows.length,
    addedCount: chunkResult.added.length,
    updatedCount: chunkResult.updated.length,
    skippedCount: skipped.length,
    failed: allFailed,
  });

  return {
    logId,
    totalRead: params.rows.length,
    added: chunkResult.added,
    updated: chunkResult.updated,
    skipped,
    failed: allFailed,
    succeededRowIndices: chunkResult.succeededRowIndices,
  };
}

export async function listImportLogs(dataType?: 'GURU' | 'SISWA', maxDocs = 80): Promise<ImportLog[]> {
  const all = await listCollection<ImportLog>('import_logs', [orderBy('createdAt', 'desc')], maxDocs);
  return dataType ? all.filter((item) => item.dataType === dataType) : all;
}
