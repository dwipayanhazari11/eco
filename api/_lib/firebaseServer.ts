import { getApp, getApps, initializeApp } from 'firebase/app';
import { getFirestore, type Firestore } from 'firebase/firestore/lite';

export function getServerFirestore(): Firestore {
  const firebaseConfig = {
    apiKey: (process.env.VITE_FIREBASE_API_KEY ?? '').trim(),
    authDomain: (process.env.VITE_FIREBASE_AUTH_DOMAIN ?? '').trim(),
    projectId: (process.env.VITE_FIREBASE_PROJECT_ID ?? '').trim(),
    appId: (process.env.VITE_FIREBASE_APP_ID ?? '').trim(),
  };

  if (
    !firebaseConfig.apiKey ||
    !firebaseConfig.authDomain ||
    !firebaseConfig.projectId ||
    !firebaseConfig.appId
  ) {
    throw new Error(
      'Missing Firebase environment variables (VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_APP_ID).'
    );
  }

  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  return getFirestore(app);
}
