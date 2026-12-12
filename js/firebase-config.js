/**
 * Firebase 專案設定檔 (班級史記我來記)
 * 已連結專案：class-shiji-2026 (Firebase Firestore + Authentication 雲端即時模式)
 */

window.ShijiConfig = {
  firebaseConfig: {
    apiKey: "AIzaSyCVEisNbIEBeNvJyTANIgCUL2kUjUbShXY",
    authDomain: "class-shiji-2026.firebaseapp.com",
    projectId: "class-shiji-2026",
    storageBucket: "class-shiji-2026.firebasestorage.app",
    messagingSenderId: "97489951611",
    appId: "1:97489951611:web:e685d00f11f7a783d2fbde"
  },

  /**
   * 單機示範模式備援雜湊清單（嚴禁存放明文密碼；目前專案已啟用 Firebase Authentication 伺服器端驗證）
   */
  DEMO_ADMIN_PASSWORD_HASHES: [
    "04c496e1c3d00a710590d90b662ebc51c85129cfc2d8ffa16a1e8c612c96ca7a",
    "7bb3615c6fffb5c6aa3c9a16bf2217dd103ee3b5af80048b183e2d705467c7ef",
    "996b48fd3814ad825c594e692903a8bf5bb17018ed3214576c487426f425504a"
  ],

  isFirebaseConfigured: function () {
    const cfg = this.firebaseConfig;
    return Boolean(
      cfg &&
      cfg.apiKey &&
      cfg.projectId &&
      cfg.appId &&
      !cfg.apiKey.includes("YOUR_")
    );
  }
};
