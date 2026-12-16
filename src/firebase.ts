import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  setPersistence,
  type UserCredential,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const BOOTSTRAP_ADMIN_EMAIL = 'epipaniasg@gmail.com';

let persistenceInitPromise: Promise<void> | null = null;
export function ensureAuthPersistence(): Promise<void> {
  if (!persistenceInitPromise) {
    persistenceInitPromise = setPersistence(auth, browserLocalPersistence).catch(() =>
      setPersistence(auth, browserSessionPersistence).catch(() => undefined)
    );
  }
  return persistenceInitPromise;
}

let initialRedirectResultPromise: Promise<UserCredential | null> | null = null;
export function consumeInitialRedirectResult(): Promise<UserCredential | null> {
  if (!initialRedirectResultPromise) {
    initialRedirectResultPromise = ensureAuthPersistence().then(() => getRedirectResult(auth));
  }
  return initialRedirectResultPromise;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Koneksi Firestore terputus. Periksa konfigurasi Firebase.');
      return false;
    }
    return true;
  }
}

export async function uploadDocumentFile(
  moduleName: string,
  file: File
): Promise<{ url: string; fileName: string; fileType: string }> {
  const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    throw new Error('Format berkas tidak didukung. Gunakan PDF, JPG, PNG, atau WEBP.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Ukuran berkas melebihi batas maksimal 10 MB.');
  }

  const sanitizedName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `sitau/${moduleName}/${Date.now()}_${sanitizedName}`;
  const storageRef = ref(storage, storagePath);

  try {
    await uploadBytes(storageRef, file, { contentType: file.type });
    const url = await getDownloadURL(storageRef);
    return {
      url,
      fileName: file.name.slice(0, 160),
      fileType: file.type.slice(0, 40),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('storage/unauthorized') || message.includes('storage/unknown')) {
      throw new Error(
        'Firebase Storage belum diaktifkan atau aturan Storage belum diterapkan di Firebase Console. Aktifkan Storage pada proyek Firebase Anda atau tempel tautan dokumen eksternal yang valid.'
      );
    }
    throw new Error(`Gagal mengunggah berkas ke Firebase Storage: ${message}`);
  }
}
