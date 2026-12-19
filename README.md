# Trips (טיולים / Поездки)

PWA for group & family trips. Hosted on GitHub Pages, data in Firebase (project `tracking-a0a82`).

## One-time Firebase setup
0. (Release) bump `js/version.js` and `CACHE` in `sw.js` together.
1. Authentication → Google enabled; `dimitryu.github.io` in Authorized domains.
2. Firestore → Rules → paste `firestore.rules` → Publish.
3. Firestore → Indexes → Single field → Add exemption: collection group `members`, field `uid`, enable Ascending for *Collection group* scope (or `firebase deploy --only firestore`).

## Develop
`npm test` (logic + UI smoke) · `npm run test:rules` (rules, needs Java + Firebase emulator)
After a release bump `CACHE` in `sw.js`.
