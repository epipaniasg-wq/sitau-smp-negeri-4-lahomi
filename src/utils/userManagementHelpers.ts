import { BOOTSTRAP_ADMIN_EMAIL } from '../firebase';
import { ROLE_LABELS, UserInvite, UserProfile, UserRole } from '../types';

export type InviteLifecycleStatus = 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';

export type UnifiedUserStatus =
  | 'AKTIF'
  | 'MENUNGGU'
  | 'KADALUWARSA'
  | 'DIBATALKAN'
  | 'NONAKTIF';

export interface UnifiedUserRow {
  rowKey: string;
  source: 'USER' | 'INVITE';
  userDoc?: UserProfile;
  inviteDoc?: UserInvite;
  email: string;
  displayName: string;
  phone: string;
  jabatan: string;
  keterangan: string;
  role: UserRole;
  canAccessFinance: boolean;
  isActive: boolean;
  status: UnifiedUserStatus;
  inviteLifecycle?: InviteLifecycleStatus;
  expiresAt?: string;
  createdAt?: unknown;
  isPrimarySuperAdmin: boolean;
}

export const SUPER_ADMIN_AUTH_PHRASE = 'SETUJU SUPER ADMIN';
export const INVITE_TTL_DAYS = 7;

const CANONICAL_ROLES: readonly UserRole[] = [
  'SUPER_ADMIN',
  'KEPALA_SEKOLAH',
  'KEPALA_TU',
  'STAF_TU',
  'OPERATOR',
];

export function normalizeUserRole(raw: string): UserRole | null {
  const upper = raw.trim().toUpperCase();
  if (upper === 'OPERATOR_SEKOLAH') return 'OPERATOR';
  if ((CANONICAL_ROLES as readonly string[]).includes(upper)) {
    return upper as UserRole;
  }
  return null;
}

export function computeInviteExpiration(
  days = INVITE_TTL_DAYS,
  nowMs = Date.now()
): { expiresAt: string; expiresAtMs: number } {
  const expiresAtMs = nowMs + days * 24 * 60 * 60 * 1000;
  return {
    expiresAt: new Date(expiresAtMs).toISOString(),
    expiresAtMs,
  };
}

export function isInviteExpired(invite: UserInvite, nowMs = Date.now()): boolean {
  if (invite.status !== 'MENUNGGU') return false;
  if (typeof invite.expiresAtMs === 'number' && invite.expiresAtMs > 0) {
    return invite.expiresAtMs <= nowMs;
  }
  if (invite.expiresAt) {
    const parsed = Date.parse(invite.expiresAt);
    if (!Number.isNaN(parsed)) {
      return parsed <= nowMs;
    }
  }
  return false;
}

export function getInviteLifecycleStatus(
  invite: UserInvite,
  nowMs = Date.now()
): InviteLifecycleStatus {
  if (invite.status === 'TERDAFTAR') return 'ACCEPTED';
  if (invite.status === 'DIBATALKAN' || invite.status === 'NONAKTIF' || !invite.isActive) {
    return 'REVOKED';
  }
  if (isInviteExpired(invite, nowMs)) return 'EXPIRED';
  return 'PENDING';
}

export function isValidEmailFormat(email: string): boolean {
  return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email.trim().toLowerCase());
}

export function isDuplicateUserEmail(
  rawEmail: string,
  users: UserProfile[],
  invites: UserInvite[],
  excludeInviteId?: string
): boolean {
  const normalized = rawEmail.trim().toLowerCase();
  if (!normalized) return false;
  if (users.some((u) => u.email.trim().toLowerCase() === normalized)) return true;
  if (
    invites.some(
      (inv) =>
        inv.id !== excludeInviteId && inv.email.trim().toLowerCase() === normalized
    )
  ) {
    return true;
  }
  return false;
}

