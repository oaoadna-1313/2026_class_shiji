/**
 * 班級史記我來記 - 主互動控制程式 (app.js)
 * 串聯 Padlet 風格史館展示牆、3D 線裝古書、創作表單、五星評分與讀者眉批、教師管理控制台
 */

(function (global) {
  const ShijiDataStore = global.ShijiDataStore;
  const AntiqueBookReader = global.AntiqueBookReader;

const CATEGORIES = [
  {
    key: "本紀",
    icon: "👑",
    short: "導師與學校師長",
    placeholder: "例如：林導師本紀、國文老師本紀",
    guide:
      "【本紀】在《史記》中記載帝王事蹟。在班上可寫<strong>導師、任課老師、家長代表、或學校其他師長等等</strong>！"
  },
  {
    key: "表",
    icon: "📊",
    short: "大事年表／風雲榜",
    placeholder: "例如：八零一班學年大事年表、段考神人排行表",
    guide:
      "【表】在《史記》中以時間軸整理大事。可寫<strong>開學至今的班級大事紀、校慶／畢旅時間表、或班級搞笑風雲榜</strong>！"
  },
  {
    key: "書",
    icon: "📚",
    short: "班規典章／文化",
    placeholder: "例如：營養午餐禮儀書、考前抱佛腳秘笈書",
    guide:
      "【書】在《史記》中記載禮樂制度與民生文化。可寫<strong>班規、抬飯加菜制度、掃地秘訣、午休文化或座位風水學</strong>！"
  },
  {
    key: "世家",
    icon: "🏯",
    short: "幹部群／社團勢力",
    placeholder: "例如：外掃特勤世家、靠窗第三排世家",
    guide:
      "【世家】在《史記》中記載諸侯與重要家族。可寫<strong>班級幹部群、某個超強社團、固定打球小隊或合作無間的小組</strong>！"
  },
  {
    key: "列傳",
    icon: "🪶",
    short: "班級奇人／好友合傳",
    placeholder: "例如：球神與學霸合傳、黑板畫師列傳",
    guide:
      "【列傳】在《史記》中記載各路豪傑與奇人軼事（如學習單範文〈管晏列傳〉）。快為<strong>某位同學或一組麻吉</strong>寫一篇精采傳記！"
  }
];

const STAR_LABELS = {
  1: "★ 初試啼聲",
  2: "★★ 文從字順",
  3: "★★★ 敘事生動",
  4: "★★★★ 文采斐然",
  5: "★★★★★ 史筆如椽"
};

const CATEGORY_ORDER = ["本紀", "表", "書", "世家", "列傳"];

const store = new ShijiDataStore();

const state = {
  viewMode: "wall", // 'wall' | 'book'
  selectedCategory: "ALL",
  searchQuery: "",
  sortBy: "newest",
  writeCategory: "列傳",
  activeDetailPostId: null,
  selectedStars: 0,
  activeAdminTab: "settings"
};

let bookReader = null;

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatTime(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  const styles = {
    info: "bg-ink text-amber-50 border-amber-400/50",
    success: "bg-emerald-800 text-white border-emerald-400/50",
    warning: "bg-amber-700 text-white border-amber-300/60",
    error: "bg-red-700 text-white border-red-300/60"
  };
  const el = document.createElement("div");
  el.className = `toast-item px-4 py-2.5 rounded-xl border shadow-lg text-xs sm:text-sm font-medium max-w-sm ${styles[type] || styles.info}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 0.25s";
    setTimeout(() => el.remove(), 260);
  }, 3200);
}

function openModal(id) {
  document.getElementById(id)?.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeModal(id) {
  document.getElementById(id)?.classList.add("hidden");
  const anyOpen = Array.from(document.querySelectorAll(".modal-backdrop")).some(
    (m) => !m.classList.contains("hidden")
  );
  if (!anyOpen) document.body.style.overflow = "";
}

/** 記住學生上次填寫的座號與姓名，提升重複投稿/評分/留言的體驗 */
function loadRememberedIdentity() {
  return {
    seat: localStorage.getItem("shiji_student_seat") || "",
    name: localStorage.getItem("shiji_student_name") || ""
  };
}
function saveRememberedIdentity(seat, name) {
  if (seat) localStorage.setItem("shiji_student_seat", seat.trim());
  if (name) localStorage.setItem("shiji_student_name", name.trim());
}

/* =========================================================================
   DATA HELPERS
   ========================================================================= */

function getPostRatings(postId) {
  return store.ratings.filter((r) => r.postId === postId);
}
function getPostComments(postId) {
  return store.comments.filter((c) => c.postId === postId);
}
function getPostAvgRating(postId) {
  const list = getPostRatings(postId);
  if (!list.length) return { avg: 0, text: "—", count: 0 };
  const sum = list.reduce((acc, r) => acc + Number(r.stars || 0), 0);
  const avg = sum / list.length;
  return { avg, text: avg.toFixed(1), count: list.length };
}

/* =========================================================================
   UI RENDERING
   ========================================================================= */

function renderAll() {
  const cls = store.getCurrentClass();
  const isReady = store.accessState === "ready";
  const isLoading = store.accessState === "loading";
  const showGatekeeper = !store.isTeacher && (store.accessState === "no_code" || store.accessState === "not_found");

  // 0. Main view state (Loading vs Gatekeeper vs Active Class Workspace)
  document.getElementById("loadingView").classList.toggle("hidden", !isLoading);
  document.getElementById("gatekeeperView").classList.toggle("hidden", !showGatekeeper);
  document.getElementById("classMainWrapper").classList.toggle("hidden", !isReady);

  // Header controls visibility according to Student Isolation vs Teacher Cross-Class
  const studentBadge = document.getElementById("studentClassBadge");
  const teacherSelectWrap = document.getElementById("teacherClassSelectWrap");
  const modeToggleWrap = document.getElementById("modeToggleWrap");
  const mobileModeBar = document.getElementById("mobileModeBar");
  const writeBtn = document.getElementById("btnOpenWrite");

  if (store.isTeacher) {
    // Teacher: cross-class dropdown visible, student badge hidden
    studentBadge.classList.add("hidden");
    teacherSelectWrap.classList.remove("hidden");
  } else if (isReady && cls) {
    // Student inside their own class: read-only badge ONLY, dropdown completely hidden
    studentBadge.classList.remove("hidden");
    document.getElementById("studentClassBadgeText").textContent = cls.name;
    teacherSelectWrap.classList.add("hidden");
  } else {
    studentBadge.classList.add("hidden");
    teacherSelectWrap.classList.add("hidden");
  }

  // Hide Wall/Book switcher & Write CTA when on Gatekeeper or Loading screen
  modeToggleWrap.classList.toggle("sm:flex", isReady);
  modeToggleWrap.classList.toggle("hidden", true); // keeps hidden on <sm, sm:flex only when isReady
  mobileModeBar.classList.toggle("hidden", !isReady);
  writeBtn.classList.toggle("hidden", !isReady);

  // Render Gatekeeper state if active
  if (showGatekeeper) {
    const errBox = document.getElementById("gatekeeperErrorBox");
    if (store.accessState === "not_found") {
      errBox.textContent = `找不到代碼「${store.requestedBookCode}」對應的班級館藏，請確認連結是否完整，或重新輸入老師提供的本班代碼。`;
      errBox.classList.remove("hidden");
    } else {
      errBox.classList.add("hidden");
    }

    // Demo-only quick student preview buttons
    const demoBox = document.getElementById("gatekeeperDemoShortcuts");
    if (store.mode === "demo") {
      demoBox.classList.remove("hidden");
      const demoClasses = store.getDemoQuickClasses();
      const btnsEl = document.getElementById("gatekeeperDemoButtons");
      btnsEl.innerHTML = demoClasses
        .map(
          (dc) =>
            `<button type="button" class="btn-demo-enter px-3 py-1.5 rounded-lg bg-white hover:bg-amber-50 border border-amber-300 text-xs font-bold text-ink shadow-sm transition cursor-pointer" data-code="${escapeHtml(dc.id)}">👨‍🎓 以 ${escapeHtml(dc.name)} 學生身分進入</button>`
        )
        .join("");
      btnsEl.querySelectorAll(".btn-demo-enter").forEach((btn) => {
        btn.addEventListener("click", () => {
          store.enterClassByCode(btn.dataset.code);
        });
      });
    } else {
      demoBox.classList.add("hidden");
    }
  }

  // 1. Demo banner
  document.getElementById("demoModeBanner").classList.toggle("hidden", store.mode !== "demo");

  // 2. Teacher Status Bar & Lock Icon
  const teacherBar = document.getElementById("teacherStatusBar");
  const pendingCount = store.posts.filter((p) => p.status === "pending").length;
  teacherBar.classList.toggle("hidden", !store.isTeacher);
  document.getElementById("btnQuickProjectQr").classList.toggle("hidden", !cls);

  const pendingBadge = document.getElementById("pendingBadge");
  if (store.isTeacher && pendingCount > 0) {
    pendingBadge.textContent = pendingCount;
    pendingBadge.classList.remove("hidden");
  } else {
    pendingBadge.classList.add("hidden");
  }

  const adminBtn = document.getElementById("btnTeacherAdmin");
  if (store.isTeacher) {
    adminBtn.classList.add("bg-crimson", "text-amber-50", "border-crimson");
    adminBtn.classList.remove("bg-slate-50", "text-slate-600", "border-slate-200");
  } else {
    adminBtn.classList.remove("bg-crimson", "text-amber-50", "border-crimson");
    adminBtn.classList.add("bg-slate-50", "text-slate-600", "border-slate-200");
  }

  // 3. Teacher-Only Class Dropdown
  const classSelect = document.getElementById("classSelect");
  if (store.isTeacher) {
    if (store.classes.length === 0) {
      classSelect.innerHTML = `<option value="">尚無班級（請於控制台新增）</option>`;
    } else {
      classSelect.innerHTML = store.classes
        .map(
          (c) =>
            `<option value="${escapeHtml(c.id)}" ${c.id === store.currentClassId ? "selected" : ""}>👑 ${escapeHtml(c.name)}</option>`
        )
        .join("");
    }
  } else {
    classSelect.innerHTML = "";
  }

  if (!isReady) {
    if (!document.getElementById("adminConsoleModal").classList.contains("hidden")) {
      renderAdminConsole();
    }
    return;
  }

  // 4. Hero Book Info & Live Stats
  const approvedPosts = store.posts.filter((p) => p.status === "approved");
  document.getElementById("currentBookTitle").textContent = cls ? `《${cls.bookTitle}》` : "《班級史記》";

  const ruleBadge = document.getElementById("classRuleBadge");
  if (!cls) {
    ruleBadge.textContent = "等待教師建立班級";
    ruleBadge.className = "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-stone-200 text-stone-700";
  } else if (cls.isLocked) {
    ruleBadge.textContent = "🔒 已鎖定典藏（唯讀）";
    ruleBadge.className = "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-stone-200 text-stone-700 border border-stone-300";
  } else if (cls.moderationMode === "approval") {
    ruleBadge.textContent = "🛡️ 先審後發・開放修史中";
    ruleBadge.className = "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300";
  } else {
    ruleBadge.textContent = "⚡ 即發即看・開放修史中";
    ruleBadge.className = "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200";
  }

  if (store.isTeacher && cls) {
    document.getElementById("teacherModeSummary").textContent =
      `目前班級：${cls.name} ｜ 模式：${cls.moderationMode === "approval" ? "先審後發" : "即發即看"} ｜ 待審：${pendingCount} 篇`;
  }

  const uniqueAuthors = new Set(approvedPosts.map((p) => `${p.authorSeat}-${p.authorName}`)).size;
  document.getElementById("statPostCount").textContent = approvedPosts.length;
  document.getElementById("statAuthorCount").textContent = uniqueAuthors;
  document.getElementById("statCommentCount").textContent = store.comments.length;

  // 5. Render Wall
  renderWall();

  // 6. Sync Antique Book Data
  if (bookReader) {
    bookReader.setData({
      classInfo: cls,
      posts: store.posts,
      ratings: store.ratings,
      comments: store.comments
    });
  }

  // 7. Refresh open modals if active
  if (state.activeDetailPostId && !document.getElementById("detailModal").classList.contains("hidden")) {
    renderDetailModal(state.activeDetailPostId);
  }
  if (!document.getElementById("adminConsoleModal").classList.contains("hidden")) {
    renderAdminConsole();
  }
}

function renderWall() {
  // Update category tab counts
  const counts = { ALL: store.posts.length };
  for (const cat of CATEGORY_ORDER) {
    counts[cat] = store.posts.filter((p) => p.category === cat).length;
  }
  document.querySelectorAll("#categoryFilterBar .cat-pill").forEach((btn) => {
    const c = btn.dataset.cat;
    btn.classList.toggle("active", c === state.selectedCategory);
    const countSpan = btn.querySelector(".cat-count");
    if (countSpan) countSpan.textContent = counts[c] ?? 0;
  });

  // Category Tip Bar
  const tipBox = document.getElementById("categoryTipBox");
  const catMeta = CATEGORIES.find((x) => x.key === state.selectedCategory);
  if (catMeta) {
    tipBox.classList.remove("hidden");
    document.getElementById("categoryTipTitle").textContent = `${catMeta.icon} ${catMeta.key}・${catMeta.short}`;
    document.getElementById("categoryTipDesc").innerHTML = catMeta.guide;
  } else {
    tipBox.classList.add("hidden");
  }

  // Filter & Sort
  const q = state.searchQuery.trim().toLowerCase();
  let list = store.posts.filter((p) => {
    if (state.selectedCategory !== "ALL" && p.category !== state.selectedCategory) return false;
    if (!q) return true;
    return (
      p.title.toLowerCase().includes(q) ||
      (p.subject || "").toLowerCase().includes(q) ||
      p.content.toLowerCase().includes(q) ||
      p.authorName.toLowerCase().includes(q) ||
      p.authorSeat.toLowerCase().includes(q)
    );
  });

  list.sort((a, b) => {
    // Always float pending posts to top for teacher visibility
    if (a.status !== b.status) return a.status === "pending" ? -1 : 1;

    if (state.sortBy === "rating") {
      const ra = getPostAvgRating(a.id);
      const rb = getPostAvgRating(b.id);
      if (rb.avg !== ra.avg) return rb.avg - ra.avg;
      return rb.count - ra.count;
    }
    if (state.sortBy === "comments") {
      return getPostComments(b.id).length - getPostComments(a.id).length;
    }
    if (state.sortBy === "category") {
      const ca = CATEGORY_ORDER.indexOf(a.category);
      const cb = CATEGORY_ORDER.indexOf(b.category);
      if (ca !== cb) return ca - cb;
      return b.createdAt - a.createdAt;
    }
    return b.createdAt - a.createdAt;
  });

  const grid = document.getElementById("wallGrid");
  const empty = document.getElementById("wallEmptyState");

  if (!list.length) {
    grid.innerHTML = "";
    empty.classList.remove("hidden");
    return;
  }

  empty.classList.add("hidden");
  grid.innerHTML = list
    .map((post) => {
      const rating = getPostAvgRating(post.id);
      const cmtCount = getPostComments(post.id).length;
      const isPending = post.status === "pending";
      const excerpt = post.content.length > 125 ? post.content.slice(0, 125) + "……" : post.content;

      return `
        <article class="shiji-card cat-accent-${escapeHtml(post.category)} ${isPending ? "shiji-card-pending" : ""}" data-post-id="${escapeHtml(post.id)}">
          <div class="cat-ribbon"></div>
          <div class="p-5 flex-1 flex flex-col cursor-pointer card-open-trigger">
            <!-- Top Badges -->
            <div class="flex items-center justify-between gap-2 mb-2.5">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="cat-badge px-2.5 py-0.5 rounded-full text-xs font-serif font-bold">【${escapeHtml(post.category)}】</span>
                ${
                  isPending
                    ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-200 text-amber-900">⏳ 待教師審核</span>`
                    : ""
                }
              </div>
              <span class="text-[11px] text-stone-400 shrink-0">${formatTime(post.createdAt).slice(5)}</span>
            </div>

            <!-- Title & Subject -->
            <h3 class="font-serif font-bold text-lg text-ink leading-snug mb-1 group-hover:text-crimson">
              〈${escapeHtml(post.title)}〉
            </h3>
            ${
              post.subject
                ? `<div class="text-xs text-stone-500 mb-2.5 font-medium">傳主／對象：${escapeHtml(post.subject)}</div>`
                : `<div class="mb-2"></div>`
            }

            <!-- Excerpt -->
            <p class="font-serif text-sm text-stone-700 leading-relaxed whitespace-pre-line flex-1 mb-3">${escapeHtml(excerpt)}</p>

            <!-- 太史公曰 preview -->
            ${
              post.historianComment
                ? `<div class="bg-amber-50/90 border-l-2 border-crimson px-2.5 py-1.5 rounded-r text-xs font-serif text-stone-700 mb-3 line-clamp-2">
                    <span class="font-bold text-crimson">太史公曰：</span>${escapeHtml(post.historianComment)}
                  </div>`
                : ""
            }

            <!-- Author Seal -->
            <div class="flex items-center justify-between gap-2 pt-3 border-t border-amber-200/70">
              <span class="seal-author-tag">太史令・${escapeHtml(post.authorSeat)} ${escapeHtml(post.authorName)}</span>
              <div class="flex items-center gap-3 text-xs text-stone-600 font-medium">
                <span title="平均星評" class="flex items-center gap-0.5">
                  <span class="text-amber-500 text-sm">★</span>
                  <span>${rating.text}</span>
                  <span class="text-stone-400">(${rating.count})</span>
                </span>
                <span title="讀者眉批" class="flex items-center gap-0.5">
                  <span>💬</span>
                  <span>${cmtCount}</span>
                </span>
              </div>
            </div>
          </div>

          ${
            store.isTeacher
              ? `<div class="px-4 py-2 bg-red-50/90 border-t border-red-200/80 flex items-center justify-between gap-2">
                  <span class="text-[11px] font-bold text-red-900">👑 教師速審</span>
                  <div class="flex items-center gap-1.5">
                    ${
                      isPending
                        ? `<button type="button" class="btn-card-approve px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer" data-id="${escapeHtml(post.id)}">✓ 核准上架</button>`
                        : ""
                    }
                    <button type="button" class="btn-card-delete px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer" data-id="${escapeHtml(post.id)}">🗑️ 刪除</button>
                  </div>
                </div>`
              : ""
          }
        </article>
      `;
    })
    .join("");

  // Bind Card Events
  grid.querySelectorAll(".shiji-card").forEach((card) => {
    const pid = card.dataset.postId;
    card.querySelector(".card-open-trigger")?.addEventListener("click", () => openDetailModal(pid));
  });

  grid.querySelectorAll(".btn-card-approve").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      try {
        await store.approvePost(btn.dataset.id);
        showToast("已核准該篇作品上架並編入班級古書！", "success");
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });

  grid.querySelectorAll(".btn-card-delete").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (!confirm("確定要永久刪除這篇作品（含其評分與眉批）嗎？")) return;
      try {
        await store.deletePost(btn.dataset.id);
        showToast("已刪除此篇作品。", "warning");
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });
}

/* =========================================================================
   MODE SWITCHING (WALL vs ANTIQUE BOOK)
   ========================================================================= */

function setViewMode(mode) {
  state.viewMode = mode;
  document.getElementById("wallView").classList.toggle("hidden", mode !== "wall");
  document.getElementById("bookView").classList.toggle("hidden", mode !== "book");

  document.getElementById("btnViewWall").classList.toggle("active", mode === "wall");
  document.getElementById("btnViewBook").classList.toggle("active", mode === "book");
  document.getElementById("btnViewWallMobile").classList.toggle("active", mode === "wall");
  document.getElementById("btnViewBookMobile").classList.toggle("active", mode === "book");

  if (mode === "book" && bookReader) {
    bookReader.render();
  }
}

/* =========================================================================
   WRITE MODAL (提筆修史)
   ========================================================================= */

function renderWriteCategoryPicker() {
  const grid = document.getElementById("writeCategoryGrid");
  grid.innerHTML = CATEGORIES.map(
    (c) => `
    <button type="button" data-write-cat="${c.key}" class="write-cat-card ${state.writeCategory === c.key ? "selected" : ""}">
      <div class="text-lg leading-none mb-1">${c.icon}</div>
      <div class="font-serif font-bold text-sm text-ink">${c.key}</div>
      <div class="text-[10px] text-stone-500 mt-0.5">${c.short}</div>
    </button>
  `
  ).join("");

  const activeCat = CATEGORIES.find((c) => c.key === state.writeCategory) || CATEGORIES[4];
  document.getElementById("writeCategoryGuide").innerHTML = activeCat.guide;
  document.getElementById("inputTitle").placeholder = activeCat.placeholder;
  document.getElementById("btnInsertTableTemplate").classList.toggle("hidden", state.writeCategory !== "表");

  grid.querySelectorAll("[data-write-cat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.writeCategory = btn.dataset.writeCat;
      renderWriteCategoryPicker();
    });
  });
}

function openWriteModal(presetCategory = null) {
  const cls = store.getCurrentClass();
  if (!cls) {
    showToast("目前尚未建立班級館藏，請先由教師登入建立班級。", "warning");
    return;
  }
  if (cls.isLocked && !store.isTeacher) {
    showToast("本班史記目前由老師鎖定為唯讀典藏，暫停新投稿喔！", "warning");
    return;
  }

  if (presetCategory && CATEGORY_ORDER.includes(presetCategory)) {
    state.writeCategory = presetCategory;
  }
  renderWriteCategoryPicker();

  const saved = loadRememberedIdentity();
  if (!document.getElementById("inputAuthorSeat").value) {
    document.getElementById("inputAuthorSeat").value = saved.seat;
  }
  if (!document.getElementById("inputAuthorName").value) {
    document.getElementById("inputAuthorName").value = saved.name;
  }

  document.getElementById("writeClassHint").textContent = `將歸檔至：${cls.name}《${cls.bookTitle}》`;
  document.getElementById("writeModerationNotice").textContent =
    cls.moderationMode === "approval" && !store.isTeacher
      ? "🛡️ 本班目前為「先審後發」模式：送出後將由老師審核通過才公開上架喔！"
      : "⚡ 本班目前為「即發即看」模式：送出後會立即歸檔公開；請維持友善禮儀，老師可隨時刪除不當內容。";

  openModal("writeModal");
}

/* =========================================================================
   DETAIL MODAL (作品詳情、五星評分與讀者眉批)
   ========================================================================= */

function updateStarPickerUI(stars) {
  document.querySelectorAll("#starPicker .star-btn").forEach((btn) => {
    const val = Number(btn.dataset.star);
    btn.classList.toggle("text-amber-500", val <= stars);
    btn.classList.toggle("text-stone-300", val > stars);
  });
  document.getElementById("starLabel").textContent = stars ? STAR_LABELS[stars] : "點選星等";
}

function openDetailModal(postId) {
  state.activeDetailPostId = postId;
  state.selectedStars = 0;
  updateStarPickerUI(0);

  const saved = loadRememberedIdentity();
  document.getElementById("rateSeat").value = saved.seat;
  document.getElementById("rateName").value = saved.name;
  document.getElementById("commentSeat").value = saved.seat;
  document.getElementById("commentName").value = saved.name;
  document.getElementById("commentContent").value = "";

  renderDetailModal(postId);
  openModal("detailModal");
}

function renderDetailModal(postId) {
  const post = store.posts.find((p) => p.id === postId);
  if (!post) {
    closeModal("detailModal");
    return;
  }
  const cls = store.getCurrentClass();
  const isLocked = Boolean(cls?.isLocked) && !store.isTeacher;
  const isPending = post.status === "pending";

  const catBadge = document.getElementById("detailCatBadge");
  catBadge.textContent = `【${post.category}】`;
  catBadge.className = `cat-accent-${post.category} cat-badge px-2.5 py-0.5 rounded-full text-xs font-serif font-bold shrink-0`;

  document.getElementById("detailTitle").textContent = `〈${post.title}〉`;
  document.getElementById("detailPendingBadge").classList.toggle("hidden", !isPending);
  document.getElementById("btnJumpToBookPage").classList.toggle("hidden", isPending);

  document.getElementById("detailAuthorStamp").textContent = `太史令・${post.authorSeat} ${post.authorName}`;
  const subjTag = document.getElementById("detailSubjectTag");
  if (post.subject) {
    subjTag.textContent = `傳主／對象：${post.subject}`;
    subjTag.classList.remove("hidden");
  } else {
    subjTag.classList.add("hidden");
  }
  document.getElementById("detailDate").textContent = formatTime(post.createdAt);
  document.getElementById("detailContent").textContent = post.content;

  const hBox = document.getElementById("detailHistorianBox");
  if (post.historianComment) {
    hBox.classList.remove("hidden");
    document.getElementById("detailHistorianText").textContent = post.historianComment;
  } else {
    hBox.classList.add("hidden");
  }

  // Teacher Actions
  const teacherActions = document.getElementById("detailTeacherActions");
  teacherActions.classList.toggle("hidden", !store.isTeacher);
  document.getElementById("btnDetailApprove").classList.toggle("hidden", !isPending);

  // Ratings
  const ratings = getPostRatings(postId);
  const avg = getPostAvgRating(postId);
  document.getElementById("detailAvgRating").textContent = avg.count ? `★ ${avg.text}` : "—";
  document.getElementById("detailRatingCount").textContent = `(${avg.count} 人評分)`;

  document.getElementById("ratingFormContainer").classList.toggle("hidden", isLocked || isPending);

  const ratersList = document.getElementById("recentRatersList");
  ratersList.innerHTML = ratings
    .slice(0, 8)
    .map(
      (r) =>
        `<span class="text-[11px] bg-white border border-amber-200 px-2 py-0.5 rounded-full text-stone-600">${escapeHtml(r.raterSeat)} ${escapeHtml(r.raterName)} <strong class="text-amber-600">${r.stars}★</strong></span>`
    )
    .join("");

  // Comments
  const comments = getPostComments(postId);
  document.getElementById("detailCommentCountBadge").textContent = `${comments.length} 則`;
  document.getElementById("commentForm").classList.toggle("hidden", isLocked || isPending);

  const commentsEl = document.getElementById("detailCommentsList");
  if (!comments.length) {
    commentsEl.innerHTML = `<p class="text-xs text-stone-400 text-center py-6 font-serif">尚無讀者眉批，歡迎成為第一位留言欣賞的同學！</p>`;
  } else {
    commentsEl.innerHTML = comments
      .map(
        (c) => `
        <div class="bg-white border border-amber-200/80 rounded-xl p-3 text-xs space-y-1">
          <div class="flex items-center justify-between gap-2">
            <span class="font-bold text-ink">${escapeHtml(c.authorSeat)} ${escapeHtml(c.authorName)}</span>
            <div class="flex items-center gap-2">
              <span class="text-[10px] text-stone-400">${formatTime(c.createdAt).slice(5)}</span>
              ${
                store.isTeacher
                  ? `<button type="button" class="btn-del-comment text-red-500 hover:text-red-700 font-bold cursor-pointer" data-cmt-id="${escapeHtml(c.id)}" title="刪除此則不當眉批">🗑️ 刪除</button>`
                  : ""
              }
            </div>
          </div>
          <p class="text-stone-700 leading-relaxed whitespace-pre-wrap font-serif text-sm">${escapeHtml(c.content)}</p>
        </div>
      `
      )
      .join("");

    commentsEl.querySelectorAll(".btn-del-comment").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("確定要刪除這則眉批評論嗎？")) return;
        try {
          await store.deleteComment(btn.dataset.cmtId);
          showToast("已刪除該則眉批評論。", "warning");
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    });
  }
}

/* =========================================================================
   TEACHER LOGIN & ADMIN CONSOLE
   ========================================================================= */

function openTeacherLoginModal() {
  if (store.isTeacher) {
    openAdminConsole();
    return;
  }

  const emailGroup = document.getElementById("teacherEmailGroup");
  const emailInput = document.getElementById("teacherEmailInput");
  const hint = document.getElementById("teacherLoginHint");
  const errEl = document.getElementById("teacherLoginError");
  errEl.classList.add("hidden");
  document.getElementById("teacherPasswordInput").value = "";

  if (store.mode === "firebase") {
    emailGroup.classList.remove("hidden");
    emailInput.required = true;
    hint.textContent = "請使用您在 Firebase Authentication 建立的教師帳號與密碼登入。";
  } else {
    emailGroup.classList.add("hidden");
    emailInput.required = false;
    hint.textContent = "目前為單機示範模式，採 SHA-256 單向雜湊驗證教師管理密碼（請見教學說明文件）。";
  }

  openModal("teacherLoginModal");
  setTimeout(() => {
    if (store.mode === "firebase") emailInput.focus();
    else document.getElementById("teacherPasswordInput").focus();
  }, 60);
}

function openAdminConsole(tab = "settings") {
  state.activeAdminTab = tab;
  renderAdminConsole();
  openModal("adminConsoleModal");
}

function renderAdminConsole() {
  const cls = store.getCurrentClass();
  document.getElementById("adminCurrentClassLabel").textContent = cls
    ? `目前管理班級：${cls.name}《${cls.bookTitle}》`
    : "尚未選擇班級";

  const pendingPosts = store.posts.filter((p) => p.status === "pending");
  document.getElementById("adminPendingTabCount").textContent = pendingPosts.length;

  // Tabs highlight
  document.querySelectorAll(".admin-tab-btn").forEach((btn) => {
    const active = btn.dataset.adminTab === state.activeAdminTab;
    btn.classList.toggle("border-crimson", active);
    btn.classList.toggle("text-crimson", active);
    btn.classList.toggle("border-transparent", !active);
    btn.classList.toggle("text-stone-500", !active);
  });
  document.getElementById("adminTabSettings").classList.toggle("hidden", state.activeAdminTab !== "settings");
  document.getElementById("adminTabPending").classList.toggle("hidden", state.activeAdminTab !== "pending");
  document.getElementById("adminTabClasses").classList.toggle("hidden", state.activeAdminTab !== "classes");
  document.getElementById("adminTabExport").classList.toggle("hidden", state.activeAdminTab !== "export");

  // Tab 1: Settings
  if (cls) {
    const btnInstant = document.getElementById("btnModeInstant");
    const btnApproval = document.getElementById("btnModeApproval");
    const isApproval = cls.moderationMode === "approval";

    btnInstant.className = `px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
      !isApproval ? "bg-emerald-600 text-white shadow-sm" : "text-stone-600 hover:bg-stone-100"
    }`;
    btnApproval.className = `px-3 py-1.5 rounded-md text-xs font-bold transition cursor-pointer ${
      isApproval ? "bg-amber-600 text-white shadow-sm" : "text-stone-600 hover:bg-stone-100"
    }`;

    const btnLock = document.getElementById("btnToggleClassLock");
    if (cls.isLocked) {
      btnLock.textContent = "🔒 目前已鎖定唯讀（點擊解除鎖定）";
      btnLock.className = "px-4 py-2 rounded-lg text-xs font-bold bg-red-600 hover:bg-red-700 text-white transition shrink-0 cursor-pointer";
    } else {
      btnLock.textContent = "🔓 目前開放投稿中（點擊鎖定典藏）";
      btnLock.className = "px-4 py-2 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition shrink-0 cursor-pointer";
    }
  }

  // Tab 2: Pending Queue
  const pendingContainer = document.getElementById("pendingListContainer");
  if (!pendingPosts.length) {
    pendingContainer.innerHTML = `<div class="text-center py-10 text-stone-400 text-sm font-serif">🎉 太棒了！目前本班沒有待審核的作品。</div>`;
  } else {
    pendingContainer.innerHTML = pendingPosts
      .map(
        (p) => `
        <div class="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="px-2 py-0.5 rounded bg-white border border-amber-300 text-xs font-serif font-bold">【${escapeHtml(p.category)}】</span>
              <span class="font-serif font-bold text-base text-ink">〈${escapeHtml(p.title)}〉</span>
              <span class="seal-author-tag">${escapeHtml(p.authorSeat)} ${escapeHtml(p.authorName)}</span>
            </div>
            <span class="text-xs text-stone-500">${formatTime(p.createdAt)}</span>
          </div>
          <p class="font-serif text-sm text-stone-700 whitespace-pre-wrap bg-white/80 p-3 rounded-lg border border-amber-200">${escapeHtml(p.content)}</p>
          ${
            p.historianComment
              ? `<p class="text-xs font-serif text-crimson"><strong>太史公曰：</strong>${escapeHtml(p.historianComment)}</p>`
              : ""
          }
          <div class="flex items-center justify-end gap-2 pt-1">
            <button type="button" class="btn-pending-reject px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer" data-id="${escapeHtml(p.id)}">✕ 退回並刪除</button>
            <button type="button" class="btn-pending-approve px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer" data-id="${escapeHtml(p.id)}">✓ 核准公開上架</button>
          </div>
        </div>
      `
      )
      .join("");

    pendingContainer.querySelectorAll(".btn-pending-approve").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await store.approvePost(btn.dataset.id);
        showToast("已核准上架！", "success");
      });
    });
    pendingContainer.querySelectorAll(".btn-pending-reject").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("確定退回並刪除此篇待審稿件？")) return;
        await store.deletePost(btn.dataset.id);
        showToast("已退回並刪除稿件。", "warning");
      });
    });
  }

  // Tab 3: Class Management (含各班專屬隨機連結與 QR Code 投影)
  const classesList = document.getElementById("adminClassesList");
  classesList.innerHTML = store.classes
    .map(
      (c) => `
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-amber-200 rounded-xl px-4 py-3">
        <div class="min-w-0">
          <div class="font-bold text-sm text-ink flex items-center flex-wrap gap-1.5">
            <span>${escapeHtml(c.name)}</span>
            <span class="font-serif font-normal text-stone-600">《${escapeHtml(c.bookTitle)}》</span>
            ${c.id === store.currentClassId ? `<span class="text-[10px] px-1.5 py-0.5 rounded bg-crimson text-white">目前檢視</span>` : ""}
          </div>
          <div class="text-xs text-stone-500 mt-1 flex items-center flex-wrap gap-x-2 gap-y-0.5">
            <span>專屬代碼：<code class="bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded font-mono text-crimson font-bold select-all">${escapeHtml(c.id)}</code></span>
            <span>｜ 審核：${c.moderationMode === "approval" ? "先審後發" : "即發即看"}</span>
            <span>｜ ${c.isLocked ? "🔒 已鎖定" : "🔓 開放中"}</span>
          </div>
        </div>
        <div class="flex items-center flex-wrap gap-1.5 shrink-0">
          <button type="button" class="btn-qr-cls px-2.5 py-1 rounded bg-indigoBook hover:bg-slate-800 text-amber-50 text-xs font-bold cursor-pointer" data-cid="${escapeHtml(c.id)}">📱 QR Code</button>
          <button type="button" class="btn-copy-cls px-2.5 py-1 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-xs font-bold text-ink cursor-pointer" data-cid="${escapeHtml(c.id)}">🔗 複製連結</button>
          ${
            c.id !== store.currentClassId
              ? `<button type="button" class="btn-switch-cls px-2.5 py-1 rounded border border-stone-300 text-xs font-bold text-ink hover:bg-stone-50 cursor-pointer" data-cid="${escapeHtml(c.id)}">切換檢視</button>`
              : ""
          }
          <button type="button" class="btn-del-cls px-2.5 py-1 rounded border border-red-200 text-xs font-bold text-red-600 hover:bg-red-50 cursor-pointer" data-cid="${escapeHtml(c.id)}" data-cname="${escapeHtml(c.name)}">刪除</button>
        </div>
      </div>
    `
    )
    .join("");

  classesList.querySelectorAll(".btn-qr-cls").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = store.classes.find((x) => x.id === btn.dataset.cid);
      if (target) openQrModal(target);
    });
  });
  classesList.querySelectorAll(".btn-copy-cls").forEach((btn) => {
    btn.addEventListener("click", () => {
      const url = store.buildClassUrl(btn.dataset.cid);
      copyTextToClipboard(url, "🔗 已複製該班專屬連結！學生打開即鎖定於該班。");
    });
  });
  classesList.querySelectorAll(".btn-switch-cls").forEach((btn) => {
    btn.addEventListener("click", () => {
      store.selectClass(btn.dataset.cid);
      showToast("已切換班級館藏。", "info");
    });
  });
  classesList.querySelectorAll(".btn-del-cls").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm(`確定要刪除「${btn.dataset.cname}」班級館藏嗎？`)) return;
      try {
        await store.deleteClass(btn.dataset.cid);
        showToast("已刪除班級館藏。", "warning");
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });

  // Tab 4: Student Participation Stats Table
  const statsMap = computeStudentStats();
  const tbody = document.getElementById("adminStudentStatsBody");
  if (!statsMap.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center py-6 text-stone-400">尚無學生投稿或互動資料</td></tr>`;
  } else {
    tbody.innerHTML = statsMap
      .map(
        (row) => `
        <tr class="hover:bg-amber-50/60">
          <td class="px-3 py-2 font-mono font-bold">${escapeHtml(row.seat)}</td>
          <td class="px-3 py-2 font-bold text-ink">${escapeHtml(row.name)}</td>
          <td class="px-3 py-2 text-center font-bold text-crimson">${row.postCount}</td>
          <td class="px-3 py-2 text-center text-stone-600">${row.totalChars}</td>
          <td class="px-3 py-2 text-center text-amber-700">${row.ratingCount}</td>
          <td class="px-3 py-2 text-center text-indigoBook">${row.commentCount}</td>
        </tr>
      `
      )
      .join("");
  }
}

