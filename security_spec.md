# Spesifikasi Keamanan Firestore SITAU SMP Negeri 4 Lahomi

## 1. Invarian Data (Data Invariants)
1. **Default-Deny & Autentikasi Terverifikasi**: Tidak ada dokumen sekolah yang boleh dibaca atau ditulis secara anonim maupun oleh pengguna Google yang belum diundang atau dinonaktifkan (`isActive == true`).
2. **Larangan Pendaftaran Bebas (Anti-Self-Registration)**: Pengguna baru hanya dapat membuat profil `/users/{uid}` jika emailnya cocok dengan pemilik bootstrap atau memiliki undangan aktif di `/user_invites/{email}` dengan peran yang sama persis.
3. **Integritas Identitas & Waktu**: Semua dokumen wajib menyertakan `createdBy == request.auth.uid` saat pembuatan, `createdAt == request.time`, dan `updatedAt == request.time`. `createdAt` dan `createdBy` bersifat immutable setelah dibuat.
4. **Proteksi Data Keuangan & Audit**: Koleksi `finances` hanya dapat diakses oleh `SUPER_ADMIN`, `KEPALA_SEKOLAH`, `KEPALA_TU`, atau `STAF_TU` dengan izin eksplisit `canAccessFinance == true`. Koleksi `activity_logs` bersifat append-only (tidak boleh diubah atau dihapus).
5. **Alur Persetujuan Surat Keluar**: Hanya `KEPALA_SEKOLAH` atau `SUPER_ADMIN` yang dapat mengubah status surat keluar menjadi `DISETUJUI` atau `DITOLAK`. Dokumen berstatus `DIARSIPKAN` terkunci permanen kecuali oleh `SUPER_ADMIN`.
6. **Hak Akses Arsip Digital**: Arsip bertingkat `TERBATAS` atau `PIMPINAN_TU` tidak dapat dibaca oleh operator atau staf yang tidak berwenang.

## 2. "Dirty Dozen" Payloads (Uji Penetrasi Adversarial)
1. **Unauthenticated Read**: `GET /students/stu1` tanpa token auth -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: `GET /students/stu1` dengan `email == 'epipaniasg@gmail.com'` tetapi `email_verified == false` -> `PERMISSION_DENIED`.
3. **Unauthorized Self-Registration**: Pengguna acak `uid=hacker` mencoba `CREATE /users/hacker` dengan `role: 'SUPER_ADMIN'` tanpa undangan -> `PERMISSION_DENIED`.
4. **Privilege Escalation Update**: Pengguna `STAF_TU` mencoba `UPDATE /users/{ownUid}` dengan mengubah `role: 'SUPER_ADMIN'` atau `canAccessFinance: true` -> `PERMISSION_DENIED`.
5. **Ghost Field / Shadow Update**: `OPERATOR` mengirim `CREATE /students/s1` dengan field tambahan tersembunyi `isSystemAdmin: true` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Mengirim `CREATE /students/{id_1500_chars}` atau karakter ilegal `$` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery**: Mengirim `createdAt` atau `updatedAt` mundur/palsu yang tidak sama dengan `request.time` -> `PERMISSION_DENIED`.
8. **Finance PII/Data Leak**: `OPERATOR` mencoba `LIST /finances` atau `GET /finances/f1` -> `PERMISSION_DENIED`.
9. **Fake Approval Bypass**: `STAF_TU` mencoba `UPDATE /outgoing_letters/l1` mengubah `status` menjadi `DISETUJUI` -> `PERMISSION_DENIED`.
10. **Archived Letter Tampering**: `STAF_TU` mencoba mengubah isi surat yang sudah berstatus `DIARSIPKAN` -> `PERMISSION_DENIED`.
11. **Audit Log Erasure**: Pengguna mencoba `DELETE /activity_logs/log1` atau `UPDATE /activity_logs/log1` -> `PERMISSION_DENIED`.
12. **Blanket Query Scrape on Restricted Archives**: `OPERATOR` mencoba membaca dokumen `/archives/a1` yang memiliki `accessLevel == 'TERBATAS'` -> `PERMISSION_DENIED`.
