export type AuthLoginStrategy = 'REDIRECT' | 'POPUP';

export interface AuthStrategyContext {
  userAgent?: string;
  isMobileHint?: boolean;
  hasWindow?: boolean;
}

const MOBILE_UA_REGEX =
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|CriOS.*Mobile|FxiOS/i;

export function detectAuthStrategy(ctx?: AuthStrategyContext): AuthLoginStrategy {
  const hasWindow = ctx?.hasWindow ?? typeof window !== 'undefined';
  if (!hasWindow) return 'REDIRECT';

  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  const ua =
    ctx?.userAgent ??
    (nav?.userAgent || '');
  const uaDataMobile =
    ctx?.isMobileHint ??
    Boolean((nav as (Navigator & { userAgentData?: { mobile?: boolean } }) | undefined)?.userAgentData?.mobile);

  if (uaDataMobile || MOBILE_UA_REGEX.test(ua)) {
    return 'REDIRECT';
  }

  return 'POPUP';
}

export interface MappedAuthError {
  code: string;
  message: string;
  suggestRedirectFallback: boolean;
}

export function extractFirebaseAuthCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string' && code.length > 0) return code;
  }
  const rawMsg = error instanceof Error ? error.message : String(error || '');
  const match = rawMsg.match(/auth\/[a-z0-9-]+/i);
  return match ? match[0].toLowerCase() : 'auth/unknown';
}

export function mapFirebaseAuthError(error: unknown, hostname?: string): MappedAuthError {
  const code = extractFirebaseAuthCode(error);
  const host =
    hostname ||
    (typeof window !== 'undefined' ? window.location.hostname : 'domain-aplikasi');

  switch (code) {
    case 'auth/cancelled-popup-request':
      return {
        code,
        message:
          'Permintaan login sebelumnya dibatalkan karena ada proses autentikasi yang bertumpuk. Tekan tombol masuk satu kali dan tunggu hingga selesai.',
        suggestRedirectFallback: true,
      };
    case 'auth/popup-blocked':
      return {
        code,
        message:
          'Jendela pop-up login Google diblokir oleh browser Anda. Izinkan pop-up untuk situs ini atau gunakan tombol masuk via pengalihan halaman.',
        suggestRedirectFallback: true,
      };
    case 'auth/popup-closed-by-user':
      return {
        code,
        message:
          'Jendela login Google ditutup sebelum proses masuk selesai. Silakan tekan tombol masuk kembali untuk melanjutkan.',
        suggestRedirectFallback: false,
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        message: `Domain "${host}" belum terdaftar di Authorized Domains Firebase Authentication. Hubungi Administrator SITAU untuk menambahkan domain ini pada Firebase Console.`,
        suggestRedirectFallback: false,
      };
    case 'auth/network-request-failed':
      return {
        code,
        message:
          'Koneksi internet terganggu saat menghubungi layanan login Google. Periksa jaringan Anda lalu coba kembali.',
        suggestRedirectFallback: false,
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        message:
          'Metode Login Google belum aktif di Firebase Authentication. Hubungi Administrator SITAU.',
        suggestRedirectFallback: false,
      };
    case 'auth/web-storage-unsupported':
      return {
        code,
        message:
          'Penyimpanan browser (Cookie/IndexedDB) diblokir. Aktifkan penyimpanan situs pada pengaturan Chrome lalu muat ulang halaman.',
        suggestRedirectFallback: false,
      };
    case 'auth/user-disabled':
      return {
        code,
        message:
          'Akun Google ini dinonaktifkan pada sistem autentikasi. Hubungi Super Admin SMP Negeri 4 Lahomi.',
        suggestRedirectFallback: false,
      };
    default: {
      const detail = error instanceof Error ? error.message : String(error || '');
      return {
        code,
        message: detail
          ? `Login Google gagal (${code}): ${detail}`
          : 'Login Google tidak dapat diproses. Silakan muat ulang halaman dan coba kembali.',
        suggestRedirectFallback: false,
      };
    }
  }
}

export function sanitizeExternalUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? null : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