export function validateAddUserInput(input: {
  displayName: string;
  email: string;
  phone: string;
  jabatan: string;
  keterangan: string;
  role: string;
}): { valid: boolean; error?: string; normalizedRole?: UserRole; normalizedEmail?: string } {
  const cleanName = input.displayName.trim();
  if (cleanName.length < 2) {
    return { valid: false, error: 'Nama lengkap minimal 2 karakter.' };
  }
  if (cleanName.length > 120) {
    return { valid: false, error: 'Nama lengkap maksimal 120 karakter.' };
  }
  const normalizedEmail = input.email.trim().toLowerCase();
  if (!isValidEmailFormat(normalizedEmail) || normalizedEmail.length > 160) {
    return { valid: false, error: 'Format email Google aktif tidak valid.' };
  }
  const normalizedRole = normalizeUserRole(input.role);
  if (!normalizedRole) {
    return { valid: false, error: 'Role pengguna tidak valid.' };
  }
  if (input.phone.trim().length > 30) {
    return { valid: false, error: 'Nomor HP maksimal 30 karakter.' };
  }
  if (input.jabatan.trim().length > 80) {
    return { valid: false, error: 'Jabatan maksimal 80 karakter.' };
  }
  if (input.keterangan.trim().length > 300) {
    return { valid: false, error: 'Keterangan maksimal 300 karakter.' };
  }
  return { valid: true, normalizedRole, normalizedEmail };
}

export function isProtectedPrimaryAdmin(email: string): boolean {
  return email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
}

export function canModifyTargetAccount(
  actor: UserProfile | null,
  targetEmail: string,
  nextRole: UserRole,
  nextIsActive: boolean
): { allowed: boolean; reason?: string } {
  if (!actor || !actor.isActive || actor.role !== 'SUPER_ADMIN') {
    return {
      allowed: false,
      reason: 'Hanya Super Admin aktif yang diizinkan mengelola akun pengguna.',
    };
  }
  if (isProtectedPrimaryAdmin(targetEmail)) {
    if (!nextIsActive || nextRole !== 'SUPER_ADMIN') {
      return {
        allowed: false,
        reason:
          'Akun Super Admin utama dilindungi sistem dan tidak dapat dinonaktifkan atau diturunkan perannya.',
      };
    }
  }
  return { allowed: true };
}

export function verifySuperAdminAuthorization(
  targetRole: UserRole,
  wasAlreadySuperAdmin: boolean,
  confirmedCheckbox: boolean,
  confirmationPhrase: string
): { valid: boolean; error?: string } {
  if (targetRole !== 'SUPER_ADMIN' || wasAlreadySuperAdmin) {
    return { valid: true };
  }
  if (!confirmedCheckbox) {
    return {
      valid: false,
      error:
        'Centang persetujuan otorisasi khusus sebelum memberikan peran Super Admin.',
    };
  }
  if (confirmationPhrase.trim().toUpperCase() !== SUPER_ADMIN_AUTH_PHRASE) {
    return {
      valid: false,
      error: `Ketik persis "${SUPER_ADMIN_AUTH_PHRASE}" untuk mengotorisasi peran Super Admin.`,
    };
  }
  return { valid: true };
}

export function buildUnifiedUserRows(
  users: UserProfile[],
  invites: UserInvite[],
  nowMs = Date.now()
): UnifiedUserRow[] {
  const inviteByEmail = new Map<string, UserInvite>();
  for (const inv of invites) {
    inviteByEmail.set(inv.email.trim().toLowerCase(), inv);
  }

  const rows: UnifiedUserRow[] = [];
  const seenEmails = new Set<string>();

  for (const u of users) {
    const normEmail = u.email.trim().toLowerCase();
    seenEmails.add(normEmail);
    const matchingInvite = inviteByEmail.get(normEmail);
    const active = Boolean(u.isActive) && u.status === 'AKTIF';
    rows.push({
      rowKey: `user_${u.id}`,
      source: 'USER',
      userDoc: u,
      inviteDoc: matchingInvite,
      email: normEmail,
      displayName: u.displayName,
      phone: u.phone || '',
      jabatan: u.jabatan || '',
      keterangan: u.keterangan || matchingInvite?.keterangan || '',
      role: u.role,
      canAccessFinance: Boolean(u.canAccessFinance),
      isActive: active,
      status: active ? 'AKTIF' : 'NONAKTIF',
      inviteLifecycle: matchingInvite ? getInviteLifecycleStatus(matchingInvite, nowMs) : 'ACCEPTED',
      expiresAt: matchingInvite?.expiresAt,
      createdAt: u.createdAt,
      isPrimarySuperAdmin: isProtectedPrimaryAdmin(normEmail),
    });
  }

  for (const inv of invites) {
    const normEmail = inv.email.trim().toLowerCase();
    if (seenEmails.has(normEmail)) continue;
    const lifecycle = getInviteLifecycleStatus(inv, nowMs);
    let mappedStatus: UnifiedUserStatus = 'MENUNGGU';
    if (lifecycle === 'EXPIRED') mappedStatus = 'KADALUWARSA';
    else if (lifecycle === 'REVOKED') {
      mappedStatus = inv.status === 'DIBATALKAN' ? 'DIBATALKAN' : 'NONAKTIF';
    } else if (lifecycle === 'ACCEPTED') {
      mappedStatus = 'AKTIF';
    }

    rows.push({
      rowKey: `invite_${inv.id}`,
      source: 'INVITE',
      inviteDoc: inv,
      email: normEmail,
      displayName: inv.displayName,
      phone: inv.phone || '',
      jabatan: inv.jabatan || '',
      keterangan: inv.keterangan || '',
      role: inv.role,
      canAccessFinance: Boolean(inv.canAccessFinance),
      isActive: lifecycle === 'PENDING',
      status: mappedStatus,
      inviteLifecycle: lifecycle,
      expiresAt: inv.expiresAt,
      createdAt: inv.createdAt,
      isPrimarySuperAdmin: isProtectedPrimaryAdmin(normEmail),
    });
  }

  rows.sort((a, b) => {
    if (a.isPrimarySuperAdmin !== b.isPrimarySuperAdmin) {
      return a.isPrimarySuperAdmin ? -1 : 1;
    }
    return a.displayName.localeCompare(b.displayName, 'id');
  });

  return rows;
}

