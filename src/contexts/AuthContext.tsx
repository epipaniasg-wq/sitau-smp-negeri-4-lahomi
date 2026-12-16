import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  User as FirebaseUser,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  consumeInitialRedirectResult,
  db,
  ensureAuthPersistence,
  googleProvider,
  testConnection,
} from '../firebase';
import { SchoolSetting, UserInvite, UserProfile } from '../types';
import { ensureBaseSchoolDefaults, logActivity } from '../services/firestoreService';
import {
  AuthLoginStrategy,
  detectAuthStrategy,
  mapFirebaseAuthError,
} from '../utils/authHelpers';
import { isInviteExpired } from '../utils/userManagementHelpers';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  schoolSetting: SchoolSetting | null;
  loading: boolean;
  signingIn: boolean;
  authStrategy: AuthLoginStrategy;
  popupBlockedFallback: boolean;
  authError: string | null;
  unauthorizedReason: string | null;
  signInWithGoogle: (overrideStrategy?: AuthLoginStrategy) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshSchoolSetting: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [schoolSetting, setSchoolSetting] = useState<SchoolSetting | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [popupBlockedFallback, setPopupBlockedFallback] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [unauthorizedReason, setUnauthorizedReason] = useState<string | null>(null);

  const authStrategy = useMemo<AuthLoginStrategy>(() => detectAuthStrategy(), []);

  const authInFlightRef = useRef(false);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resolvingRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);
  const lastResolvedUidRef = useRef<string | null>(null);
  const redirectErrorRef = useRef<string | null>(null);

  const loadSchoolSetting = useCallback(async () => {
    try {
      const snap = await getDoc(doc(db, 'school_settings', 'default'));
      if (snap.exists()) {
        setSchoolSetting({ ...(snap.data() as Record<string, unknown>), id: snap.id } as SchoolSetting);
      }
    } catch {
      // Ignore if unauthenticated or not initialized yet
    }
  }, []);

  const resolveUserProfile = useCallback(
    async (fbUser: FirebaseUser, force = false) => {
      if (!force && lastResolvedUidRef.current === fbUser.uid) {
        return;
      }
      if (resolvingRef.current && resolvingRef.current.uid === fbUser.uid) {
        await resolvingRef.current.promise;
        return;
      }

      const task = (async () => {
        setUnauthorizedReason(null);
        setAuthError(null);
        const email = (fbUser.email || '').trim().toLowerCase();

        try {
          if (!email || fbUser.emailVerified === false) {
            setProfile(null);
            setUnauthorizedReason(
              'Akun Google Anda belum memiliki verifikasi email yang valid untuk mengakses SITAU.'
            );
            lastResolvedUidRef.current = null;
            return;
          }

          const userRef = doc(db, 'users', fbUser.uid);
          const userSnap = await getDoc(userRef);

          if (userSnap.exists()) {
            const data = { ...(userSnap.data() as Record<string, unknown>), id: userSnap.id } as UserProfile;
            if (!data.isActive || data.status === 'NONAKTIF') {
              setProfile(null);
              lastResolvedUidRef.current = null;
              setUnauthorizedReason(
                'Akun Anda telah dinonaktifkan oleh Super Admin. Hubungi Tata Usaha SMP Negeri 4 Lahomi.'
              );
              return;
            }
            setProfile(data);
            lastResolvedUidRef.current = fbUser.uid;
            await ensureBaseSchoolDefaults(data);
            await loadSchoolSetting();
            return;
          }

          // Bootstrap primary Super Admin ONLY for verified BOOTSTRAP_ADMIN_EMAIL
          if (email === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
            const newAdmin: UserProfile = {
              id: fbUser.uid,
              uid: fbUser.uid,
              email,
              displayName: (fbUser.displayName || 'Super Admin SITAU').slice(0, 120),
              role: 'SUPER_ADMIN',
              jabatan: 'Administrator Sistem SITAU',
              isActive: true,
              canAccessFinance: true,
              status: 'AKTIF',
              createdBy: fbUser.uid,
              updatedBy: fbUser.uid,
            };
            await setDoc(userRef, {
              ...newAdmin,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            setProfile(newAdmin);
            lastResolvedUidRef.current = fbUser.uid;
            await ensureBaseSchoolDefaults(newAdmin);
            await loadSchoolSetting();
            await logActivity(newAdmin, 'BOOTSTRAP_ADMIN', 'users', 'Inisialisasi akun Super Admin pertama berhasil.');
            return;
          }

          // Strictly verify official invitation whitelist (never auto-register unauthorized emails)
          const inviteRef = doc(db, 'user_invites', email);
          const inviteSnap = await getDoc(inviteRef);
          if (inviteSnap.exists()) {
            const invite = inviteSnap.data() as UserInvite;
            if (invite.email.trim().toLowerCase() !== email) {
              setProfile(null);
              lastResolvedUidRef.current = null;
              setUnauthorizedReason(
                'Email akun Google tidak cocok dengan email pada undangan resmi.'
              );
              return;
            }
            if (invite.status === 'TERDAFTAR') {
              setProfile(null);
              lastResolvedUidRef.current = null;
              setUnauthorizedReason(
                'Undangan untuk email ini sudah pernah digunakan sebelumnya. Hubungi Super Admin jika akun Anda perlu diatur ulang.'
              );
              return;
            }
            if (!invite.isActive || invite.status === 'NONAKTIF' || invite.status === 'DIBATALKAN') {
              setProfile(null);
              lastResolvedUidRef.current = null;
              setUnauthorizedReason(
                invite.status === 'DIBATALKAN'
                  ? 'Undangan akun Anda telah dibatalkan (Revoked) oleh Super Admin.'
                  : 'Undangan akun Anda berstatus nonaktif. Hubungi Super Admin.'
              );
              return;
            }
            if (isInviteExpired(invite)) {
              setProfile(null);
              lastResolvedUidRef.current = null;
              setUnauthorizedReason(
                'Masa berlaku undangan Anda telah berakhir (Expired). Minta Super Admin mengirim ulang undangan.'
              );
              return;
            }
            if (invite.status !== 'MENUNGGU') {
              setProfile(null);
              lastResolvedUidRef.current = null;
              setUnauthorizedReason('Status undangan tidak valid untuk aktivasi akun.');
              return;
            }
            const provisionedUser: UserProfile = {
              id: fbUser.uid,
              uid: fbUser.uid,
              email,
              displayName: (invite.displayName || fbUser.displayName || email).slice(0, 120),
              role: invite.role,
              nip: invite.nip || '',
              phone: invite.phone || '',
              jabatan: invite.jabatan || '',
              keterangan: invite.keterangan || '',
              isActive: true,
              canAccessFinance: Boolean(invite.canAccessFinance),
              status: 'AKTIF',
              createdBy: fbUser.uid,
              updatedBy: fbUser.uid,
            };
            await setDoc(userRef, {
              ...provisionedUser,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            await updateDoc(inviteRef, {
              status: 'TERDAFTAR',
              updatedAt: serverTimestamp(),
              updatedBy: fbUser.uid,
            });
            setProfile(provisionedUser);
            lastResolvedUidRef.current = fbUser.uid;
            await ensureBaseSchoolDefaults(provisionedUser);
            await loadSchoolSetting();
            await logActivity(provisionedUser, 'AKTIVASI_AKUN', 'users', `Aktivasi akun petugas ${email} sebagai ${invite.role}.`);
            return;
          }

          // Unauthorized email -> deny self-registration
          setProfile(null);
          lastResolvedUidRef.current = null;
          setUnauthorizedReason(
            `Email ${email} belum terdaftar sebagai petugas resmi SMP Negeri 4 Lahomi. Pendaftaran bebas dinonaktifkan demi keamanan data sekolah. Minta Super Admin menambahkan email Anda terlebih dahulu pada menu Manajemen Pengguna.`
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          setAuthError(`Gagal memverifikasi profil pengguna: ${msg}`);
          setProfile(null);
          lastResolvedUidRef.current = null;
        }
      })();

      resolvingRef.current = { uid: fbUser.uid, promise: task };
      try {
        await task;
      } finally {
        if (resolvingRef.current?.uid === fbUser.uid) {
          resolvingRef.current = null;
        }
      }
    },
    [loadSchoolSetting]
  );

  useEffect(() => {
    let isMounted = true;
    testConnection();

    // Process Firebase redirect result exactly once on app initialization using singleton auth instance
    const redirectCheckPromise = consumeInitialRedirectResult()
      .then((cred) => {
        if (!isMounted) return null;
        return cred?.user || null;
      })
      .catch((err) => {
        if (!isMounted) return null;
        const mapped = mapFirebaseAuthError(err);
        redirectErrorRef.current = mapped.message;
        setAuthError(mapped.message);
        if (mapped.suggestRedirectFallback) {
          setPopupBlockedFallback(true);
        }
        return null;
      });

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!isMounted) return;
      setLoading(true);

      const redirectUser = await redirectCheckPromise;
      if (!isMounted) return;

      const effectiveUser = fbUser || redirectUser;
      setFirebaseUser(effectiveUser);

      if (effectiveUser) {
        redirectErrorRef.current = null;
        await resolveUserProfile(effectiveUser);
      } else {
        lastResolvedUidRef.current = null;
        setProfile(null);
        setUnauthorizedReason(null);
        if (redirectErrorRef.current) {
          setAuthError(redirectErrorRef.current);
        }
      }

      if (isMounted) {
        setLoading(false);
        authInFlightRef.current = false;
        setSigningIn(false);
      }
    });

    return () => {
      isMounted = false;
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
        redirectTimerRef.current = null;
      }
      unsub();
    };
  }, [resolveUserProfile]);

  const signInWithGoogle = async (overrideStrategy?: AuthLoginStrategy) => {
    if (authInFlightRef.current || loading) return;

    authInFlightRef.current = true;
    setSigningIn(true);
    setAuthError(null);
    setUnauthorizedReason(null);
    setPopupBlockedFallback(false);
    redirectErrorRef.current = null;

    const methodToUse: AuthLoginStrategy = overrideStrategy || authStrategy;

    try {
      await ensureAuthPersistence();
      if (methodToUse === 'REDIRECT') {
        await signInWithRedirect(auth, googleProvider);
        if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
        redirectTimerRef.current = setTimeout(() => {
          authInFlightRef.current = false;
          setSigningIn(false);
          redirectTimerRef.current = null;
        }, 10000);
        return;
      }

      await signInWithPopup(auth, googleProvider);
      authInFlightRef.current = false;
      setSigningIn(false);
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setAuthError(mapped.message);
      if (mapped.suggestRedirectFallback) {
        setPopupBlockedFallback(true);
      }
      authInFlightRef.current = false;
      setSigningIn(false);
    }
  };

  const signOut = async () => {
    if (redirectTimerRef.current) {
      clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = null;
    }
    if (profile) {
      await logActivity(profile, 'LOGOUT', 'auth', `${profile.displayName} keluar dari sistem.`);
    }
    await firebaseSignOut(auth);
    lastResolvedUidRef.current = null;
    redirectErrorRef.current = null;
    authInFlightRef.current = false;
    setSigningIn(false);
    setPopupBlockedFallback(false);
    setFirebaseUser(null);
    setProfile(null);
    setUnauthorizedReason(null);
    setAuthError(null);
  };

  const refreshProfile = async () => {
    if (auth.currentUser) {
      await resolveUserProfile(auth.currentUser, true);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        schoolSetting,
        loading,
        signingIn,
        authStrategy,
        popupBlockedFallback,
        authError,
        unauthorizedReason,
        signInWithGoogle,
        signOut,
        refreshProfile,
        refreshSchoolSetting: loadSchoolSetting,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus digunakan di dalam AuthProvider');
  return ctx;
}
