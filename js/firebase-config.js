// Public Firebase web config (safe to commit). Access is enforced by firestore.rules.
const firebaseConfig = {
  apiKey: "AIzaSyAeUJfIb5k61aet7TYJuIu_m8BIJyrwTBc",
  authDomain: "tracking-a0a82.firebaseapp.com",
  projectId: "tracking-a0a82",
  storageBucket: "tracking-a0a82.firebasestorage.app",
  messagingSenderId: "326121435887",
  appId: "1:326121435887:web:eff265724a17d33e44a11a",
  measurementId: "G-ZE6P8PL73Q"
};
firebase.initializeApp(firebaseConfig);
window.auth = firebase.auth();
window.db = firebase.firestore();
db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
