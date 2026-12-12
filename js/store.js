/**
 * 雙引擎資料存取層 (DataStore) - 方案一：嚴格跨班隔離版
 * - 雲端模式：Firebase Firestore 子集合架構 (classes/{classId}/posts|ratings|comments)
 *   ・學生僅能憑該班專屬隨機代碼 (?book=...) 單筆讀取該班館藏，無法列舉他班
 *   ・教師透過 Firebase Email/Password 登入後，可列舉全部班級並跨班巡迴管理
 * - 單機示範模式：LocalStorage 持久化 + Web Crypto API (SHA-256) 教師驗證
 */

(function (global) {
  const {
    firebaseConfig,
    DEMO_ADMIN_PASSWORD_HASHES
  } = global.ShijiConfig;

  const DEMO_STORAGE_KEY = "shiji_class_chronicle_demo_v2";

  /** 產生不可猜測的班級專屬隨機代碼（例：801-k7m2x9p4） */
  function generateSecretClassId(className = "") {
    const numMatch = String(className).match(/\d+/);
    const prefix = numMatch ? numMatch[0].slice(0, 6) : "cls";
    const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
    const bytes = new Uint8Array(8);
    if (global.crypto && global.crypto.getRandomValues) {
      global.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    let rand = "";
    for (let i = 0; i < bytes.length; i++) {
      rand += alphabet[bytes[i] % alphabet.length];
    }
    return `${prefix}-${rand}`;
  }

  /** 純 JS 標準 SHA-256 備援實作（僅供 file:// 非安全環境下使用，演算法完全一致） */
  function sha256Fallback(ascii) {
    const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
    const mathPow = Math.pow;
    const maxWord = mathPow(2, 32);
    let result = "";
    const words = [];
    const bytes = new TextEncoder().encode(ascii);
    const asciiBitLength = bytes.length * 8;

    const hash = [];
    const k = [];
    let primeCounter = 0;
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }

    const padded = new Uint8Array(bytes.length + 1);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    const padLen = (64 - ((padded.length + 8) % 64)) % 64;
    const full = new Uint8Array(padded.length + padLen + 8);
    full.set(padded);
    const view = new DataView(full.buffer);
    view.setUint32(full.length - 8, Math.floor(asciiBitLength / maxWord), false);
    view.setUint32(full.length - 4, asciiBitLength >>> 0, false);

    for (let i = 0; i < full.length; i += 4) {
      words.push(view.getUint32(i, false));
    }

    const h = hash.slice(0, 8);
    for (let j = 0; j < words.length; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = h.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = h[0], e = h[4];
        const temp1 =
          h[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & h[5]) ^ (~e & h[6])) +
          k[i] +
          (w[i] =
            i < 16
              ? w[i]
              : (w[i - 16] +
                  (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                  w[i - 7] +
                  (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
                0);
        const temp2 =
          (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & h[1]) ^ (a & h[2]) ^ (h[1] & h[2]));
        h.unshift((temp1 + temp2) | 0);
        h[4] = (h[4] + temp1) | 0;
        h.pop();
      }
      for (let i = 0; i < 8; i++) h[i] = (h[i] + oldHash[i]) | 0;
    }

    for (let i = 0; i < 8; i++) {
      for (let j = 3; j + 1; j--) {
        const b = (h[i] >> (j * 8)) & 255;
        result += (b < 16 ? "0" : "") + b.toString(16);
      }
    }
    return result;
  }

  /** 計算字串的 SHA-256 十六進位雜湊值（優先採用 Web Crypto API） */
  async function sha256Hex(plainText) {
    if (global.crypto && global.crypto.subtle) {
      const encoder = new TextEncoder();
      const data = encoder.encode(plainText);
      const hashBuffer = await global.crypto.subtle.digest("SHA-256", data);
      return Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
    return sha256Fallback(plainText);
  }

  /** 預設示範資料（具隨機風格班級代碼，模擬各班隔離情境） */
  function createDefaultDemoData() {
    const now = Date.now();
    const hour = 3600 * 1000;

    return {
      classes: [
        {
          id: "801-k7m2x9p4",
          name: "801班",
          bookTitle: "八零一班史記",
          moderationMode: "instant",
          isLocked: false,
          createdAt: now - 72 * hour
        },
        {
          id: "802-p4q8n3w6",
          name: "802班",
          bookTitle: "八零二班史記",
          moderationMode: "approval",
          isLocked: false,
          createdAt: now - 71 * hour
        },
        {
          id: "803-r6v5t8h2",
          name: "803班",
          bookTitle: "八零三班史記",
          moderationMode: "instant",
          isLocked: false,
          createdAt: now - 70 * hour
        }
      ],
      posts: [
        {
          id: "demo-p1",
          classId: "801-k7m2x9p4",
          category: "本紀",
          title: "林導師本紀第一",
          subject: "林老師（本班導師）",
          content:
            "林氏導師者，執掌八零一班凡二年矣。平日慈眉善目，然逢段考前夕，必手持紅筆巡行各列，目如電炬，凡偷傳紙條、伏案小寐者，無不即時敗露。\n\n某日午後，天降驟雨，全班皆忘攜傘，憂愁滿面。導師遂自購輕便雨衣數十件，逐一發放，並笑曰：「今日淋雨，明日誰與我背〈張釋之執法〉？」眾生聞之，既笑且感，由是全班向心力益固。",
          historianComment:
            "太史公曰：導師治班，猶如張釋之執法，平恕而不失威嚴。寬嚴並濟，恩威兼施，是以八零一班秩序井然，誠乃本班定海神針也！",
          authorSeat: "05",
          authorName: "陳宇軒",
          status: "approved",
          createdAt: now - 28 * hour
        },
        {
          id: "demo-p2",
          classId: "801-k7m2x9p4",
          category: "表",
          title: "八零一班學年大事年表",
          subject: "八年級上下學期重大紀事",
          content:
            "【九月・開學立威】分組抽籤大洗牌，靠窗第三排正式宣告成為「陽光黃金特區」。\n【十月・校慶大捷】大隊接力預賽一度落後兩棒，末棒飛毛腿逆轉超車，勇奪年級亞軍，全班聲嘶力竭。\n【十一月・合唱試煉】班歌比賽前夕，眾人破音連連；經音樂股長鐵血特訓三週，竟於禮堂奪得「最佳精神獎」。\n【十二月・冬至湯圓會】導師秘密煮紅豆湯圓，全班十分鐘內掃盤一空，堪稱本班史上最和平之午休。",
          historianComment:
            "太史公曰：觀此年表，方知本班平日雖看似散漫，然臨大事必能齊心協力。此所謂「患難見真情，吃喝最團結」者邪！",
          authorSeat: "12",
          authorName: "林思穎",
          status: "approved",
          createdAt: now - 24 * hour
        },
        {
          id: "demo-p3",
          classId: "801-k7m2x9p4",
          category: "書",
          title: "營養午餐禮儀書",
          subject: "本班盛飯與加菜典章",
          content:
            "夫民以食為天，八零一班以「炸雞塊日」為最重之典。凡第四節下課鐘未響前三分鐘，值日生即須就位，整裝待發，此乃「備膳之禮」。\n\n凡盛飯者，必循走廊左側成縱隊，不得插隊喧嘩；若欲添第二碗，須俟全班首輪既畢，由衛生股長宣喊「開放加菜」，眾人方得依序上前。唯獨珍珠奶茶與炸雞腿二物，必行「猜拳定勝負」古法，以昭公允，絕無怨言。",
          historianComment:
            "太史公曰：倉廩實而知禮節，雞塊足而班風和。古人制禮作樂，吾班訂「加菜之法」，亦異曲同工也！",
          authorSeat: "18",
          authorName: "張育誠",
          status: "approved",
          createdAt: now - 19 * hour
        },
        {
          id: "demo-p4",
          classId: "801-k7m2x9p4",
          category: "世家",
          title: "掃除特勤世家",
          subject: "衛生股長與外掃區六壯士",
          content:
            "八零一班外掃區位居操場榕樹之側，每逢秋風大作，落葉紛飛如雪，前掃後落，眾人皆苦之。唯衛生股長率領外掃六壯士，手執竹掃帚，列陣如常山蛇勢。\n\n左翼收攏樹根枯葉，右翼速清排水溝渠，中軍推垃圾車往返接應。每日僅耗十分鐘，便令滿地金黃化為潔淨坦途，連學務處師長巡視亦連聲稱善，連續五週蟬聯整潔冠軍錦旗。",
          historianComment:
            "太史公曰：掃一室易，掃榕樹下難！諸君不避風日，默默守衛班級榮譽，列入「世家」，當之無愧。",
          authorSeat: "23",
          authorName: "黃品涵",
          status: "approved",
          createdAt: now - 14 * hour
        },
        {
          id: "demo-p5",
          classId: "801-k7m2x9p4",
          category: "列傳",
          title: "球神與學霸合傳",
          subject: "周柏翰、吳致遠",
          content:
            "周柏翰者，班中籃球好手也，身高七尺（約一百七十五公分），善投三分，每下課必奔球場。吳致遠者，數理奇才也，凡遇幾何難題，眾人抓耳撓腮，致遠提筆三行即解。\n\n二人性情迥異，然情同管鮑。段考前夕，致遠必於放學後為柏翰拆解數學考卷，不厭其煩；體育測驗前，柏翰則陪致遠於操場練跑八百公尺，一路領跑打氣。於是二人皆順利過關，班中遂傳為美談。",
          historianComment:
            "太史公曰：昔管仲云「生我者父母，知我者鮑子也」。今觀柏翰、致遠，各展所長，彼此成全，豈非吾班之管鮑乎！",
          authorSeat: "09",
          authorName: "李佳恩",
          status: "approved",
          createdAt: now - 6 * hour
        },
        {
          id: "demo-p6",
          classId: "802-p4q8n3w6",
          category: "列傳",
          title: "黑板畫師列傳",
          subject: "許子晴",
          content:
            "許子晴者，八零二班之丹青妙手也。每逢同學壽辰或佳節，子晴輒於早自習前獨佔黑板一隅，以紅、黃、藍三色粉筆勾勒花鳥與壽星Ｑ版肖像，筆觸生動，見者無不驚呼連連，甚有連值日生亦捨不得擦拭者。",
          historianComment:
            "太史公曰：粉筆雖微，用心則成絕藝。子晴以畫筆溫暖全班，真乃藝術之奇才也。",
          authorSeat: "04",
          authorName: "鄭皓文",
          status: "approved",
          createdAt: now - 10 * hour
        },
        {
          id: "demo-p7",
          classId: "802-p4q8n3w6",
          category: "書",
          title: "午休靜音律令書（待審示範篇）",
          subject: "午休管理辦法",
          content:
            "此篇為「先審後發」模式之示範待審稿件。登入教師管理模式後，老師可在「待審核佇列」中決定核准上架或退回刪除！",
          historianComment:
            "太史公曰：靜以修身，睡以養神，午休不吵，下午精神好。",
          authorSeat: "15",
          authorName: "蔡承諺",
          status: "pending",
          createdAt: now - 2 * hour
        }
      ],
      ratings: [
        { id: "demo-r1", classId: "801-k7m2x9p4", postId: "demo-p1", stars: 5, raterSeat: "12", raterName: "林思穎", createdAt: now - 20 * hour },
        { id: "demo-r2", classId: "801-k7m2x9p4", postId: "demo-p1", stars: 5, raterSeat: "09", raterName: "李佳恩", createdAt: now - 18 * hour },
        { id: "demo-r3", classId: "801-k7m2x9p4", postId: "demo-p5", stars: 5, raterSeat: "05", raterName: "陳宇軒", createdAt: now - 4 * hour },
        { id: "demo-r4", classId: "801-k7m2x9p4", postId: "demo-p3", stars: 4, raterSeat: "23", raterName: "黃品涵", createdAt: now - 12 * hour }
      ],
      comments: [
        {
          id: "demo-c1",
          classId: "801-k7m2x9p4",
          postId: "demo-p1",
          content: "哈哈哈哈「目如電炬」寫得太傳神了，我上次傳紙條就是這樣被抓到的！",
          authorSeat: "18",
          authorName: "張育誠",
          createdAt: now - 16 * hour
        },
        {
          id: "demo-c2",
          classId: "801-k7m2x9p4",
          postId: "demo-p5",
          content: "用管鮑之交來寫他們兩個超切題！太史公曰很有感覺～",
          authorSeat: "12",
          authorName: "林思穎",
          createdAt: now - 3 * hour
        },
        {
          id: "demo-c3",
          classId: "801-k7m2x9p4",
          postId: "demo-p3",
          content: "炸雞塊猜拳那段根本寫實紀錄，笑死 XD",
          authorSeat: "05",
          authorName: "陳宇軒",
          createdAt: now - 8 * hour
        }
      ]
    };
  }

  function toMillis(val) {
    if (!val) return Date.now();
    if (typeof val === "number") return val;
    if (typeof val.toMillis === "function") return val.toMillis();
    if (val.seconds) return val.seconds * 1000;
    return Date.now();
  }

  function readUrlBookCode() {
    try {
      const params = new URLSearchParams(global.location.search);
      return (params.get("book") || params.get("class") || "").trim();
    } catch (_) {
      return "";
    }
  }

  function updateBrowserUrlBookCode(classId) {
    try {
      if (global.location.protocol === "file:") return;
      const url = new URL(global.location.href);
      if (classId) url.searchParams.set("book", classId);
      else url.searchParams.delete("book");
      global.history.replaceState({}, "", url.toString());
    } catch (_) {
      // ignore history errors
    }
  }

  class ShijiDataStore {
    constructor() {
      this.mode = global.ShijiConfig.isFirebaseConfigured() ? "firebase" : "demo";
      this.isTeacher = false;
      this.teacherEmail = "";
      this.requestedBookCode = readUrlBookCode();
      this.accessState = "loading"; // 'loading' | 'ready' | 'no_code' | 'not_found'
      this.currentClassId = null;

      this.classes = []; // Teacher: all classes; Student: ONLY the single unlocked class
      this.posts = [];
      this.ratings = [];
      this.comments = [];

      this.listeners = new Set();
      this._unsubClasses = null;
      this._unsubSingleClass = null;
      this._unsubPosts = null;
      this._unsubRatings = null;
      this._unsubComments = null;

      this._fb = null;
      this._db = null;
      this._auth = null;
    }

    subscribe(callback) {
      this.listeners.add(callback);
      return () => this.listeners.delete(callback);
    }

    _emit() {
      for (const cb of this.listeners) {
        cb({
          mode: this.mode,
          isTeacher: this.isTeacher,
          teacherEmail: this.teacherEmail,
          accessState: this.accessState,
          requestedBookCode: this.requestedBookCode,
          currentClassId: this.currentClassId,
          classes: this.classes,
          posts: this.posts,
          ratings: this.ratings,
          comments: this.comments
        });
      }
    }

    /** 產生各班專屬分享連結（給老師複製或轉成 QR Code） */
    buildClassUrl(classId) {
      const base = `${global.location.origin === "null" ? global.location.href.split("?")[0] : global.location.origin + global.location.pathname}`;
      return `${base}?book=${encodeURIComponent(classId)}`;
    }

    /** 單機示範模式專用：取得示範班級清單供入口快速試用 */
    getDemoQuickClasses() {
      if (this.mode !== "demo") return [];
      const db = this._loadDemoDB();
      return db.classes.map((c) => ({ id: c.id, name: c.name, bookTitle: c.bookTitle }));
    }

    async init() {
      if (this.mode === "firebase") {
        await this._initFirebase();
      } else {
        this._initDemo();
      }
    }

    /* =======================================================================
       DEMO MODE (LocalStorage)
       ======================================================================= */
    _loadDemoDB() {
      try {
        const raw = localStorage.getItem(DEMO_STORAGE_KEY);
        if (raw) return JSON.parse(raw);
      } catch (_) {
        // ignore parse errors
      }
      const seed = createDefaultDemoData();
      this._saveDemoDB(seed);
      return seed;
    }

    _saveDemoDB(db) {
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(db));
    }

    _initDemo() {
      this._refreshDemoView();
    }

    _refreshDemoView() {
      const db = this._loadDemoDB();
      const allClasses = [...db.classes].sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));

      if (this.isTeacher) {
        // Teacher sees ALL classes and can switch freely
        this.classes = allClasses;
        if (!this.currentClassId || !this.classes.some((c) => c.id === this.currentClassId)) {
          if (this.requestedBookCode && this.classes.some((c) => c.id === this.requestedBookCode)) {
            this.currentClassId = this.requestedBookCode;
          } else {
            this.currentClassId = this.classes[0]?.id || null;
          }
        }
        this.accessState = "ready";
      } else {
        // Student MUST have a valid secret class code
        const code = this.requestedBookCode;
        if (!code) {
          this.classes = [];
          this.currentClassId = null;
          this.posts = [];
          this.ratings = [];
          this.comments = [];
          this.accessState = "no_code";
          this._emit();
          return;
        }
        const matched = allClasses.find((c) => c.id === code);
        if (!matched) {
          this.classes = [];
          this.currentClassId = null;
          this.posts = [];
          this.ratings = [];
          this.comments = [];
          this.accessState = "not_found";
          this._emit();
          return;
        }
        // Strictly expose ONLY the student's own class
        this.classes = [matched];
        this.currentClassId = matched.id;
        this.accessState = "ready";
      }

      const cid = this.currentClassId;
      if (!cid) {
        this.posts = [];
        this.ratings = [];
        this.comments = [];
      } else {
        this.posts = db.posts
          .filter((p) => p.classId === cid && (this.isTeacher || p.status === "approved"))
          .sort((a, b) => b.createdAt - a.createdAt);
        this.ratings = db.ratings
          .filter((r) => r.classId === cid)
          .sort((a, b) => b.createdAt - a.createdAt);
        this.comments = db.comments
          .filter((c) => c.classId === cid)
          .sort((a, b) => b.createdAt - a.createdAt);
      }
      this._emit();
    }

    /* =======================================================================
       FIREBASE CLOUD MODE (Firestore Subcollections + Auth)
       ======================================================================= */
    async _initFirebase() {
      const [appMod, fsMod, authMod] = await Promise.all([
        import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js"),
        import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js")
      ]);

      this._fb = { ...appMod, ...fsMod, ...authMod };
      const app = appMod.initializeApp(firebaseConfig);
      this._db = fsMod.getFirestore(app);
      this._auth = authMod.getAuth(app);

      authMod.onAuthStateChanged(this._auth, (user) => {
        this.isTeacher = Boolean(user);
        this.teacherEmail = user?.email || "";
        this._syncFirebaseSubscriptions();
      });
    }

    _clearAllFirebaseSubs() {
      if (this._unsubClasses) { this._unsubClasses(); this._unsubClasses = null; }
      if (this._unsubSingleClass) { this._unsubSingleClass(); this._unsubSingleClass = null; }
      this._clearFirebaseClassDataSubs();
    }

    _clearFirebaseClassDataSubs() {
      if (this._unsubPosts) { this._unsubPosts(); this._unsubPosts = null; }
      if (this._unsubRatings) { this._unsubRatings(); this._unsubRatings = null; }
      if (this._unsubComments) { this._unsubComments(); this._unsubComments = null; }
    }

    _syncFirebaseSubscriptions() {
      this._clearAllFirebaseSubs();
      const { collection, doc, onSnapshot } = this._fb;

      if (this.isTeacher) {
        // Teacher: allowed to list ALL classes (firestore.rules: allow list: if isTeacher())
        this.accessState = "loading";
        this._emit();

        this._unsubClasses = onSnapshot(
          collection(this._db, "classes"),
          (snap) => {
            this.classes = snap.docs
              .map((d) => ({ id: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }))
              .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));

            this.accessState = "ready";
            if (!this.currentClassId || !this.classes.some((c) => c.id === this.currentClassId)) {
              if (this.requestedBookCode && this.classes.some((c) => c.id === this.requestedBookCode)) {
                this.currentClassId = this.requestedBookCode;
              } else {
                this.currentClassId = this.classes[0]?.id || null;
              }
              this._subscribeFirebaseClassSubcollections(this.currentClassId);
            } else if (!this._unsubPosts && this.currentClassId) {
              this._subscribeFirebaseClassSubcollections(this.currentClassId);
            }
            this._emit();
          },
          (err) => {
            console.error("Firestore teacher classes listener error:", err);
          }
        );
      } else {
        // Student: NEVER calls collection("classes"); ONLY single-doc get/onSnapshot by secret book code
        const code = this.requestedBookCode;
        if (!code || code.includes("/") || code === "." || code === "..") {
          this.classes = [];
          this.currentClassId = null;
          this.posts = [];
          this.ratings = [];
          this.comments = [];
          this.accessState = code ? "not_found" : "no_code";
          this._emit();
          return;
        }

        this.accessState = "loading";
        this._emit();

        this._unsubSingleClass = onSnapshot(
          doc(this._db, "classes", code),
          (snap) => {
            if (!snap.exists()) {
              this.classes = [];
              this.currentClassId = null;
              this.posts = [];
              this.ratings = [];
              this.comments = [];
              this._clearFirebaseClassDataSubs();
              this.accessState = "not_found";
              this._emit();
              return;
            }
            const cls = { id: snap.id, ...snap.data(), createdAt: toMillis(snap.data().createdAt) };
            const changedClass = this.currentClassId !== cls.id;
            this.classes = [cls];
            this.currentClassId = cls.id;
            this.accessState = "ready";
            if (changedClass || !this._unsubPosts) {
              this._subscribeFirebaseClassSubcollections(cls.id);
            }
            this._emit();
          },
          (err) => {
            console.error("Firestore single class listener error:", err);
            this.accessState = "not_found";
            this._emit();
          }
        );
      }
    }

    _subscribeFirebaseClassSubcollections(classId) {
      this._clearFirebaseClassDataSubs();
      if (!classId || !this._db) {
        this.posts = [];
        this.ratings = [];
        this.comments = [];
        this._emit();
        return;
      }

      const { collection, query, where, onSnapshot } = this._fb;

      // 1. Subcollection: classes/{classId}/posts
      const postsCol = collection(this._db, "classes", classId, "posts");
      const postsQ = this.isTeacher
        ? postsCol
        : query(postsCol, where("status", "==", "approved"));

      this._unsubPosts = onSnapshot(
        postsQ,
        (snap) => {
          this.posts = snap.docs
            .map((d) => ({ id: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }))
            .sort((a, b) => b.createdAt - a.createdAt);
          this._emit();
        },
        (err) => console.error("Firestore posts listener error:", err)
      );

      // 2. Subcollection: classes/{classId}/ratings
      const ratingsCol = collection(this._db, "classes", classId, "ratings");
      this._unsubRatings = onSnapshot(
        ratingsCol,
        (snap) => {
          this.ratings = snap.docs
            .map((d) => ({ id: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }))
            .sort((a, b) => b.createdAt - a.createdAt);
          this._emit();
        },
        (err) => console.error("Firestore ratings listener error:", err)
      );

      // 3. Subcollection: classes/{classId}/comments
      const commentsCol = collection(this._db, "classes", classId, "comments");
      this._unsubComments = onSnapshot(
        commentsCol,
        (snap) => {
          this.comments = snap.docs
            .map((d) => ({ id: d.id, ...d.data(), createdAt: toMillis(d.data().createdAt) }))
            .sort((a, b) => b.createdAt - a.createdAt);
          this._emit();
        },
        (err) => console.error("Firestore comments listener error:", err)
      );
    }

    /* =======================================================================
       PUBLIC ACTIONS
       ======================================================================= */

    getCurrentClass() {
      return this.classes.find((c) => c.id === this.currentClassId) || null;
    }

    /** 學生輸入班級專屬代碼（或透過 QR Code 進入） */
    enterClassByCode(rawCode) {
      const code = String(rawCode || "").trim();
      this.requestedBookCode = code;
      updateBrowserUrlBookCode(code);
      if (this.mode === "firebase") {
        this._syncFirebaseSubscriptions();
      } else {
        this._refreshDemoView();
      }
    }

    /** 教師跨班切換（學生無權限呼叫） */
    selectClass(classId) {
      if (!this.isTeacher) return;
      this.currentClassId = classId;
      this.requestedBookCode = classId;
      updateBrowserUrlBookCode(classId);
      if (this.mode === "firebase") {
        this._subscribeFirebaseClassSubcollections(classId);
      } else {
        this._refreshDemoView();
      }
    }

    /** 教師登入 */
    async loginTeacher({ email, password }) {
      if (this.mode === "firebase") {
        const { signInWithEmailAndPassword } = this._fb;
        await signInWithEmailAndPassword(this._auth, email.trim(), password);
        return true;
      } else {
        const hashed = await sha256Hex(password);
        if (!DEMO_ADMIN_PASSWORD_HASHES.includes(hashed)) {
          throw new Error("管理密碼不正確，請重新輸入。");
        }
        this.isTeacher = true;
        this.teacherEmail = "示範模式管理員";
        this._refreshDemoView();
        return true;
      }
    }

    /** 教師登出（登出後立刻恢復學生單班視角或入口鎖定狀態） */
    async logoutTeacher() {
      if (this.mode === "firebase") {
        const { signOut } = this._fb;
        await signOut(this._auth);
      } else {
        this.isTeacher = false;
        this.teacherEmail = "";
        this._refreshDemoView();
      }
    }

    /** 學生／老師提交新篇章 */
    async addPost({ category, title, subject, content, historianComment, authorSeat, authorName }) {
      const cls = this.getCurrentClass();
      if (!cls) throw new Error("尚未進入班級館藏。");
      if (cls.isLocked && !this.isTeacher) {
        throw new Error("本班史記目前由老師鎖定為典藏模式，暫停新投稿。");
      }

      const status = this.isTeacher
        ? "approved"
        : cls.moderationMode === "approval"
          ? "pending"
          : "approved";

      const payload = {
        classId: cls.id,
        category: category.trim(),
        title: title.trim(),
        subject: (subject || "").trim(),
        content: content.trim(),
        historianComment: (historianComment || "").trim(),
        authorSeat: authorSeat.trim(),
        authorName: authorName.trim(),
        status
      };

      if (this.mode === "firebase") {
        const { collection, addDoc, serverTimestamp } = this._fb;
        await addDoc(collection(this._db, "classes", cls.id, "posts"), {
          ...payload,
          createdAt: serverTimestamp()
        });
      } else {
        const db = this._loadDemoDB();
        db.posts.unshift({
          id: "post-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
          ...payload,
          createdAt: Date.now()
        });
        this._saveDemoDB(db);
        this._refreshDemoView();
      }

      return { status };
    }

    /** 教師核准待審作品 */
    async approvePost(postId) {
      if (!this.isTeacher) throw new Error("僅教師可執行核准操作。");
      const cid = this.currentClassId;
      if (this.mode === "firebase") {
        const { doc, updateDoc } = this._fb;
        await updateDoc(doc(this._db, "classes", cid, "posts", postId), { status: "approved" });
      } else {
        const db = this._loadDemoDB();
        const target = db.posts.find((p) => p.id === postId);
        if (target) target.status = "approved";
        this._saveDemoDB(db);
        this._refreshDemoView();
      }
    }

    /** 教師刪除不當作品 */
    async deletePost(postId) {
      if (!this.isTeacher) throw new Error("僅教師可執行刪除操作。");
      const cid = this.currentClassId;
      if (this.mode === "firebase") {
        const { doc, deleteDoc } = this._fb;
        await deleteDoc(doc(this._db, "classes", cid, "posts", postId));
        const relatedRatings = this.ratings.filter((r) => r.postId === postId);
        const relatedComments = this.comments.filter((c) => c.postId === postId);
        await Promise.allSettled([
          ...relatedRatings.map((r) => deleteDoc(doc(this._db, "classes", cid, "ratings", r.id))),
          ...relatedComments.map((c) => deleteDoc(doc(this._db, "classes", cid, "comments", c.id)))
        ]);
      } else {
        const db = this._loadDemoDB();
        db.posts = db.posts.filter((p) => p.id !== postId);
        db.ratings = db.ratings.filter((r) => r.postId !== postId);
        db.comments = db.comments.filter((c) => c.postId !== postId);
        this._saveDemoDB(db);
        this._refreshDemoView();
      }
    }

    /** 學生送出五星評分 */
    async addRating({ postId, stars, raterSeat, raterName }) {
      const cls = this.getCurrentClass();
      if (!cls) throw new Error("尚未進入班級館藏。");
      if (cls.isLocked && !this.isTeacher) {
        throw new Error("本班史記目前為鎖定典藏狀態，無法新增評分。");
      }

      const payload = {
        classId: cls.id,
        postId,
        stars: Number(stars),
        raterSeat: raterSeat.trim(),
        raterName: raterName.trim()
      };

      if (this.mode === "firebase") {
        const { collection, addDoc, serverTimestamp } = this._fb;
        await addDoc(collection(this._db, "classes", cls.id, "ratings"), {
          ...payload,
          createdAt: serverTimestamp()
        });
      } else {
        const db = this._loadDemoDB();
        db.ratings.unshift({
          id: "rate-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
          ...payload,
          createdAt: Date.now()
        });
        this._saveDemoDB(db);
        this._refreshDemoView();
      }
    }

    /** 學生題寫讀者眉批 */
    async addComment({ postId, content, authorSeat, authorName }) {
      const cls = this.getCurrentClass();
      if (!cls) throw new Error("尚未進入班級館藏。");
      if (cls.isLocked && !this.isTeacher) {
        throw new Error("本班史記目前為鎖定典藏狀態，無法新增眉批。");
      }

      const payload = {
        classId: cls.id,
        postId,
        content: content.trim(),
        authorSeat: authorSeat.trim(),
        authorName: authorName.trim()
      };

      if (this.mode === "firebase") {
        const { collection, addDoc, serverTimestamp } = this._fb;
        await addDoc(collection(this._db, "classes", cls.id, "comments"), {
          ...payload,
          createdAt: serverTimestamp()
        });
      } else {
        const db = this._loadDemoDB();
        db.comments.unshift({
          id: "cmt-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
          ...payload,
          createdAt: Date.now()
        });
        this._saveDemoDB(db);
        this._refreshDemoView();
      }
    }

    /** 教師刪除不當評論 */
    async deleteComment(commentId) {
      if (!this.isTeacher) throw new Error("僅教師可刪除眉批評論。");
      const cid = this.currentClassId;
      if (this.mode === "firebase") {
        const { doc, deleteDoc } = this._fb;
        await deleteDoc(doc(this._db, "classes", cid, "comments", commentId));
      } else {
        const db = this._loadDemoDB();
        db.comments = db.comments.filter((c) => c.id !== commentId);
        this._saveDemoDB(db);
        this._refreshDemoView();
      }
    }

    /** 教師更新班級設定 */
    async updateClassSettings(classId, updates) {
      if (!this.isTeacher) throw new Error("僅教師可更改班級設定。");
      if (this.mode === "firebase") {
        const { doc, updateDoc } = this._fb;
        await updateDoc(doc(this._db, "classes", classId), updates);
      } else {
        const db = this._loadDemoDB();
        const target = db.classes.find((c) => c.id === classId);
        if (target) Object.assign(target, updates);
        this._saveDemoDB(db);
        this._refreshDemoView();
      }
    }

    /** 教師新增班級館藏（自動配發不可猜測的隨機專屬代碼） */
    async addClass({ name, bookTitle }) {
      if (!this.isTeacher) throw new Error("僅教師可新增班級。");
      const secretId = generateSecretClassId(name);
      const payload = {
        name: name.trim(),
        bookTitle: bookTitle.trim(),
        moderationMode: "instant",
        isLocked: false
      };

      if (this.mode === "firebase") {
        const { doc, setDoc, serverTimestamp } = this._fb;
        await setDoc(doc(this._db, "classes", secretId), {
          ...payload,
          createdAt: serverTimestamp()
        });
        this.selectClass(secretId);
      } else {
        const db = this._loadDemoDB();
        db.classes.push({
          id: secretId,
          ...payload,
          createdAt: Date.now()
        });
        this._saveDemoDB(db);
        this.selectClass(secretId);
      }

      return secretId;
    }

    /** 教師刪除班級 */
    async deleteClass(classId) {
      if (!this.isTeacher) throw new Error("僅教師可刪除班級。");
      if (this.classes.length <= 1) {
        throw new Error("至少需保留一個班級館藏。");
      }
      if (this.mode === "firebase") {
        const { doc, deleteDoc } = this._fb;
        await deleteDoc(doc(this._db, "classes", classId));
      } else {
        const db = this._loadDemoDB();
        db.classes = db.classes.filter((c) => c.id !== classId);
        db.posts = db.posts.filter((p) => p.classId !== classId);
        db.ratings = db.ratings.filter((r) => r.classId !== classId);
        db.comments = db.comments.filter((c) => c.classId !== classId);
        this._saveDemoDB(db);
        this._refreshDemoView();
      }
    }
  }

  global.ShijiDataStore = ShijiDataStore;
})(window);