function computeStudentStats() {
  const map = new Map();
  const ensure = (seat, name) => {
    const key = `${seat.trim()}__${name.trim()}`;
    if (!map.has(key)) {
      map.set(key, {
        seat: seat.trim(),
        name: name.trim(),
        postCount: 0,
        totalChars: 0,
        ratingCount: 0,
        commentCount: 0
      });
    }
    return map.get(key);
  };

  for (const p of store.posts) {
    const entry = ensure(p.authorSeat, p.authorName);
    entry.postCount += 1;
    entry.totalChars += (p.content || "").length + (p.historianComment || "").length;
  }
  for (const r of store.ratings) {
    ensure(r.raterSeat, r.raterName).ratingCount += 1;
  }
  for (const c of store.comments) {
    ensure(c.authorSeat, c.authorName).commentCount += 1;
  }

  return Array.from(map.values()).sort((a, b) =>
    a.seat.localeCompare(b.seat, "zh-Hant", { numeric: true })
  );
}

/* =========================================================================
   QR CODE PROJECTION & CLIPBOARD HELPERS
   ========================================================================= */

let activeQrClass = null;

async function copyTextToClipboard(text, successMsg) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    showToast(successMsg || "已複製到剪貼簿！", "success");
  } catch (_) {
    showToast("無法自動複製，請手動選取網址複製。", "warning");
  }
}

