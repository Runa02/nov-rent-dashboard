import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyDt6WgUXGYykPGo3LevOpA9Nx0tXhhqPWw",
  authDomain: "nov-rent.firebaseapp.com",
  projectId: "nov-rent",
  storageBucket: "nov-rent.firebasestorage.app",
  messagingSenderId: "821747205997",
  appId: "1:821747205997:web:f7406c996f72a6018ffc64",
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

export default app;