export function filterUnifiedUsers(
  rows: UnifiedUserRow[],
  search: string,
  roleFilter: string,
  statusFilter: string
): UnifiedUserRow[] {
  const q = search.trim().toLowerCase();
  return rows.filter((r) => {
    const matchSearch =
      !q ||
      r.displayName.toLowerCase().includes(q) ||
      r.email.toLowerCase().includes(q) ||
      r.phone.toLowerCase().includes(q) ||
      r.jabatan.toLowerCase().includes(q) ||
      r.keterangan.toLowerCase().includes(q) ||
      ROLE_LABELS[r.role].toLowerCase().includes(q);
    const matchRole = roleFilter === 'ALL' || r.role === roleFilter;
    const matchStatus = statusFilter === 'ALL' || r.status === statusFilter;
    return matchSearch && matchRole && matchStatus;
  });
}

export function parseModuleFromUrl(
  searchStr: string,
  hashStr: string,
  validKeys: readonly string[]
): string | null {
  const params = new URLSearchParams(searchStr);
  const queryMod = params.get('menu') || params.get('module');
  if (queryMod && validKeys.includes(queryMod)) {
    return queryMod;
  }
  const cleanHash = hashStr.replace(/^#\/?/, '').trim();
  if (cleanHash && validKeys.includes(cleanHash)) {
    return cleanHash;
  }
  return null;
}

export function formatFirebaseErrorMessage(err: unknown, fallback = 'Terjadi kesalahan saat memproses data.'): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  let extracted = raw;
  let pathHint = '';

  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string; path?: string };
      if (parsed.error) extracted = parsed.error;
      if (parsed.path) pathHint = parsed.path;
    } catch {
      // keep raw
    }
  }

  const lower = extracted.toLowerCase();
  if (
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission denied')
  ) {
    return pathHint
      ? `Izin akses database ditolak (${pathHint}). Pastikan Anda masuk sebagai Super Admin aktif dan email belum memiliki dokumen konflik.`
      : 'Izin akses database ditolak oleh Firestore Security Rules. Pastikan akun Anda berstatus Super Admin aktif.';
  }
  if (lower.includes('already-exists') || lower.includes('document already exists')) {
    return 'Data atau undangan dengan email tersebut sudah ada di database.';
  }
  if (lower.includes('network-request-failed') || lower.includes('unavailable') || lower.includes('offline')) {
    return 'Koneksi ke server Firebase gagal atau terputus. Periksa jaringan internet Anda lalu coba lagi.';
  }
  if (lower.includes('failed-precondition')) {
    return 'Prasyarat penyimpanan database gagal terpenuhi. Muat ulang halaman lalu coba kembali.';
  }
  if (lower.includes('invalid-argument') || lower.includes('invalid document')) {
    return 'Format field atau path dokumen tidak valid. Periksa kembali isian formulir.';
  }
  return extracted || fallback;
}
