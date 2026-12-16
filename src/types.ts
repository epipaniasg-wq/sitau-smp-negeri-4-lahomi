export type UserRole =
  | 'SUPER_ADMIN'
  | 'KEPALA_SEKOLAH'
  | 'KEPALA_TU'
  | 'STAF_TU'
  | 'OPERATOR';

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  KEPALA_SEKOLAH: 'Kepala Sekolah',
  KEPALA_TU: 'Kepala Tata Usaha',
  STAF_TU: 'Staf Tata Usaha',
  OPERATOR: 'Operator Sekolah',
};

export interface BaseAuditFields {
  id: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
  status: string;
}

export interface UserProfile extends BaseAuditFields {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  nip?: string;
  phone?: string;
  jabatan?: string;
  keterangan?: string;
  isActive: boolean;
  canAccessFinance: boolean;
  status: 'AKTIF' | 'NONAKTIF';
}

export interface UserInvite extends BaseAuditFields {
  email: string;
  displayName: string;
  role: UserRole;
  nip?: string;
  phone?: string;
  jabatan?: string;
  keterangan?: string;
  lastInviteResetAt?: string;
  expiresAt?: string;
  expiresAtMs?: number;
  isActive: boolean;
  canAccessFinance: boolean;
  status: 'MENUNGGU' | 'TERDAFTAR' | 'NONAKTIF' | 'DIBATALKAN';
}

export interface Student extends BaseAuditFields {
  nis: string;
  nisn: string;
  nama: string;
  tempatLahir: string;
  tanggalLahir: string;
  jenisKelamin: 'L' | 'P';
  alamat: string;
  namaAyah?: string;
  namaIbu?: string;
  noHpOrtu?: string;
  tahunMasuk: string;
  tahunPelajaran?: string;
  classId?: string;
  className?: string;
  status: 'AKTIF' | 'MUTASI' | 'LULUS' | 'NONAKTIF';
  catatanMutasi?: string;
}

export interface Teacher extends BaseAuditFields {
  nama: string;
  nip?: string;
  nuptk?: string;
  jenisKelamin?: 'L' | 'P' | '';
  tempatLahir?: string;
  tanggalLahir?: string;
  jabatan: string;
  mataPelajaran?: string;
  pendidikan: string;
  pangkat?: string;
  golongan?: string;
  statusKepegawaian: 'PNS' | 'PPPK' | 'HONORER' | 'GTT';
  noHp?: string;
  email?: string;
  alamat?: string;
  dokumenUrl?: string;
  dokumenNama?: string;
  riwayatPekerjaan?: string;
  status: 'AKTIF' | 'CUTI' | 'PENSIUN' | 'MUTASI';
}

export interface Staff extends BaseAuditFields {
  nama: string;
  nip?: string;
  nuptk?: string;
  jabatan: string;
  pendidikan: string;
  pangkat?: string;
  golongan?: string;
  statusKepegawaian: 'PNS' | 'PPPK' | 'HONORER' | 'PTT';
  noHp?: string;
  alamat?: string;
  dokumenUrl?: string;
  dokumenNama?: string;
  riwayatPekerjaan?: string;
  status: 'AKTIF' | 'CUTI' | 'PENSIUN' | 'MUTASI';
}

export interface SchoolClass extends BaseAuditFields {
  namaKelas: string;
  tingkat: 'VII' | 'VIII' | 'IX';
  rombel: string;
  schoolYearId: string;
  schoolYearName?: string;
  waliKelasId?: string;
  waliKelasNama?: string;
  kapasitas?: number;
  status: 'AKTIF' | 'ARSIP';
}

export interface SchoolYear extends BaseAuditFields {
  nama: string;
  semester: 'GANJIL' | 'GENAP';
  tanggalMulai?: string;
  tanggalSelesai?: string;
  isActive: boolean;
  status: 'AKTIF' | 'SELESAI' | 'RENCANA';
}

export interface SchoolSetting extends BaseAuditFields {
  namaSekolah: string;
  npsn: string;
  alamat: string;
  desa?: string;
  kecamatan?: string;
  kabupaten: string;
  provinsi: string;
  email?: string;
  telepon?: string;
  kepalaSekolah: string;
  nipKepalaSekolah?: string;
  tahunPelajaranAktif?: string;
  logoUrl?: string;
  kopInstansiAtas?: string;
  kopDinas?: string;
  formatNomorSurat: string;
  kodeSatker?: string;
  status: 'AKTIF';
}

