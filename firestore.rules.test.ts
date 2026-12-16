/**
 * Spesifikasi Pengujian Aturan Keamanan Firestore (Dirty Dozen Adversarial Suite)
 * Untuk dijalankan terhadap Firebase Emulator Suite bila tersedia.
 */
export interface SecurityTestCase {
  id: string;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  description: string;
}

export const DIRTY_DOZEN_SECURITY_TESTS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Unauthenticated Read',
    collection: 'students',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'Menolak permintaan baca siswa tanpa autentikasi Firebase.'
  },
  {
    id: 'DD-02',
    name: 'Unverified Email Spoof',
    collection: 'students',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'Menolak akses meski email cocok jika email_verified bernilai false.'
  },
  {
    id: 'DD-03',
    name: 'Unauthorized Self-Registration',
    collection: 'users',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Menolak pendaftaran akun mandiri tanpa entri undangan resmi di user_invites.'
  },
  {
    id: 'DD-04',
    name: 'Privilege Escalation Update',
    collection: 'users',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Menolak staf TU menaikkan role sendiri menjadi SUPER_ADMIN atau mengaktifkan akses keuangan.'
  },
  {
    id: 'DD-05',
    name: 'Shadow Ghost Field Injection',
    collection: 'students',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Menolak field tersembunyi di luar skema whitelist hasOnly().'
  },
  {
    id: 'DD-06',
    name: 'ID Poisoning (>128 chars / invalid chars)',
    collection: 'students',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Menolak ID dokumen yang melebihi batas atau mengandung karakter berbahaya.'
  },
  {
    id: 'DD-07',
    name: 'Timestamp Forgery',
    collection: 'incoming_letters',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Menolak createdAt/updatedAt yang tidak cocok dengan request.time server.'
  },
  {
    id: 'DD-08',
    name: 'Finance Unauthorized Read',
    collection: 'finances',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Menolak operator atau staf TU tanpa izin canAccessFinance membaca data keuangan.'
  },
  {
    id: 'DD-09',
    name: 'Fake Outgoing Letter Approval',
    collection: 'outgoing_letters',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Menolak staf TU mengubah status surat keluar menjadi DISETUJUI.'
  },
  {
    id: 'DD-10',
    name: 'Archived Letter Tampering',
    collection: 'outgoing_letters',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Menolak pengeditan surat keluar yang sudah berstatus DIARSIPKAN.'
  },
  {
    id: 'DD-11',
    name: 'Audit Log Erasure',
    collection: 'activity_logs',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
    description: 'Menolak penghapusan atau pembaruan log aktivitas sistem.'
  },
  {
    id: 'DD-12',
    name: 'Restricted Archive Scrape',
    collection: 'archives',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'Menolak operator membaca arsip berlevel TERBATAS milik pimpinan.'
  }
];