function openQrModal(cls) {
  if (!cls) return;
  activeQrClass = cls;
  const fullUrl = store.buildClassUrl(cls.id);

  document.getElementById("qrModalTitle").textContent = `${cls.name}《${cls.bookTitle}》`;
  document.getElementById("qrModalSubtitle").textContent = `請 ${cls.name} 同學掃描下方 QR Code 進入本班專屬史館`;
  document.getElementById("qrSecretCodeText").textContent = cls.id;
  document.getElementById("qrFullUrlText").textContent = fullUrl;

  const box = document.getElementById("qrCodeCanvasBox");
  box.innerHTML = "";
  if (typeof global.QRCode !== "undefined") {
    new global.QRCode(box, {
      text: fullUrl,
      width: 210,
      height: 210,
      colorDark: "#1B365D",
      colorLight: "#FFFFFF",
      correctLevel: global.QRCode.CorrectLevel.M
    });
  } else {
    box.innerHTML = `<div class="text-xs text-stone-500 p-4 text-center">離線環境無法載入 QR 模組，<br>請直接複製下方專屬連結或代碼！</div>`;
  }

  openModal("qrModal");
}

/* =========================================================================
   CSV EXPORT (UTF-8 WITH BOM FOR EXCEL)
   ========================================================================= */

function downloadCsv(filename, headers, rows) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csvBody = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\r\n");
  const blob = new Blob(["\uFEFF" + csvBody], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* =========================================================================
   EVENT LISTENERS & INITIALIZATION
   ========================================================================= */

function bindEvents() {
  // Gatekeeper Manual Class Code Form & Teacher Login Shortcut
  document.getElementById("gatekeeperForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const code = document.getElementById("gatekeeperCodeInput").value.trim();
    if (!code) return;
    store.enterClassByCode(code);
  });
  document.getElementById("btnGatekeeperTeacherLogin").addEventListener("click", openTeacherLoginModal);

  // Quick Project QR Code in Teacher Status Bar & QR Modal buttons
  document.getElementById("btnQuickProjectQr").addEventListener("click", () => {
    const cls = store.getCurrentClass();
    if (cls) openQrModal(cls);
  });
  document.getElementById("btnQrCopyUrl").addEventListener("click", () => {
    if (!activeQrClass) return;
    copyTextToClipboard(
      store.buildClassUrl(activeQrClass.id),
      `🔗 已複製 ${activeQrClass.name} 專屬連結！`
    );
  });
  document.getElementById("btnQrDownloadImg").addEventListener("click", () => {
    if (!activeQrClass) return;
    const box = document.getElementById("qrCodeCanvasBox");
    const canvas = box.querySelector("canvas");
    const img = box.querySelector("img");
    const dataUrl = canvas ? canvas.toDataURL("image/png") : img?.src;
    if (!dataUrl) {
      showToast("目前沒有可下載的 QR Code 圖檔。", "warning");
      return;
    }
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `${activeQrClass.name}_史記專屬QRCode.png`;
    a.click();
    showToast("💾 已下載本班專屬 QR Code 圖檔！", "success");
  });

  // Class switcher (Teacher-only)
  document.getElementById("classSelect").addEventListener("change", (e) => {
    if (e.target.value) {
      store.selectClass(e.target.value);
      if (bookReader) bookReader.goToPage(0);
    }
  });

  // View Mode Switchers
  document.getElementById("btnViewWall").addEventListener("click", () => setViewMode("wall"));
  document.getElementById("btnViewBook").addEventListener("click", () => setViewMode("book"));
  document.getElementById("btnViewWallMobile").addEventListener("click", () => setViewMode("wall"));
  document.getElementById("btnViewBookMobile").addEventListener("click", () => setViewMode("book"));

  // Category Filter Pills
  document.querySelectorAll("#categoryFilterBar .cat-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedCategory = btn.dataset.cat;
      renderWall();
    });
  });

  // Search & Sort
  document.getElementById("searchInput").addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderWall();
  });
  document.getElementById("sortSelect").addEventListener("change", (e) => {
    state.sortBy = e.target.value;
    renderWall();
  });

  // Open Write Modal triggers
  document.getElementById("btnOpenWrite").addEventListener("click", () => openWriteModal());
  document.getElementById("btnEmptyWrite").addEventListener("click", () => openWriteModal());
  document.getElementById("btnQuickWriteCat").addEventListener("click", () => openWriteModal(state.selectedCategory));

  // Char counter & Table template helper
  const contentInput = document.getElementById("inputContent");
  contentInput.addEventListener("input", () => {
    document.getElementById("contentCharCount").textContent = `${contentInput.value.length} / 5000 字`;
  });
  document.getElementById("btnInsertTableTemplate").addEventListener("click", () => {
    const tpl =
      "【九月・開學篇】\n【十月・校慶／運動會】\n【十一月・段考與趣事】\n【十二月・歲末盛事】";
    contentInput.value = contentInput.value ? contentInput.value + "\n\n" + tpl : tpl;
    contentInput.dispatchEvent(new Event("input"));
    contentInput.focus();
  });

  // Submit New Post
  document.getElementById("writeForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("btnSubmitPost");
    btn.disabled = true;
    btn.textContent = "歸檔中…";

    try {
      const seat = document.getElementById("inputAuthorSeat").value.trim();
      const name = document.getElementById("inputAuthorName").value.trim();
      const title = document.getElementById("inputTitle").value.trim();
      const subject = document.getElementById("inputSubject").value.trim();
      const content = document.getElementById("inputContent").value.trim();
      const historianComment = document.getElementById("inputHistorianComment").value.trim();

      saveRememberedIdentity(seat, name);

      const res = await store.addPost({
        category: state.writeCategory,
        title,
        subject,
        content,
        historianComment,
        authorSeat: seat,
        authorName: name
      });

      // Reset body fields (keep author seat/name remembered)
      document.getElementById("inputTitle").value = "";
      document.getElementById("inputSubject").value = "";
      document.getElementById("inputContent").value = "";
      document.getElementById("inputHistorianComment").value = "";
      document.getElementById("contentCharCount").textContent = "0 / 5000 字";
      closeModal("writeModal");

      if (res.status === "pending") {
        showToast("已送出稿件！待老師審核通過後就會公開上架並編入古書喔。", "info");
      } else {
        showToast("🎉 蓋印歸檔成功！你的作品已收入班級史記展示牆與古書中！", "success");
      }
    } catch (err) {
      showToast(err.message || "投稿失敗，請稍後再試。", "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "📜 蓋印歸檔送出";
    }
  });

  // Star Rating Picker & Submit
  document.querySelectorAll("#starPicker .star-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedStars = Number(btn.dataset.star);
      updateStarPickerUI(state.selectedStars);
    });
  });

  document.getElementById("btnSubmitRating").addEventListener("click", async () => {
    const seat = document.getElementById("rateSeat").value.trim();
    const name = document.getElementById("rateName").value.trim();
    if (!seat || !name) {
      showToast("請填寫你的座號與姓名才能蓋印評星喔！", "warning");
      return;
    }
    if (!state.selectedStars) {
      showToast("請先點選 1 到 5 顆星等！", "warning");
      return;
    }
    try {
      saveRememberedIdentity(seat, name);
      await store.addRating({
        postId: state.activeDetailPostId,
        stars: state.selectedStars,
        raterSeat: seat,
        raterName: name
      });
      state.selectedStars = 0;
      updateStarPickerUI(0);
      showToast("🌟 已成功蓋印評星！", "success");
    } catch (err) {
      showToast(err.message || "評分送出失敗。", "error");
    }
  });

  // Comment Submit
  document.getElementById("commentForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const seat = document.getElementById("commentSeat").value.trim();
    const name = document.getElementById("commentName").value.trim();
    const content = document.getElementById("commentContent").value.trim();
    if (!seat || !name || !content) return;

    try {
      saveRememberedIdentity(seat, name);
      await store.addComment({
        postId: state.activeDetailPostId,
        content,
        authorSeat: seat,
        authorName: name
      });
      document.getElementById("commentContent").value = "";
      showToast("💬 已成功題寫讀者眉批！", "success");
    } catch (err) {
      showToast(err.message || "留言送出失敗。", "error");
    }
  });

  // Jump from Detail Modal to Antique Book Page
  document.getElementById("btnJumpToBookPage").addEventListener("click", () => {
    const pid = state.activeDetailPostId;
    closeModal("detailModal");
    setViewMode("book");
    if (bookReader && pid) bookReader.goToPost(pid);
  });

  // Teacher Actions inside Detail Modal
  document.getElementById("btnDetailApprove").addEventListener("click", async () => {
    if (!state.activeDetailPostId) return;
    await store.approvePost(state.activeDetailPostId);
    showToast("已核准該篇作品上架！", "success");
  });
  document.getElementById("btnDetailDelete").addEventListener("click", async () => {
    if (!state.activeDetailPostId) return;
    if (!confirm("確定要永久刪除這篇作品（含其所有評分與眉批）嗎？")) return;
    await store.deletePost(state.activeDetailPostId);
    closeModal("detailModal");
    showToast("已刪除此篇作品。", "warning");
  });

  // Antique Book Controls
  document.getElementById("btnBookCover").addEventListener("click", () => bookReader.goToPage(0, "prev"));
  document.getElementById("btnBookToc").addEventListener("click", () => bookReader.goToPage(1, "next"));
  document.getElementById("btnBookPrev").addEventListener("click", () => bookReader.prevPage());
  document.getElementById("btnBookNext").addEventListener("click", () => bookReader.nextPage());
  document.getElementById("btnToggleWritingMode").addEventListener("click", () => {
    const isVert = bookReader.toggleWritingMode();
    document.getElementById("writingModeLabel").textContent = isVert ? "🔤 切換現代橫書" : "🔤 切換古風直書";
  });
  document.getElementById("btnToggleSound").addEventListener("click", () => {
    const on = bookReader.toggleSound();
    document.getElementById("soundModeLabel").textContent = on ? "🔊 翻頁音效：開" : "🔇 翻頁音效：關";
  });
  document.getElementById("btnPrintBook").addEventListener("click", () => {
    bookReader.renderPrintVersion();
    window.print();
  });

  // Keyboard navigation in book mode
  document.addEventListener("keydown", (e) => {
    if (state.viewMode !== "book") return;
    const anyModalOpen = Array.from(document.querySelectorAll(".modal-backdrop")).some(
      (m) => !m.classList.contains("hidden")
    );
    if (anyModalOpen) return;
    if (e.key === "ArrowRight") bookReader.nextPage();
    if (e.key === "ArrowLeft") bookReader.prevPage();
  });

  // Teacher Admin Triggers
  document.getElementById("btnTeacherAdmin").addEventListener("click", openTeacherLoginModal);
  document.getElementById("btnOpenAdminDrawer").addEventListener("click", () => openAdminConsole("settings"));
  document.getElementById("btnTeacherLogout").addEventListener("click", async () => {
    await store.logoutTeacher();
    closeModal("adminConsoleModal");
    showToast("已登出教師管理模式。", "info");
  });

  // Teacher Login Submit
  document.getElementById("teacherLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("teacherLoginError");
    errEl.classList.add("hidden");
    const btn = document.getElementById("btnDoTeacherLogin");
    btn.disabled = true;
    btn.textContent = "驗證中…";

    try {
      await store.loginTeacher({
        email: document.getElementById("teacherEmailInput").value,
        password: document.getElementById("teacherPasswordInput").value
      });
      document.getElementById("teacherPasswordInput").value = "";
      closeModal("teacherLoginModal");
      showToast("👑 歡迎回來，太史館總編！", "success");
      openAdminConsole("settings");
    } catch (err) {
      errEl.textContent = err.message || "登入驗證失敗，請檢查帳號與密碼。";
      errEl.classList.remove("hidden");
    } finally {
      btn.disabled = false;
      btn.textContent = "驗證登入";
    }
  });

  // Admin Console Tabs
  document.querySelectorAll(".admin-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeAdminTab = btn.dataset.adminTab;
      renderAdminConsole();
    });
  });

  // Admin Settings Buttons
  document.getElementById("btnModeInstant").addEventListener("click", async () => {
    const cls = store.getCurrentClass();
    if (!cls) return;
    await store.updateClassSettings(cls.id, { moderationMode: "instant" });
    showToast("已切換為「即發即看」模式！", "success");
  });
  document.getElementById("btnModeApproval").addEventListener("click", async () => {
    const cls = store.getCurrentClass();
    if (!cls) return;
    await store.updateClassSettings(cls.id, { moderationMode: "approval" });
    showToast("已切換為「先審後發」模式！", "info");
  });
  document.getElementById("btnToggleClassLock").addEventListener("click", async () => {
    const cls = store.getCurrentClass();
    if (!cls) return;
    await store.updateClassSettings(cls.id, { isLocked: !cls.isLocked });
    showToast(cls.isLocked ? "已解除鎖定，重新開放投稿！" : "已鎖定為典藏唯讀模式。", "info");
  });

  // Add Class Form
  document.getElementById("addClassForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("newClassName").value.trim();
    const bookTitle = document.getElementById("newBookTitle").value.trim();
    if (!name || !bookTitle) return;
    try {
      const secretId = await store.addClass({ name, bookTitle });
      document.getElementById("newClassName").value = "";
      document.getElementById("newBookTitle").value = "";
      showToast(`已新增「${name}」（專屬代碼：${secretId}），可點「QR Code」投影給學生！`, "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // CSV Exports
  document.getElementById("btnExportPostsCsv").addEventListener("click", () => {
    const cls = store.getCurrentClass();
    const headers = ["班級", "狀態", "五體類別", "篇名", "傳主對象", "太史令座號", "太史令姓名", "字數", "平均星評", "評分人數", "眉批則數", "正文", "太史公曰", "投稿時間"];
    const rows = store.posts.map((p) => {
      const r = getPostAvgRating(p.id);
      const cCount = getPostComments(p.id).length;
      return [
        cls?.name || "",
        p.status === "approved" ? "已上架" : "待審核",
        p.category,
        p.title,
        p.subject || "",
        p.authorSeat,
        p.authorName,
        (p.content || "").length + (p.historianComment || "").length,
        r.text,
        r.count,
        cCount,
        p.content,
        p.historianComment || "",
        formatTime(p.createdAt)
      ];
    });
    downloadCsv(`${cls?.name || "班級"}_史記作品明細.csv`, headers, rows);
    showToast("已匯出作品明細 CSV！", "success");
  });

  document.getElementById("btnExportSummaryCsv").addEventListener("click", () => {
    const cls = store.getCurrentClass();
    const stats = computeStudentStats();
    const headers = ["班級", "座號", "太史令姓名", "投稿篇數", "總字數", "星評次數", "眉批則數"];
    const rows = stats.map((s) => [cls?.name || "", s.seat, s.name, s.postCount, s.totalChars, s.ratingCount, s.commentCount]);
    downloadCsv(`${cls?.name || "班級"}_太史令參與統計.csv`, headers, rows);
    showToast("已匯出學生參與統計 CSV！", "success");
  });

  // Setup info modal
  document.getElementById("btnShowSetupInfo").addEventListener("click", () => openModal("setupInfoModal"));

  // Close Modals (button + backdrop click + ESC)
  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.close));
  });
  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document.querySelectorAll(".modal-backdrop:not(.hidden)").forEach((m) => closeModal(m.id));
    }
  });
}

async function bootstrap() {
  bookReader = new AntiqueBookReader({
    containerEl: document.getElementById("antiqueBook"),
    printContainerEl: document.getElementById("printBookContainer"),
    indicatorEl: document.getElementById("bookPageIndicator"),
    prevBtn: document.getElementById("btnBookPrev"),
    nextBtn: document.getElementById("btnBookNext"),
    onOpenPostDetail: (postId) => openDetailModal(postId)
  });

  bindEvents();
  store.subscribe(() => renderAll());
  await store.init();
}

bootstrap();
})(window);
