import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Copy,
  Edit2,
  Loader2,
  Mail,
  Power,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { auth, db } from '../firebase';
import {
  cleanStr,
  createDocument,
  deleteDocument,
  fetchAllActivityLogs,
  listCollection,
  logActivity,
  updateDocument,
} from '../services/firestoreService';
import {
  ActivityLog,
  ROLE_LABELS,
  UserInvite,
  UserProfile,
  UserRole,
} from '../types';
import {
  buildUnifiedUserRows,
  canModifyTargetAccount,
  computeInviteExpiration,
  filterUnifiedUsers,
  formatFirebaseErrorMessage,
  getInviteLifecycleStatus,
  InviteLifecycleStatus,
  isDuplicateUserEmail,
  SUPER_ADMIN_AUTH_PHRASE,
  UnifiedUserRow,
  validateAddUserInput,
  verifySuperAdminAuthorization,
} from '../utils/userManagementHelpers';
import {
  ConfirmDeleteModal,
  EmptyState,
  LoadingTableSkeleton,
  Modal,
  StatusLabel,
  useToast,
} from '../components/ui/SharedUI';

type ViewTab = 'ALL' | 'USERS' | 'INVITES';

function formatTimestamp(val: unknown): string {
  if (!val) return '-';
  if (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  const d = new Date(String(val));
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getInviteLifecycleLabel(status: InviteLifecycleStatus): string {
  switch (status) {
    case 'PENDING':
      return 'Pending';
    case 'ACCEPTED':
      return 'Accepted';
    case 'EXPIRED':
      return 'Expired';
    case 'REVOKED':
      return 'Revoked';
  }
}

const ROLE_OPTIONS: Array<{ value: UserRole; label: string; codeLabel: string }> = [
  { value: 'KEPALA_SEKOLAH', label: 'Kepala Sekolah', codeLabel: 'KEPALA_SEKOLAH' },
  { value: 'KEPALA_TU', label: 'Kepala Tata Usaha', codeLabel: 'KEPALA_TU' },
  { value: 'STAF_TU', label: 'Staf Tata Usaha', codeLabel: 'STAF_TU' },
  { value: 'OPERATOR', label: 'Operator Sekolah', codeLabel: 'OPERATOR (Operator Sekolah)' },
  { value: 'SUPER_ADMIN', label: 'Super Admin', codeLabel: 'SUPER_ADMIN' },
];

export const UsersManagementView: React.FC = () => {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const isAuthorizedSuperAdmin = Boolean(
    profile && profile.isActive && profile.role === 'SUPER_ADMIN'
  );

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [invites, setInvites] = useState<UserInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Synchronous submit guard against double-click / double-Enter
  const submitLockRef = useRef(false);

  // Tabs, Search & Filter states
  const [activeTab, setActiveTab] = useState<ViewTab>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [inviteLifecycleFilter, setInviteLifecycleFilter] = useState<string>('ALL');

  // Add User Modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addFormError, setAddFormError] = useState<string | null>(null);
  const [addForm, setAddForm] = useState({
    displayName: '',
    email: '',
    phone: '',
    jabatan: '',
    role: 'STAF_TU' as UserRole,
    statusAkun: 'AKTIF' as 'AKTIF' | 'NONAKTIF',
    keterangan: '',
    canAccessFinance: false,
  });
  const [addSuperConfirm, setAddSuperConfirm] = useState(false);
  const [addSuperPhrase, setAddSuperPhrase] = useState('');

  // Edit User / Invite Modal state
  const [editRow, setEditRow] = useState<UnifiedUserRow | null>(null);
  const [editForm, setEditForm] = useState({
    displayName: '',
    phone: '',
    jabatan: '',
    role: 'STAF_TU' as UserRole,
    isActive: true,
    keterangan: '',
    canAccessFinance: false,
  });
  const [editSuperConfirm, setEditSuperConfirm] = useState(false);
  const [editSuperPhrase, setEditSuperPhrase] = useState('');

  // Reset / Resend & Revoke Invite Modal state
  const [resetInviteRow, setResetInviteRow] = useState<UnifiedUserRow | null>(null);
  const [revokeInviteTarget, setRevokeInviteTarget] = useState<UserInvite | null>(null);
  const [deleteInviteTarget, setDeleteInviteTarget] = useState<UserInvite | null>(null);

  // User Activity Modal state
  const [activityRow, setActivityRow] = useState<UnifiedUserRow | null>(null);
  const [userLogs, setUserLogs] = useState<ActivityLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const loadData = useCallback(async () => {
    if (!isAuthorizedSuperAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [usrList, invList] = await Promise.all([
        listCollection<UserProfile>('users', [], 300),
        listCollection<UserInvite>('user_invites', [], 300),
      ]);
      setUsers(usrList);
      setInvites(invList);
    } catch (err) {
      showToast(formatFirebaseErrorMessage(err, 'Gagal memuat daftar pengguna.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [isAuthorizedSuperAdmin, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const unifiedRows = useMemo(() => buildUnifiedUserRows(users, invites), [users, invites]);

  const filteredRows = useMemo(() => {
    const base =
      activeTab === 'USERS'
        ? unifiedRows.filter((r) => r.source === 'USER')
        : unifiedRows;
    return filterUnifiedUsers(base, searchTerm, roleFilter, statusFilter);
  }, [unifiedRows, activeTab, searchTerm, roleFilter, statusFilter]);

  const filteredInvites = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return invites
      .filter((inv) => {
        const lifecycle = getInviteLifecycleStatus(inv);
        const matchSearch =
          !q ||
          inv.displayName.toLowerCase().includes(q) ||
          inv.email.toLowerCase().includes(q) ||
          (inv.jabatan || '').toLowerCase().includes(q) ||
          ROLE_LABELS[inv.role].toLowerCase().includes(q);
        const matchRole = roleFilter === 'ALL' || inv.role === roleFilter;
        const matchLifecycle =
          inviteLifecycleFilter === 'ALL' || lifecycle === inviteLifecycleFilter;
        return matchSearch && matchRole && matchLifecycle;
      })
      .sort((a, b) => a.email.localeCompare(b.email, 'id'));
  }, [invites, searchTerm, roleFilter, inviteLifecycleFilter]);

  const summary = useMemo(() => {
    const inviteStats = invites.reduce(
      (acc, inv) => {
        const lc = getInviteLifecycleStatus(inv);
        acc[lc] += 1;
        return acc;
      },
      { PENDING: 0, ACCEPTED: 0, EXPIRED: 0, REVOKED: 0 }
    );
    return {
      total: unifiedRows.length,
      activeUsers: unifiedRows.filter((r) => r.source === 'USER' && r.isActive).length,
      pendingInvites: inviteStats.PENDING,
      expiredOrRevoked: inviteStats.EXPIRED + inviteStats.REVOKED,
    };
  }, [unifiedRows, invites]);

  if (!isAuthorizedSuperAdmin) {
    return (
      <div className="bg-white border border-rose-200 rounded-xl p-6 sm:p-8 max-w-2xl mx-auto mt-4">
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-lg bg-rose-50 text-rose-700 shrink-0">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h2 className="text-base font-bold text-[#0F294A]">Akses Dibatasi</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Menu <strong>Manajemen User Full</strong> hanya dapat diakses dan dikelola oleh{' '}
              <strong>Super Admin</strong> SMP Negeri 4 Lahomi.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const openAddModal = () => {
    setAddFormError(null);
    setAddForm({
      displayName: '',
      email: '',
      phone: '',
      jabatan: '',
      role: 'STAF_TU',
      statusAkun: 'AKTIF',
      keterangan: '',
      canAccessFinance: false,
    });
    setAddSuperConfirm(false);
    setAddSuperPhrase('');
    setAddModalOpen(true);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || saving) return;

    setAddFormError(null);
    if (!profile || !profile.isActive || profile.role !== 'SUPER_ADMIN') {
      const msg = 'Hanya Super Admin aktif yang diizinkan menambahkan pengguna baru.';
      setAddFormError(msg);
      showToast(msg, 'error');
      return;
    }
    if (!auth.currentUser) {
      const msg = 'Sesi autentikasi Google tidak ditemukan. Silakan masuk ulang terlebih dahulu.';
      setAddFormError(msg);
      showToast(msg, 'error');
      return;
    }

    const validation = validateAddUserInput({
      displayName: addForm.displayName,
      email: addForm.email,
      phone: addForm.phone,
      jabatan: addForm.jabatan,
      keterangan: addForm.keterangan,
      role: addForm.role,
    });
    if (!validation.valid || !validation.normalizedEmail || !validation.normalizedRole) {
      const msg = validation.error || 'Data formulir tidak valid.';
      setAddFormError(msg);
      showToast(msg, 'error');
      return;
    }

    const email = validation.normalizedEmail;
    const targetRole = validation.normalizedRole;
    const displayName = cleanStr(addForm.displayName, 120);

    if (isDuplicateUserEmail(email, users, invites)) {
      const msg = `Email "${email}" sudah terdaftar atau sudah memiliki undangan di sistem. Gunakan tab Daftar Undangan untuk mengirim ulang atau mengedit akses.`;
      setAddFormError(msg);
      showToast(msg, 'error');
      return;
    }

    const authCheck = verifySuperAdminAuthorization(
      targetRole,
      false,
      addSuperConfirm,
      addSuperPhrase
    );
    if (!authCheck.valid) {
      const msg = authCheck.error || 'Otorisasi khusus Super Admin belum lengkap.';
      setAddFormError(msg);
      showToast(msg, 'error');
      return;
    }

    submitLockRef.current = true;
    setSaving(true);
    try {
      // Direct Firestore pre-flight checks so we never collide via setDoc overwrite
      const [existingUsersSnap, existingInviteSnap] = await Promise.all([
        getDocs(query(collection(db, 'users'), where('email', '==', email), limit(1))),
        getDoc(doc(db, 'user_invites', email)),
      ]);

      if (!existingUsersSnap.empty) {
        const msg = `Email "${email}" sudah terdaftar pada koleksi pengguna. Email yang sama tidak dapat didaftarkan dua kali.`;
        setAddFormError(msg);
        showToast(msg, 'error');
        return;
      }

      if (existingInviteSnap.exists()) {
        const existingInv = existingInviteSnap.data() as UserInvite;
        const lifecycle = getInviteLifecycleStatus(existingInv);
        const msg =
          lifecycle === 'PENDING'
            ? `Email "${email}" sudah memiliki undangan aktif (Pending). Gunakan fitur Kirim Ulang pada tab Daftar Undangan.`
            : lifecycle === 'ACCEPTED'
            ? `Undangan untuk "${email}" sudah pernah diterima sebelumnya (Accepted).`
            : `Email "${email}" pernah dibuat undangannya dengan status ${getInviteLifecycleLabel(lifecycle)}. Gunakan tombol Kirim Ulang / Aktifkan Ulang pada tab Daftar Undangan.`;
        setAddFormError(msg);
        showToast(msg, 'error');
        await loadData();
        return;
      }

      const willBeActive = addForm.statusAkun === 'AKTIF';
      const hasFinanceAccess =
        addForm.canAccessFinance ||
        ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'KEPALA_TU'].includes(targetRole);
      const { expiresAt, expiresAtMs } = computeInviteExpiration();

      await createDocument(
        'user_invites',
        {
          email: cleanStr(email, 160),
          displayName,
          role: targetRole,
          nip: '',
          phone: cleanStr(addForm.phone, 30),
          jabatan: cleanStr(addForm.jabatan, 80),
          keterangan: cleanStr(addForm.keterangan, 300),
          expiresAt,
          expiresAtMs,
          isActive: willBeActive,
          canAccessFinance: hasFinanceAccess,
          status: willBeActive ? 'MENUNGGU' : 'NONAKTIF',
        },
        email
      );

      await logActivity(
        profile,
        'TAMBAH_USER_BARU',
        'users',
        `Mendaftarkan undangan akun ${email} (${displayName}) sebagai ${ROLE_LABELS[targetRole]} [${addForm.statusAkun}]`,
        email
      );

      showToast(
        `Undangan akun ${displayName} (${email}) berhasil disimpan dengan status ${willBeActive ? 'Pending' : 'Nonaktif'}.`
      );
      setAddModalOpen(false);
      await loadData();
    } catch (err) {
      const msg = formatFirebaseErrorMessage(err, 'Gagal menyimpan undangan pengguna baru.');
      setAddFormError(msg);
      showToast(msg, 'error');
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  };

  const openEditModal = (row: UnifiedUserRow) => {
    setEditRow(row);
    setEditForm({
      displayName: row.displayName,
      phone: row.phone,
      jabatan: row.jabatan,
      role: row.role,
      isActive: row.isActive,
      keterangan: row.keterangan,
      canAccessFinance: row.canAccessFinance,
    });
    setEditSuperConfirm(false);
    setEditSuperPhrase('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || saving) return;
    if (!profile || !editRow) return;

    const cleanName = cleanStr(editForm.displayName, 120);
    if (cleanName.length < 2) {
      showToast('Nama lengkap minimal 2 karakter.', 'error');
      return;
    }

    const permCheck = canModifyTargetAccount(
      profile,
      editRow.email,
      editForm.role,
      editForm.isActive
    );
    if (!permCheck.allowed) {
      showToast(permCheck.reason || 'Aksi tidak diizinkan.', 'error');
      return;
    }

    const superAuth = verifySuperAdminAuthorization(
      editForm.role,
      editRow.role === 'SUPER_ADMIN',
      editSuperConfirm,
      editSuperPhrase
    );
    if (!superAuth.valid) {
      showToast(superAuth.error || 'Otorisasi khusus Super Admin diperlukan.', 'error');
      return;
    }

    const hasFinanceAccess =
      editForm.canAccessFinance ||
      ['SUPER_ADMIN', 'KEPALA_SEKOLAH', 'KEPALA_TU'].includes(editForm.role);

    submitLockRef.current = true;
    setSaving(true);
    try {
      if (editRow.source === 'USER' && editRow.userDoc) {
        await updateDocument('users', editRow.userDoc.id, {
          displayName: cleanName,
          phone: cleanStr(editForm.phone, 30),
          jabatan: cleanStr(editForm.jabatan, 80),
          keterangan: cleanStr(editForm.keterangan, 300),
          role: editForm.role,
          isActive: editForm.isActive,
          canAccessFinance: hasFinanceAccess,
          status: editForm.isActive ? 'AKTIF' : 'NONAKTIF',
        });

        if (editRow.inviteDoc) {
          await updateDocument('user_invites', editRow.inviteDoc.id, {
            displayName: cleanName,
            phone: cleanStr(editForm.phone, 30),
            jabatan: cleanStr(editForm.jabatan, 80),
            keterangan: cleanStr(editForm.keterangan, 300),
            role: editForm.role,
            isActive: editForm.isActive,
            canAccessFinance: hasFinanceAccess,
            status: editForm.isActive ? 'TERDAFTAR' : 'NONAKTIF',
          });
        }
      } else if (editRow.inviteDoc) {
        const exp = editForm.isActive ? computeInviteExpiration() : {};
        await updateDocument('user_invites', editRow.inviteDoc.id, {
          displayName: cleanName,
          phone: cleanStr(editForm.phone, 30),
          jabatan: cleanStr(editForm.jabatan, 80),
          keterangan: cleanStr(editForm.keterangan, 300),
          role: editForm.role,
          isActive: editForm.isActive,
          canAccessFinance: hasFinanceAccess,
          status: editForm.isActive ? 'MENUNGGU' : 'NONAKTIF',
          ...exp,
        });
      }

      const roleChanged = editRow.role !== editForm.role;
      const statusChanged = editRow.isActive !== editForm.isActive;
      const actionCode = roleChanged
        ? 'UBAH_PERAN_USER'
        : statusChanged
        ? editForm.isActive
          ? 'AKTIFKAN_USER'
          : 'NONAKTIFKAN_USER'
        : 'UBAH_AKSES_PENGGUNA';

      await logActivity(
        profile,
        actionCode,
        'users',
        `Memperbarui ${editRow.email}: peran=${ROLE_LABELS[editForm.role]}, status=${editForm.isActive ? 'AKTIF' : 'NONAKTIF'}`,
        editRow.userDoc?.id || editRow.email
      );

      showToast('Data pengguna dan hak akses berhasil diperbarui.');
      setEditRow(null);
      await loadData();
    } catch (err) {
      showToast(formatFirebaseErrorMessage(err, 'Gagal memperbarui pengguna.'), 'error');
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  };

  const handleQuickToggleStatus = async (row: UnifiedUserRow) => {
    if (submitLockRef.current || saving || !profile) return;
    const nextActive = !row.isActive;
    const permCheck = canModifyTargetAccount(profile, row.email, row.role, nextActive);
    if (!permCheck.allowed) {
      showToast(permCheck.reason || 'Akun tidak dapat dinonaktifkan.', 'error');
      return;
    }

    submitLockRef.current = true;
    setSaving(true);
    try {
      if (row.source === 'USER' && row.userDoc) {
        await updateDocument('users', row.userDoc.id, {
          isActive: nextActive,
          status: nextActive ? 'AKTIF' : 'NONAKTIF',
        });
        if (row.inviteDoc) {
          await updateDocument('user_invites', row.inviteDoc.id, {
            isActive: nextActive,
            status: nextActive ? 'TERDAFTAR' : 'NONAKTIF',
          });
        }
      } else if (row.inviteDoc) {
        const exp = nextActive ? computeInviteExpiration() : {};
        await updateDocument('user_invites', row.inviteDoc.id, {
          isActive: nextActive,
          status: nextActive ? 'MENUNGGU' : 'NONAKTIF',
          ...exp,
        });
      }

      await logActivity(
        profile,
        nextActive ? 'AKTIFKAN_USER' : 'NONAKTIFKAN_USER',
        'users',
        `${nextActive ? 'Mengaktifkan' : 'Menonaktifkan'} akun ${row.email} (${row.displayName})`,
        row.userDoc?.id || row.email
      );
      showToast(`Akun ${row.displayName} berhasil ${nextActive ? 'diaktifkan' : 'dinonaktifkan'}.`);
      await loadData();
    } catch (err) {
      showToast(formatFirebaseErrorMessage(err, 'Gagal mengubah status akun.'), 'error');
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  };

  const handleConfirmResetInvite = async () => {
    if (submitLockRef.current || saving) return;
    if (!profile || !resetInviteRow?.inviteDoc) return;
    const inv = resetInviteRow.inviteDoc;
    const { expiresAt, expiresAtMs } = computeInviteExpiration();
    submitLockRef.current = true;
    setSaving(true);
    try {
      await updateDocument('user_invites', inv.id, {
        isActive: true,
        status: 'MENUNGGU',
        expiresAt,
        expiresAtMs,
        lastInviteResetAt: new Date().toISOString(),
      });
      await logActivity(
        profile,
        'KIRIM_ULANG_UNDANGAN',
        'users',
        `Mengatur ulang & memperpanjang masa berlaku undangan ${inv.email} (${ROLE_LABELS[inv.role]})`,
        inv.email
      );
      showToast(
        `Undangan ${inv.email} diperpanjang 7 hari (status Pending) dan siap digunakan login.`
      );
      setResetInviteRow(null);
      await loadData();
    } catch (err) {
      showToast(formatFirebaseErrorMessage(err, 'Gagal mengirim ulang undangan.'), 'error');
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  };

  const handleRevokeInvite = async () => {
    if (submitLockRef.current || saving) return;
    if (!profile || !revokeInviteTarget) return;
    submitLockRef.current = true;
    setSaving(true);
    try {
      await updateDocument('user_invites', revokeInviteTarget.id, {
        isActive: false,
        status: 'DIBATALKAN',
      });
      await logActivity(
        profile,
        'BATALKAN_UNDANGAN',
        'users',
        `Membatalkan (Revoked) undangan akun ${revokeInviteTarget.email}`,
        revokeInviteTarget.email
      );
      showToast(`Undangan untuk ${revokeInviteTarget.email} berhasil dibatalkan (Revoked).`);
      setRevokeInviteTarget(null);
      await loadData();
    } catch (err) {
      showToast(formatFirebaseErrorMessage(err, 'Gagal membatalkan undangan.'), 'error');
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  };

  const handleCopyInviteInfo = async (inv: {
    displayName: string;
    email: string;
    role: UserRole;
  }) => {
    const appOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const text = `Undangan Resmi Akses SITAU SMP Negeri 4 Lahomi\nNama: ${inv.displayName}\nEmail Login Google: ${inv.email}\nPeran: ${ROLE_LABELS[inv.role]}\nTautan Aplikasi: ${appOrigin}\n\nSilakan buka tautan di atas dan masuk menggunakan akun Google "${inv.email}".`;
    try {
      await navigator.clipboard.writeText(text);
      showToast('Instruksi undangan login berhasil disalin ke papan klip.');
    } catch {
      showToast(
        'Tidak dapat menyalin otomatis. Bagikan tautan situs dan email terdaftar secara manual.',
        'info'
      );
    }
  };

  const handleDeletePendingInvite = async () => {
    if (submitLockRef.current || saving) return;
    if (!profile || !deleteInviteTarget) return;
    submitLockRef.current = true;
    setSaving(true);
    try {
      await deleteDocument('user_invites', deleteInviteTarget.id);
      await logActivity(
        profile,
        'HAPUS_UNDANGAN',
        'users',
        `Menghapus undangan akun ${deleteInviteTarget.email}`,
        deleteInviteTarget.email
      );
      showToast(`Undangan ${deleteInviteTarget.email} dihapus.`);
      setDeleteInviteTarget(null);
      await loadData();
    } catch (err) {
      showToast(formatFirebaseErrorMessage(err, 'Gagal menghapus undangan.'), 'error');
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  };

  const handleOpenActivity = async (row: UnifiedUserRow) => {
    setActivityRow(row);
    setLoadingLogs(true);
    try {
      const allLogs = await fetchAllActivityLogs(200);
      const targetUid = row.userDoc?.uid;
      const emailLower = row.email.toLowerCase();
      const nameLower = row.displayName.toLowerCase();
      const related = allLogs.filter(
        (log) =>
          (targetUid && log.actorUid === targetUid) ||
          log.targetId === row.userDoc?.id ||
          log.targetId === emailLower ||
          log.detail.toLowerCase().includes(emailLower) ||
          log.actorName.toLowerCase() === nameLower
      );
      setUserLogs(related.slice(0, 30));
    } catch (err) {
      showToast(formatFirebaseErrorMessage(err, 'Gagal memuat log aktivitas pengguna.'), 'error');
      setUserLogs([]);
    } finally {
      setLoadingLogs(false);
    }
  };

  const inviteToUnifiedRow = (inv: UserInvite): UnifiedUserRow => {
    const lifecycle = getInviteLifecycleStatus(inv);
    return {
      rowKey: `invite_${inv.id}`,
      source: 'INVITE',
      inviteDoc: inv,
      email: inv.email.trim().toLowerCase(),
      displayName: inv.displayName,
      phone: inv.phone || '',
      jabatan: inv.jabatan || '',
      keterangan: inv.keterangan || '',
      role: inv.role,
      canAccessFinance: Boolean(inv.canAccessFinance),
      isActive: lifecycle === 'PENDING',
      status:
        lifecycle === 'PENDING'
          ? 'MENUNGGU'
          : lifecycle === 'EXPIRED'
          ? 'KADALUWARSA'
          : lifecycle === 'ACCEPTED'
          ? 'AKTIF'
          : 'DIBATALKAN',
      inviteLifecycle: lifecycle,
      expiresAt: inv.expiresAt,
      createdAt: inv.createdAt,
      isPrimarySuperAdmin: false,
    };
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#0284C7]">
            <ShieldCheck className="w-4 h-4" />
            <span>Panel Otorisasi Super Admin</span>
          </div>
          <h2 className="text-lg font-bold text-[#0F294A]">MANAJEMEN USER FULL</h2>
          <p className="text-xs sm:text-sm text-slate-600">
            Kelola akun petugas, undangan login Google (`user_invites`), penetapan 5 peran, masa berlaku undangan, dan riwayat aktivitas.
          </p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#0F294A] hover:bg-[#173a68] rounded-xl transition-colors shadow-sm min-h-[44px] whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4 text-sky-300" />
          <span>TAMBAH USER BARU</span>
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500 font-medium">Total Terdaftar</p>
          <p className="text-2xl font-bold text-[#0F294A] tabular-nums mt-1">{summary.total}</p>
        </div>
        <div className="bg-white border border-emerald-200 rounded-xl p-4">
          <p className="text-xs text-emerald-700 font-medium">Pengguna Aktif</p>
          <p className="text-2xl font-bold text-emerald-900 tabular-nums mt-1">
            {summary.activeUsers}
          </p>
        </div>
        <div className="bg-white border border-amber-200 rounded-xl p-4">
          <p className="text-xs text-amber-700 font-medium">Undangan Pending</p>
          <p className="text-2xl font-bold text-amber-900 tabular-nums mt-1">
            {summary.pendingInvites}
          </p>
        </div>
        <div className="bg-white border border-rose-200 rounded-xl p-4">
          <p className="text-xs text-rose-700 font-medium">Expired / Revoked</p>
          <p className="text-2xl font-bold text-rose-900 tabular-nums mt-1">
            {summary.expiredOrRevoked}
          </p>
        </div>
      </div>

      {/* Main Panel: Tabs + Filters + Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        {/* View Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('ALL')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors min-h-[38px] ${
                activeTab === 'ALL'
                  ? 'bg-[#0F294A] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Semua ({unifiedRows.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('USERS')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors min-h-[38px] ${
                activeTab === 'USERS'
                  ? 'bg-[#0F294A] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Daftar Pengguna ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('INVITES')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors min-h-[38px] ${
                activeTab === 'INVITES'
                  ? 'bg-[#0F294A] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Daftar Undangan ({invites.length})
            </button>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F294A] border border-slate-200 rounded-lg hover:bg-slate-50 min-h-[36px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari nama atau email pengguna..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg min-h-[42px]"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            aria-label="Filter role"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[42px]"
          >
            <option value="ALL">Semua Role (5 Role)</option>
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          {activeTab === 'INVITES' ? (
            <select
              value={inviteLifecycleFilter}
              onChange={(e) => setInviteLifecycleFilter(e.target.value)}
              aria-label="Filter status undangan"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[42px]"
            >
              <option value="ALL">Semua Status Undangan</option>
              <option value="PENDING">Pending</option>
              <option value="ACCEPTED">Accepted</option>
              <option value="EXPIRED">Expired</option>
              <option value="REVOKED">Revoked</option>
            </select>
          ) : (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter status akun"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[42px]"
            >
              <option value="ALL">Semua Status Akun</option>
              <option value="AKTIF">AKTIF (Accepted)</option>
              <option value="MENUNGGU">Pending (Menunggu Login)</option>
              <option value="KADALUWARSA">Expired (Kedaluwarsa)</option>
              <option value="DIBATALKAN">Revoked (Dibatalkan)</option>
              <option value="NONAKTIF">NONAKTIF</option>
            </select>
          )}
        </div>

        {/* Content per Tab */}
        {loading ? (
          <LoadingTableSkeleton rows={5} />
        ) : activeTab === 'INVITES' ? (
          filteredInvites.length === 0 ? (
            <EmptyState
              title="Belum Ada Undangan"
              description="Tambahkan undangan baru menggunakan tombol TAMBAH USER BARU atau ubah filter pencarian."
              actionLabel="TAMBAH USER BARU"
              onAction={openAddModal}
            />
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-3 w-12">No</th>
                      <th className="py-3 px-3">Nama & Email Undangan</th>
                      <th className="py-3 px-3">Jabatan</th>
                      <th className="py-3 px-3">Role</th>
                      <th className="py-3 px-3">Status Undangan</th>
                      <th className="py-3 px-3">Berlaku Hingga</th>
                      <th className="py-3 px-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredInvites.map((inv, idx) => {
                      const lifecycle = getInviteLifecycleStatus(inv);
                      const lifecycleLabel = getInviteLifecycleLabel(lifecycle);
                      return (
                        <tr key={inv.id} className="hover:bg-slate-50/80 align-top">
                          <td className="py-3 px-3 font-mono text-xs text-slate-500 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-slate-900">{inv.displayName}</div>
                            <div className="text-xs font-mono text-slate-600">{inv.email}</div>
                            {inv.keterangan && (
                              <p className="text-xs text-slate-500 mt-0.5 max-w-xs">
                                {inv.keterangan}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-700">{inv.jabatan || '-'}</td>
                          <td className="py-3 px-3 text-xs font-semibold text-[#0F294A]">
                            {ROLE_LABELS[inv.role]}
                          </td>
                          <td className="py-3 px-3">
                            <StatusLabel value={lifecycleLabel.toUpperCase()} />
                            <span className="block text-[11px] text-slate-500 mt-0.5">
                              {lifecycle === 'PENDING' && 'Menunggu login Google'}
                              {lifecycle === 'ACCEPTED' && 'Sudah masuk & aktif'}
                              {lifecycle === 'EXPIRED' && 'Masa berlaku habis'}
                              {lifecycle === 'REVOKED' && 'Dibatalkan / nonaktif'}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-600 tabular-nums">
                            {inv.expiresAt ? formatTimestamp(inv.expiresAt) : 'Tanpa batas'}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              {lifecycle !== 'ACCEPTED' && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => setResetInviteRow(inviteToUnifiedRow(inv))}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0284C7] hover:bg-sky-50 rounded-lg"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  <span>Kirim Ulang</span>
                                </button>
                              )}
                              {lifecycle === 'PENDING' && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => setRevokeInviteTarget(inv)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  <span>Batalkan</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleCopyInviteInfo(inv)}
                                title="Salin instruksi login"
                                className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              {lifecycle !== 'ACCEPTED' && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => setDeleteInviteTarget(inv)}
                                  title="Hapus undangan"
                                  className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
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

              <div className="md:hidden space-y-3">
                {filteredInvites.map((inv, idx) => {
                  const lifecycle = getInviteLifecycleStatus(inv);
                  const lifecycleLabel = getInviteLifecycleLabel(lifecycle);
                  return (
                    <div
                      key={inv.id}
                      className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-mono text-slate-400">#{idx + 1}</p>
                          <h3 className="text-sm font-bold text-[#0F294A] truncate">
                            {inv.displayName}
                          </h3>
                          <p className="text-xs font-mono text-slate-600 break-all">{inv.email}</p>
                        </div>
                        <StatusLabel value={lifecycleLabel.toUpperCase()} />
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 pt-2 border-t border-slate-100">
                        <div>
                          <span className="text-slate-400 block">Role</span>
                          <span className="font-semibold text-[#0F294A]">
                            {ROLE_LABELS[inv.role]}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Berlaku Hingga</span>
                          <span className="font-medium text-slate-800">
                            {inv.expiresAt ? formatTimestamp(inv.expiresAt) : '-'}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                        {lifecycle !== 'ACCEPTED' && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => setResetInviteRow(inviteToUnifiedRow(inv))}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0284C7] bg-sky-50 rounded-lg min-h-[40px]"
                          >
                            <Send className="w-3.5 h-3.5" />
                            Kirim Ulang
                          </button>
                        )}
                        {lifecycle === 'PENDING' && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => setRevokeInviteTarget(inv)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 rounded-lg min-h-[40px]"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            Batalkan
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopyInviteInfo(inv)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg min-h-[40px]"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Salin Instruksi
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )
        ) : filteredRows.length === 0 ? (
          <EmptyState
            title="Tidak Ada Pengguna yang Cocok"
            description="Ubah kata kunci pencarian atau filter role/status, atau tambahkan akun petugas baru."
            actionLabel="TAMBAH USER BARU"
            onAction={openAddModal}
          />
        ) : (
          <>
            {/* Desktop 9-Column Table */}
            <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-3 w-12">No</th>
                    <th className="py-3 px-3">Nama Pengguna</th>
                    <th className="py-3 px-3">Email</th>
                    <th className="py-3 px-3">Nomor HP</th>
                    <th className="py-3 px-3">Jabatan</th>
                    <th className="py-3 px-3">Peran</th>
                    <th className="py-3 px-3">Status Akun</th>
                    <th className="py-3 px-3">Tanggal Dibuat</th>
                    <th className="py-3 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map((row, index) => (
                    <tr key={row.rowKey} className="hover:bg-slate-50/80 align-top">
                      <td className="py-3 px-3 font-mono text-xs text-slate-500 tabular-nums">
                        {index + 1}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-900">{row.displayName}</div>
                        {row.isPrimarySuperAdmin && (
                          <span className="inline-block text-[11px] font-semibold text-[#0284C7] mt-0.5">
                            Super Admin Utama (Dilindungi)
                          </span>
                        )}
                        {row.keterangan && (
                          <p className="text-xs text-slate-500 mt-0.5 max-w-xs">{row.keterangan}</p>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-700">{row.email}</td>
                      <td className="py-3 px-3 text-xs text-slate-700 tabular-nums">
                        {row.phone || '-'}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700">{row.jabatan || '-'}</td>
                      <td className="py-3 px-3">
                        <div className="text-xs font-semibold text-[#0F294A]">
                          {ROLE_LABELS[row.role]}
                        </div>
                        {row.role === 'STAF_TU' && row.canAccessFinance && (
                          <div className="text-[11px] text-emerald-700">Akses Keuangan</div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <StatusLabel value={row.status} />
                        {row.inviteLifecycle && row.source === 'INVITE' && (
                          <span className="block text-[11px] text-slate-500 mt-0.5">
                            {getInviteLifecycleLabel(row.inviteLifecycle)}
                            {row.inviteLifecycle === 'PENDING' && ' · Menunggu Login Google'}
                          </span>
                        )}
                        {row.source === 'USER' && row.isActive && (
                          <span className="block text-[11px] text-emerald-700 mt-0.5">
                            Accepted · Aktif
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {formatTimestamp(row.createdAt)}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(row)}
                            title="Edit Peran & Akses"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F294A] hover:bg-slate-100 rounded-lg"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>

                          {!row.isPrimarySuperAdmin && row.status !== 'DIBATALKAN' && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleQuickToggleStatus(row)}
                              title={row.isActive ? 'Nonaktifkan Akun' : 'Aktifkan Akun'}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg ${
                                row.isActive
                                  ? 'text-rose-700 hover:bg-rose-50'
                                  : 'text-emerald-700 hover:bg-emerald-50'
                              }`}
                            >
                              <Power className="w-3.5 h-3.5" />
                              <span>{row.isActive ? 'Nonaktifkan' : 'Aktifkan'}</span>
                            </button>
                          )}

                          {row.source === 'INVITE' && row.inviteDoc && (
                            <>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => setResetInviteRow(row)}
                                title="Kirim Ulang / Perpanjang Undangan"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0284C7] hover:bg-sky-50 rounded-lg"
                              >
                                <Mail className="w-3.5 h-3.5" />
                                <span>Kirim Ulang</span>
                              </button>
                              {row.inviteLifecycle === 'PENDING' && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => setRevokeInviteTarget(row.inviteDoc!)}
                                  title="Batalkan Undangan"
                                  className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                  <span>Batalkan</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => setDeleteInviteTarget(row.inviteDoc!)}
                                title="Hapus Undangan"
                                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => handleOpenActivity(row)}
                            title="Lihat Aktivitas Pengguna"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
                          >
                            <Activity className="w-3.5 h-3.5" />
                            <span>Aktivitas</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Android / Mobile Cards */}
            <div className="md:hidden space-y-3">
              {filteredRows.map((row, index) => (
                <div
                  key={row.rowKey}
                  className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-mono text-slate-400">#{index + 1}</p>
                      <h3 className="text-sm font-bold text-[#0F294A] truncate">
                        {row.displayName}
                      </h3>
                      <p className="text-xs font-mono text-slate-600 break-all">{row.email}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <StatusLabel value={row.status} />
                      {row.inviteLifecycle && row.source === 'INVITE' && (
                        <span className="block text-[10px] text-slate-500 mt-0.5">
                          {getInviteLifecycleLabel(row.inviteLifecycle)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 pt-2 border-t border-slate-100">
                    <div>
                      <span className="text-slate-400 block">Peran</span>
                      <span className="font-semibold text-[#0F294A]">{ROLE_LABELS[row.role]}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Nomor HP</span>
                      <span className="font-medium text-slate-800">{row.phone || '-'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Jabatan</span>
                      <span className="font-medium text-slate-800">{row.jabatan || '-'}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Dibuat</span>
                      <span className="font-medium text-slate-800">
                        {formatTimestamp(row.createdAt)}
                      </span>
                    </div>
                  </div>

                  {row.keterangan && (
                    <p className="text-xs text-slate-500 bg-slate-50 rounded-lg p-2">
                      {row.keterangan}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => openEditModal(row)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F294A] bg-slate-100 rounded-lg min-h-[40px]"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    {!row.isPrimarySuperAdmin && row.status !== 'DIBATALKAN' && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleQuickToggleStatus(row)}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg min-h-[40px] ${
                          row.isActive
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                        {row.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    )}
                    {row.source === 'INVITE' && row.inviteDoc && (
                      <>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => setResetInviteRow(row)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0284C7] bg-sky-50 rounded-lg min-h-[40px]"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          Kirim Ulang
                        </button>
                        {row.inviteLifecycle === 'PENDING' && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => setRevokeInviteTarget(row.inviteDoc!)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 rounded-lg min-h-[40px]"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            Batalkan
                          </button>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpenActivity(row)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 border border-slate-200 rounded-lg min-h-[40px]"
                    >
                      <Activity className="w-3.5 h-3.5" />
                      Aktivitas
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Modal: TAMBAH USER BARU */}
      <Modal
        open={addModalOpen}
        title="TAMBAH USER BARU — Undangan Akun Resmi SITAU"
        onClose={() => {
          if (!saving) setAddModalOpen(false);
        }}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="p-3 rounded-lg bg-sky-50 border border-sky-200 text-xs text-sky-900 leading-relaxed">
            <strong>Mekanisme Undangan Aman (Tanpa Admin SDK):</strong> Petugas didaftarkan ke daftar putih <span className="font-mono">user_invites</span> (berlaku 7 hari) dan masuk sendiri menggunakan <strong>Firebase Google Sign-In</strong> dengan akun Google resminya.
          </div>

          {addFormError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{addFormError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Lengkap *
              </label>
              <input
                required
                disabled={saving}
                value={addForm.displayName}
                onChange={(e) => setAddForm({ ...addForm, displayName: e.target.value })}
                placeholder="Contoh: Drs. H. Ahmad Fauzi"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg min-h-[42px]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email Google Aktif *
              </label>
              <input
                type="email"
                required
                disabled={saving}
                value={addForm.email}
                onChange={(e) => setAddForm({ ...addForm, email: e.target.value })}
                placeholder="nama.petugas@gmail.com"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg min-h-[42px] font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nomor HP
              </label>
              <input
                disabled={saving}
                value={addForm.phone}
                onChange={(e) => setAddForm({ ...addForm, phone: e.target.value })}
                placeholder="0812xxxxxxxx"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg min-h-[42px]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jabatan
              </label>
              <input
                disabled={saving}
                value={addForm.jabatan}
                onChange={(e) => setAddForm({ ...addForm, jabatan: e.target.value })}
                placeholder="Contoh: Kepala Tata Usaha"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg min-h-[42px]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Role Pengguna *
              </label>
              <select
                disabled={saving}
                value={addForm.role}
                onChange={(e) => {
                  const nextRole = e.target.value as UserRole;
                  setAddForm({ ...addForm, role: nextRole });
                  if (nextRole !== 'SUPER_ADMIN') {
                    setAddSuperConfirm(false);
                    setAddSuperPhrase('');
                  }
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[42px]"
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.codeLabel}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Status Undangan *
              </label>
              <select
                disabled={saving}
                value={addForm.statusAkun}
                onChange={(e) =>
                  setAddForm({
                    ...addForm,
                    statusAkun: e.target.value as 'AKTIF' | 'NONAKTIF',
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[42px]"
              >
                <option value="AKTIF">Pending (Siap Login Google)</option>
                <option value="NONAKTIF">Nonaktif (Tangguhkan Akses)</option>
              </select>
            </div>

            {addForm.role === 'STAF_TU' && (
              <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                <input
                  id="addCanFin"
                  type="checkbox"
                  disabled={saving}
                  checked={addForm.canAccessFinance}
                  onChange={(e) =>
                    setAddForm({ ...addForm, canAccessFinance: e.target.checked })
                  }
                  className="w-4 h-4 rounded"
                />
                <label htmlFor="addCanFin" className="text-sm text-slate-700">
                  Berikan izin akses modul Keuangan (Bendahara / Staf Keuangan)
                </label>
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Keterangan
              </label>
              <textarea
                rows={2}
                maxLength={300}
                disabled={saving}
                value={addForm.keterangan}
                onChange={(e) => setAddForm({ ...addForm, keterangan: e.target.value })}
                placeholder="Catatan tugas, SK penetapan, atau unit kerja petugas (opsional)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {addForm.role === 'SUPER_ADMIN' && (
            <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 space-y-2.5 text-xs text-amber-950">
              <div className="flex items-start gap-2 font-bold">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>Otorisasi Khusus Penambahan Super Admin</span>
              </div>
              <p className="leading-relaxed">
                Peran Super Admin memiliki akses penuh terhadap seluruh data sekolah, manajemen user, log audit, dan pengaturan keamanan.
              </p>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={saving}
                  checked={addSuperConfirm}
                  onChange={(e) => setAddSuperConfirm(e.target.checked)}
                  className="w-4 h-4 mt-0.5"
                />
                <span>
                  Saya memberi otorisasi penuh dan memastikan email ini milik administrator resmi SMP Negeri 4 Lahomi.
                </span>
              </label>
              <div>
                <label className="block font-semibold mb-1">
                  Ketik <span className="font-mono">{SUPER_ADMIN_AUTH_PHRASE}</span> untuk konfirmasi:
                </label>
                <input
                  disabled={saving}
                  value={addSuperPhrase}
                  onChange={(e) => setAddSuperPhrase(e.target.value)}
                  placeholder={SUPER_ADMIN_AUTH_PHRASE}
                  className="w-full px-3 py-2 text-xs font-mono border border-amber-300 rounded-lg bg-white"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              disabled={saving}
              onClick={() => setAddModalOpen(false)}
              className="px-4 py-2 text-sm font-medium border border-slate-300 rounded-lg min-h-[42px] disabled:opacity-50"
            >
              BATAL
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-[#0F294A] hover:bg-[#173a68] rounded-lg min-h-[42px] disabled:opacity-50"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{saving ? 'Menyimpan...' : 'SIMPAN'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal: Edit Peran, Status & Detail User */}
      <Modal
        open={Boolean(editRow)}
        title="Pengaturan Hak Akses & Profil Pengguna"
        onClose={() => {
          if (!saving) setEditRow(null);
        }}
        maxWidth="max-w-xl"
      >
        {editRow && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs">
              <div>
                <span className="text-slate-500 block">Email Akun</span>
                <span className="font-mono font-semibold text-[#0F294A]">{editRow.email}</span>
              </div>
              <StatusLabel value={editRow.status} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Lengkap *
                </label>
                <input
                  required
                  disabled={saving}
                  value={editForm.displayName}
                  onChange={(e) => setEditForm({ ...editForm, displayName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg min-h-[42px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor HP</label>
                <input
                  disabled={saving}
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg min-h-[42px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Jabatan</label>
                <input
                  disabled={saving}
                  value={editForm.jabatan}
                  onChange={(e) => setEditForm({ ...editForm, jabatan: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg min-h-[42px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Role Pengguna *
                </label>
                <select
                  value={editForm.role}
                  disabled={saving || editRow.isPrimarySuperAdmin}
                  onChange={(e) => {
                    const nextRole = e.target.value as UserRole;
                    setEditForm({ ...editForm, role: nextRole });
                    if (nextRole !== 'SUPER_ADMIN') {
                      setEditSuperConfirm(false);
                      setEditSuperPhrase('');
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[42px] disabled:bg-slate-100"
                >
                  {ROLE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.codeLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Status Akun *
                </label>
                <select
                  value={editForm.isActive ? 'AKTIF' : 'NONAKTIF'}
                  disabled={saving || editRow.isPrimarySuperAdmin}
                  onChange={(e) =>
                    setEditForm({ ...editForm, isActive: e.target.value === 'AKTIF' })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-h-[42px] disabled:bg-slate-100"
                >
                  <option value="AKTIF">AKTIF</option>
                  <option value="NONAKTIF">NONAKTIF (Cabut Akses)</option>
                </select>
              </div>

              {editForm.role === 'STAF_TU' && (
                <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                  <input
                    id="editCanFin"
                    type="checkbox"
                    disabled={saving}
                    checked={editForm.canAccessFinance}
                    onChange={(e) =>
                      setEditForm({ ...editForm, canAccessFinance: e.target.checked })
                    }
                    className="w-4 h-4 rounded"
                  />
                  <label htmlFor="editCanFin" className="text-sm text-slate-700">
                    Izinkan akses modul Keuangan
                  </label>
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Keterangan
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  disabled={saving}
                  value={editForm.keterangan}
                  onChange={(e) => setEditForm({ ...editForm, keterangan: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {editForm.role === 'SUPER_ADMIN' && editRow.role !== 'SUPER_ADMIN' && (
              <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 space-y-2.5 text-xs text-amber-950">
                <div className="flex items-start gap-2 font-bold">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>Otorisasi Khusus Promosi ke Super Admin</span>
                </div>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={saving}
                    checked={editSuperConfirm}
                    onChange={(e) => setEditSuperConfirm(e.target.checked)}
                    className="w-4 h-4 mt-0.5"
                  />
                  <span>
                    Saya menyetujui promosi akun ini menjadi Super Admin dengan hak kendali penuh sistem.
                  </span>
                </label>
                <div>
                  <label className="block font-semibold mb-1">
                    Ketik <span className="font-mono">{SUPER_ADMIN_AUTH_PHRASE}</span>:
                  </label>
                  <input
                    disabled={saving}
                    value={editSuperPhrase}
                    onChange={(e) => setEditSuperPhrase(e.target.value)}
                    placeholder={SUPER_ADMIN_AUTH_PHRASE}
                    className="w-full px-3 py-2 text-xs font-mono border border-amber-300 rounded-lg bg-white"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditRow(null)}
                className="px-4 py-2 text-sm border border-slate-300 rounded-lg min-h-[42px]"
              >
                BATAL
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-[#0F294A] hover:bg-[#173a68] rounded-lg min-h-[42px] disabled:opacity-50"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{saving ? 'Menyimpan...' : 'SIMPAN'}</span>
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal: Kirim Ulang / Perpanjang Undangan */}
      <Modal
        open={Boolean(resetInviteRow)}
        title="Kirim Ulang & Perpanjang Undangan Akun"
        onClose={() => {
          if (!saving) setResetInviteRow(null);
        }}
        maxWidth="max-w-lg"
      >
        {resetInviteRow && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
              <p>
                <strong>Nama:</strong> {resetInviteRow.displayName}
              </p>
              <p>
                <strong>Email Login Google:</strong>{' '}
                <span className="font-mono">{resetInviteRow.email}</span>
              </p>
              <p>
                <strong>Peran Ditetapkan:</strong> {ROLE_LABELS[resetInviteRow.role]}
              </p>
              {resetInviteRow.expiresAt && (
                <p>
                  <strong>Masa Berlaku Saat Ini:</strong>{' '}
                  {formatTimestamp(resetInviteRow.expiresAt)}
                </p>
              )}
              {resetInviteRow.inviteDoc?.lastInviteResetAt && (
                <p className="text-slate-500">
                  Terakhir dikirim ulang:{' '}
                  {formatTimestamp(resetInviteRow.inviteDoc.lastInviteResetAt)}
                </p>
              )}
            </div>

            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Tindakan ini mengaktifkan kembali status undangan menjadi <strong>Pending (MENUNGGU)</strong> dan memperpanjang masa berlaku 7 hari ke depan agar petugas dapat login menggunakan Google.
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => handleCopyInviteInfo(resetInviteRow)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0284C7] bg-sky-50 border border-sky-200 rounded-lg hover:bg-sky-100 min-h-[40px]"
              >
                <Copy className="w-3.5 h-3.5" />
                Salin Instruksi Undangan
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setResetInviteRow(null)}
                  className="px-4 py-2 text-sm border border-slate-300 rounded-lg min-h-[40px]"
                >
                  BATAL
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleConfirmResetInvite}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#173a68] min-h-[40px] disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>{saving ? 'Memproses...' : 'Perpanjang & Aktifkan'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Batalkan Undangan (Revoke) */}
      <Modal
        open={Boolean(revokeInviteTarget)}
        title="Batalkan Undangan Pengguna"
        onClose={() => {
          if (!saving) setRevokeInviteTarget(null);
        }}
        maxWidth="max-w-md"
      >
        {revokeInviteTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-lg bg-rose-50 text-rose-700 shrink-0">
                <Ban className="w-5 h-5" />
              </div>
              <div className="text-sm text-slate-600 leading-relaxed">
                Apakah Anda yakin ingin membatalkan undangan untuk{' '}
                <strong className="text-slate-900">{revokeInviteTarget.displayName}</strong> (
                <span className="font-mono text-xs">{revokeInviteTarget.email}</span>)? Status akan diubah menjadi <strong>Revoked (Dibatalkan)</strong> dan email tersebut tidak dapat mengaktifkan akun sebelum dikirim ulang.
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                disabled={saving}
                onClick={() => setRevokeInviteTarget(null)}
                className="px-4 py-2 text-sm border border-slate-300 rounded-lg min-h-[40px]"
              >
                BATAL
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleRevokeInvite}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg min-h-[40px] disabled:opacity-50"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{saving ? 'Membatalkan...' : 'Ya, Batalkan Undangan'}</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal: Aktivitas Pengguna */}
      <Modal
        open={Boolean(activityRow)}
        title={`Riwayat Aktivitas — ${activityRow?.displayName || ''}`}
        onClose={() => setActivityRow(null)}
        maxWidth="max-w-2xl"
      >
        {activityRow && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
              <Users className="w-4 h-4 text-[#0284C7]" />
              <span className="font-mono">{activityRow.email}</span>
              <span>·</span>
              <span className="font-semibold text-[#0F294A]">
                {ROLE_LABELS[activityRow.role]}
              </span>
            </div>

            {loadingLogs ? (
              <LoadingTableSkeleton rows={4} />
            ) : userLogs.length === 0 ? (
              <EmptyState
                title="Belum Ada Aktivitas Tercatat"
                description="Pengguna ini belum memiliki catatan aktivitas atau belum pernah login ke sistem."
              />
            ) : (
              <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {userLogs.map((log) => (
                  <div key={log.id} className="p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#0F294A]">
                        {log.action} · {log.module}
                      </span>
                      <span className="text-slate-500 tabular-nums">
                        {formatTimestamp(log.createdAt)}
                      </span>
                    </div>
                    <p className="text-slate-700">{log.detail}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(deleteInviteTarget)}
        itemName={
          deleteInviteTarget
            ? `undangan akun ${deleteInviteTarget.displayName} (${deleteInviteTarget.email})`
            : ''
        }
        loading={saving}
        onCancel={() => setDeleteInviteTarget(null)}
        onConfirm={handleDeletePendingInvite}
      />
    </div>
  );
};