export interface IncomingLetter extends BaseAuditFields {
  nomorAgenda: string;
  nomorSurat: string;
  tanggalSurat: string;
  tanggalDiterima: string;
  pengirim: string;
  perihal: string;
  kategori: string;
  fileUrl?: string;
  fileName?: string;
  riwayatPenanganan?: string;
  status: 'BARU' | 'DIDISPOSISI' | 'DIPROSES' | 'SELESAI';
}

export interface OutgoingLetter extends BaseAuditFields {
  nomorUrut?: number;
  nomorSurat: string;
  jenisSurat: string;
  tanggalSurat: string;
  tujuan: string;
  perihal: string;
  lampiran?: string;
  isiSurat: string;
  penandatanganNama?: string;
  penandatanganNip?: string;
  approvedBy?: string;
  approvedByName?: string;
  approvalNote?: string;
  archiveId?: string;
  status: 'DRAFT' | 'MENUNGGU_PERSETUJUAN' | 'REVISI' | 'DISETUJUI' | 'DIARSIPKAN' | 'DITOLAK';
}

export interface Disposition extends BaseAuditFields {
  incomingLetterId: string;
  nomorAgenda: string;
  perihalSurat: string;
  instruksi: string;
  sifat: 'BIASA' | 'PENTING' | 'SEGERA' | 'RAHASIA';
  penerimaUid?: string;
  penerimaNama: string;
  tenggatWaktu: string;
  followUpNote?: string;
  status: 'BARU' | 'DIPROSES' | 'SELESAI';
}

export interface ArchiveItem extends BaseAuditFields {
  judul: string;
  kategori: string;
  tahun: string;
  nomorDokumen?: string;
  keterangan?: string;
  fileUrl?: string;
  fileName?: string;
  fileType?: string;
  accessLevel: 'SEMUA_STAF' | 'PIMPINAN_TU' | 'TERBATAS';
  status: 'AKTIF' | 'DIARSIPKAN';
}

export interface InventoryItem extends BaseAuditFields {
  kodeBarang: string;
  namaBarang: string;
  kategori: string;
  jumlah: number;
  satuan?: string;
  tahunPengadaan: string;
  sumberPengadaan: string;
  kondisi: 'BAIK' | 'RUSAK_RINGAN' | 'RUSAK_BERAT';
  lokasi: string;
  penanggungJawab: string;
  riwayatPemeliharaan?: string;
  status: 'AKTIF' | 'DIHAPUSBUKUKAN';
}

export interface FinanceRecord extends BaseAuditFields {
  jenis: 'PEMASUKAN' | 'PENGELUARAN';
  kategori: string;
  nomorBukti: string;
  tanggal: string;
  uraian: string;
  nominal: number;
  fileUrl?: string;
  fileName?: string;
  status: 'TERCATAT' | 'TERVERIFIKASI';
}

export interface AttendanceRecord extends BaseAuditFields {
  tanggal: string;
  personId: string;
  personNama: string;
  personType: 'GURU' | 'PEGAWAI';
  jamMasuk?: string;
  jamPulang?: string;
  status: 'HADIR' | 'IZIN' | 'SAKIT' | 'DINAS_LUAR' | 'CUTI' | 'TIDAK_HADIR';
  keterangan?: string;
}

export interface TaskItem extends BaseAuditFields {
  judul: string;
  instruksi: string;
  assigneeUid: string;
  assigneeNama: string;
  tenggatWaktu: string;
  prioritas: 'RENDAH' | 'SEDANG' | 'TINGGI';
  resultNote?: string;
  resultFileUrl?: string;
  resultFileName?: string;
  reviewNote?: string;
  status: 'BARU' | 'DIKERJAKAN' | 'MENUNGGU_PEMERIKSAAN' | 'REVISI' | 'SELESAI';
}

export interface NotificationItem extends BaseAuditFields {
  judul: string;
  pesan: string;
  kategori: string;
  targetUid?: string;
  targetRole: string;
  isRead: boolean;
  status: 'AKTIF';
}

export interface ActivityLog extends BaseAuditFields {
  actorUid: string;
  actorName: string;
  actorRole: string;
  action: string;
  module: string;
  targetId?: string;
  detail: string;
  status: 'SUKSES' | 'DITOLAK';
}

export interface DocumentTemplate extends BaseAuditFields {
  nama: string;
  kodeJenis: string;
  perihalDefault: string;
  isiDefault: string;
  status: 'AKTIF' | 'NONAKTIF';
}

