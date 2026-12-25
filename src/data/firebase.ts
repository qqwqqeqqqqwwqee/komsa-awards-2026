import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, browserLocalPersistence, browserSessionPersistence, setPersistence, signInAnonymously } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'

export const usingEmulators = import.meta.env.VITE_USE_EMULATORS !== 'false'
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'demo-komsa-awards-key',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'demo-komsa-awards.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'demo-komsa-awards',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || 'demo-komsa-awards-web',
}
const visitorApp = initializeApp(config, 'komsa-visitor')
const organizerApp = initializeApp(config, 'komsa-organizer')
export const visitorAuth = getAuth(visitorApp)
export const organizerAuth = getAuth(organizerApp)
export const publicDb = getFirestore(visitorApp)
export const organizerDb = getFirestore(organizerApp)
if (usingEmulators) {
  for (const auth of [visitorAuth, organizerAuth]) connectAuthEmulator(auth, `http://127.0.0.1:${import.meta.env.VITE_AUTH_EMULATOR_PORT || '9099'}`, { disableWarnings: true })
  for (const db of [publicDb, organizerDb]) connectFirestoreEmulator(db, '127.0.0.1', 8080)
}
const visitorPersistence = setPersistence(visitorAuth, browserLocalPersistence)
export const organizerPersistence = setPersistence(organizerAuth, browserSessionPersistence)
let visitorPromise: ReturnType<typeof ensureIdentity> | null = null
async function ensureIdentity() {
  await visitorPersistence
  await visitorAuth.authStateReady()
  return visitorAuth.currentUser || (await signInAnonymously(visitorAuth)).user
}
export async function ensureVisitor() {
  if (!visitorPromise) visitorPromise = ensureIdentity().catch(error => { visitorPromise = null; throw error })
  return visitorPromise
}
