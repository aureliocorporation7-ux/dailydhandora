import { initializeApp, getApps } from "firebase/app";

const firebaseConfig = {
  apiKey: "AIzaSyA32xhmw1KRGA07bxmWr8GHNDuL2qMt-BY",
  authDomain: "dailydhandora.firebaseapp.com",
  projectId: "dailydhandora",
  storageBucket: "dailydhandora.appspot.com",
  messagingSenderId: "303609550188",
  appId: "1:303609550188:web:9492e42403eff0d57d0f49"
};

const app = !getApps().length ? initializeApp(firebaseConfig) : getApps()[0];

export { app };
