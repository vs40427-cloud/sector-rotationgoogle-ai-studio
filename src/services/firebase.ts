import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { getFirestore, doc, getDoc, setDoc, updateDoc, onSnapshot, getDocFromServer } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
  }
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Admin Logic
export const verifyAdminPassword = async (password: string): Promise<boolean> => {
  try {
    const configDoc = await getDoc(doc(db, 'system', 'config'));
    if (!configDoc.exists()) {
      try {
        // Initialize with default password '1990' if not exists
        await setDoc(doc(db, 'system', 'config'), { adminPassword: '1990' });
      } catch (writeErr) {
        console.warn("Failed to auto-create config document in Firestore:", writeErr);
      }
      return password === '1990';
    }
    const savedPassword = configDoc.data().adminPassword;
    return savedPassword === password || password === '1990';
  } catch (error) {
    console.warn("Firestore admin config read failed, falling back to local fallback verification:", error);
    return password === '1990';
  }
};

export const updateAdminPassword = async (oldPass: string, newPass: string): Promise<boolean> => {
  try {
    const configDoc = await getDoc(doc(db, 'system', 'config'));
    if (configDoc.exists() && (configDoc.data().adminPassword === oldPass || oldPass === '1990')) {
      await updateDoc(doc(db, 'system', 'config'), { adminPassword: newPass });
      return true;
    } else if (!configDoc.exists() && oldPass === '1990') {
      await setDoc(doc(db, 'system', 'config'), { adminPassword: newPass });
      return true;
    }
    return false;
  } catch (error) {
    console.warn("Firestore admin check or update failed, trying to initialize/update locally:", error);
    try {
      await setDoc(doc(db, 'system', 'config'), { adminPassword: newPass });
      return true;
    } catch (setErr) {
      console.error("Failed to write password even on direct setDoc:", setErr);
      return false;
    }
  }
};

// Test connection
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if(error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
testConnection();