export interface BackupSnapshot extends BaseAuditFields {
  judul: string;
  ringkasan: string;
  totalDokumen: number;
  koleksiTercakup: string;
  status: 'SELESAI' | 'DIPULIHKAN';
}

export interface ImportLog extends BaseAuditFields {
  dataType: 'GURU' | 'SISWA';
  fileName: string;
  fileFormat: 'EXCEL' | 'WORD';
  duplicateMode: 'SKIP' | 'UPDATE';
  importedByUid: string;
  importedByName: string;
  importedByRole: string;
  totalRead: number;
  totalAdded: number;
  totalUpdated: number;
  totalSkipped: number;
  totalFailed: number;
  failureReasons?: string;
  status: 'SELESAI' | 'SEBAGIAN' | 'GAGAL';
}

export type ModuleKey =
  | 'dashboard'
  | 'students'
  | 'import_students'
  | 'teachers'
  | 'import_teachers'
  | 'staff'
  | 'classes'
  | 'incoming_letters'
  | 'outgoing_letters'
  | 'dispositions'
  | 'archives'
  | 'inventory'
  | 'finances'
  | 'attendance'
  | 'tasks'
  | 'reports'
  | 'users'
  | 'settings'
  | 'activity_logs'
  | 'profile';

export function canImportMasterData(user: UserProfile | null): boolean {
  if (!user || !user.isActive) return false;
  return user.role === 'SUPER_ADMIN' || user.role === 'KEPALA_TU' || user.role === 'OPERATOR';
}

export function canViewModule(user: UserProfile | null, module: ModuleKey): boolean {
  if (!user || !user.isActive) return false;
  const { role, canAccessFinance } = user;
  if (role === 'SUPER_ADMIN') return true;
  switch (module) {
    case 'users':
      return false;
    case 'import_teachers':
    case 'import_students':
      return role === 'KEPALA_TU' || role === 'OPERATOR';
    case 'finances':
      return role === 'KEPALA_SEKOLAH' || role === 'KEPALA_TU' || (role === 'STAF_TU' && canAccessFinance);
    case 'activity_logs':
      return role === 'KEPALA_SEKOLAH' || role === 'KEPALA_TU';
    case 'settings':
      return role === 'KEPALA_TU' || role === 'OPERATOR';
    default:
      return true;
  }
}

export function canCreateOrEditModule(user: UserProfile | null, module: ModuleKey): boolean {
  if (!user || !user.isActive) return false;
  const { role, canAccessFinance } = user;
  if (role === 'SUPER_ADMIN') return true;
  switch (module) {
    case 'import_teachers':
    case 'import_students':
      return role === 'KEPALA_TU' || role === 'OPERATOR';
    case 'students':
    case 'teachers':
    case 'staff':
    case 'classes':
    case 'inventory':
    case 'attendance':
      return role === 'OPERATOR' || role === 'KEPALA_TU' || role === 'STAF_TU';
    case 'incoming_letters':
    case 'outgoing_letters':
      return role === 'KEPALA_TU' || role === 'STAF_TU';
    case 'dispositions':
      return role === 'KEPALA_SEKOLAH' || role === 'KEPALA_TU';
    case 'archives':
      return role === 'KEPALA_TU' || role === 'STAF_TU' || role === 'OPERATOR';
    case 'finances':
      return role === 'KEPALA_TU' || (role === 'STAF_TU' && canAccessFinance);
    case 'tasks':
      return role === 'KEPALA_SEKOLAH' || role === 'KEPALA_TU';
    case 'settings':
      return role === 'KEPALA_TU' || role === 'OPERATOR';
    default:
      return false;
  }
}

export function canDeleteInModule(user: UserProfile | null, module: ModuleKey): boolean {
  if (!user || !user.isActive) return false;
  const { role } = user;
  if (role === 'SUPER_ADMIN') return true;
  if (role === 'KEPALA_TU') {
    return ['students', 'teachers', 'staff', 'classes', 'incoming_letters', 'outgoing_letters', 'archives', 'inventory', 'finances', 'attendance', 'tasks'].includes(module);
  }
  if (role === 'OPERATOR') {
    return ['students', 'teachers', 'staff', 'classes'].includes(module);
  }
  if (role === 'KEPALA_SEKOLAH') {
    return module === 'dispositions';
  }
  return false;
}
