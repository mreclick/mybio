/* mreclick portfolio — interactions, filters, GitHub sign-in/messages. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const STATIC_HOST = location.protocol === "file:" || location.hostname.endsWith(".github.io");
  const LOCAL_PREVIEW = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const API_META = document.querySelector('meta[name="sg-api"]');
  const API_BASE = STATIC_HOST && API_META ? String(API_META.getAttribute("content") || "").replace(/\/+$/, "") : "";
  const CAN_API = (!STATIC_HOST || Boolean(API_BASE)) && !LOCAL_PREVIEW;
  const OAUTH_RETURN = "https://mreclick.github.io/ScreenGlass/";
  const TOKEN_KEY = "sg_token";
  const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch (_) { return ""; } };
  const setToken = (token) => { try { if (token) localStorage.setItem(TOKEN_KEY, token); else localStorage.removeItem(TOKEN_KEY); } catch (_) {} };
  const api = async (path, options = {}) => {
    const headers = { ...(options.headers || {}) };
    if (options.body) headers["Content-Type"] = "application/json";
    if (API_BASE) { const token = getToken(); if (token) headers.Authorization = `Bearer ${token}`; }
    const res = await fetch(`${API_BASE}${path}`, { credentials: API_BASE ? "omit" : "same-origin", ...options, headers, body: options.body ? JSON.stringify(options.body) : undefined });
    let data = null; try { data = await res.json(); } catch (_) { data = null; }
    if (!res.ok) { const error = new Error((data && data.error) || `Request failed (${res.status})`); error.status = res.status; throw error; }
    return data;
  };

  function toast(message, kind = "") {
    const host = $("toasts"); if (!host) return;
    if (Array.from(host.children).some((node) => node.textContent === message && !node.classList.contains("out"))) return;
    const el = document.createElement("div"); el.className = `toast ${kind}`.trim(); el.textContent = message; host.appendChild(el);
    setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 300); }, 3600);
  }

  const year = $("year"); if (year) year.textContent = String(new Date().getFullYear());

  let scrollRaf = null;
  function cancelSmoothScroll() { if (scrollRaf) { cancelAnimationFrame(scrollRaf); scrollRaf = null; document.documentElement.style.scrollBehavior = ""; } }
  function smoothScrollTo(targetY) {
    cancelSmoothScroll();
    const startY = window.scrollY;
    const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const endY = Math.max(0, Math.min(maxY, targetY));
    const distance = endY - startY; if (Math.abs(distance) < 2) return;
    const duration = Math.min(1100, Math.max(500, Math.abs(distance) * 0.55));
    const started = performance.now();
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    document.documentElement.style.scrollBehavior = "auto";
    const step = (now) => {
      const p = Math.min(1, (now - started) / duration);
      window.scrollTo(0, startY + distance * ease(p));
      if (p < 1) scrollRaf = requestAnimationFrame(step); else { scrollRaf = null; document.documentElement.style.scrollBehavior = ""; }
    };
    scrollRaf = requestAnimationFrame(step);
  }
  ["wheel", "touchstart"].forEach((type) => window.addEventListener(type, cancelSmoothScroll, { passive: true }));

  const navHeader = $("nav");
  const nav = $("tabs");
  const navToggle = $("nav-toggle");
  const closeNav = () => { navHeader.classList.remove("open"); navToggle.setAttribute("aria-expanded", "false"); };
  navToggle.addEventListener("click", () => { const open = !navHeader.classList.contains("open"); navHeader.classList.toggle("open", open); navToggle.setAttribute("aria-expanded", String(open)); });

  document.addEventListener("click", (event) => {
    const link = event.target.closest('a[href^="#"]'); if (!link) return;
    const hash = link.getAttribute("href"); if (!hash || hash.length < 2) return;
    const target = document.getElementById(hash.slice(1)); if (!target) return;
    event.preventDefault(); closeNav();
    const offset = navHeader.getBoundingClientRect().height + 24;
    smoothScrollTo(target.getBoundingClientRect().top + window.scrollY - offset);
    history.replaceState(null, "", hash);
  });

  // reveal
  const revealEls = document.querySelectorAll(".reveal");
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("visible"); io.unobserve(e.target); } });
  }, { threshold: 0.12 });
  revealEls.forEach((el) => { const d = Number(el.dataset.delay || 0); if (d) el.style.transitionDelay = `${d * 90}ms`; io.observe(el); });

  // nav highlight
  const sections = ["home","projects","about","socials","contact"].map((id) => document.getElementById(id)).filter(Boolean);
  const tabLinks = Array.from(document.querySelectorAll(".tabs a[data-tab]"));
  const setActive = (id) => tabLinks.forEach((a) => a.classList.toggle("active", a.dataset.tab === id));
  const spy = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) setActive(e.target.id); });
  }, { rootMargin: "-30% 0px -55% 0px", threshold: 0 });
  sections.forEach((s) => spy.observe(s));

  // tilt (desktop)
  const fine = window.matchMedia("(pointer: fine)").matches;
  if (fine) {
    document.querySelectorAll("[data-tilt]").forEach((card) => {
      card.addEventListener("mousemove", (e) => {
        const r = card.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        card.style.transform = `perspective(900px) rotateY(${x * 6}deg) rotateX(${-y * 6}deg) translateY(-2px)`;
      });
      card.addEventListener("mouseleave", () => { card.style.transform = ""; });
    });
  }

  // projects filter
  const search = $("repo-search");
  const grid = $("repo-grid");
  const empty = $("empty-state");
  const filterBtns = Array.from(document.querySelectorAll(".filter-btn[data-filter]"));
  let currentFilter = "all";
  function applyFilter() {
    const q = (search.value || "").trim().toLowerCase();
    let visible = 0;
    grid.querySelectorAll(".repo-card").forEach((card) => {
      const name = card.dataset.name || "";
      const lang = card.dataset.lang || "";
      const fork = card.dataset.fork === "true";
      const text = (card.textContent || "").toLowerCase();
      const matchQ = !q || name.includes(q) || lang.includes(q) || text.includes(q);
      const matchF = currentFilter === "all" || (currentFilter === "fork" ? fork : !fork);
      const show = matchQ && matchF;
      card.style.display = show ? "" : "none";
      if (show) visible++;
    });
    empty.classList.toggle("hidden", visible !== 0);
  }
  filterBtns.forEach((btn) => btn.addEventListener("click", () => {
    currentFilter = btn.dataset.filter;
    filterBtns.forEach((b) => b.classList.toggle("active", b === btn));
    applyFilter();
  }));
  if (search) search.addEventListener("input", applyFilter);

  // contact / auth (reuse ScreenGlass worker)
  const navAuth = $("nav-auth");
  const compose = $("compose");
  const gate = $("signin-gate");
  const hint = $("contact-hint");
  const inboxSub = $("inbox-sub");
  const inboxList = $("inbox-list");
  const unreadPill = $("inbox-unread");
  let currentUser = null;
  let inboxData = [];

  function avatarHTML(user) {
    if (user && user.avatar) return `<img class="avatar" src="${user.avatar}" alt="" />`;
    const ch = ((user && user.login) || "?").charAt(0).toUpperCase();
    return `<span class="avatar-fallback">${ch}</span>`;
  }
  function renderAuth() {
    // keep the github link, append user state
    const gh = navAuth.querySelector(".nav-gh");
    navAuth.innerHTML = "";
    if (currentUser) {
      const wrap = document.createElement("div");
      wrap.className = "user-chip";
      wrap.innerHTML = `${avatarHTML(currentUser)}<span class="user-name">@${currentUser.login}</span>`;
      const out = document.createElement("button");
      out.className = "btn small ghost";
      out.type = "button";
      out.textContent = "Sign out";
      out.addEventListener("click", logout);
      navAuth.appendChild(wrap);
      navAuth.appendChild(out);
    } else {
      const btn = document.createElement("button");
      btn.className = "btn small primary";
      btn.type = "button";
      btn.id = "btn-signin";
      btn.innerHTML = `<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38C13.71 14.53 16 11.54 16 8c0-4.42-3.58-8-8-8Z"/></svg> Sign in`;
      btn.addEventListener("click", login);
      navAuth.appendChild(btn);
      if (gh) navAuth.appendChild(gh);
    }
  }
  function renderContact() {
    const signed = Boolean(currentUser);
    compose.classList.toggle("hidden", !signed);
    gate.classList.toggle("hidden", signed);
    hint.textContent = signed ? `Signed in as @${currentUser.login}. Your message goes straight to mreclick's inbox.` : "Sign in with GitHub to send a message. It goes straight to mreclick's inbox.";
    inboxSub.textContent = signed ? (currentUser.isOwner ? "Messages from visitors." : "Your messages to mreclick appear here.") : "Sign in to see your messages.";
  }

  function esc(s) { return String(s || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
  function fmtDate(iso) { try { return new Date(iso).toLocaleString(); } catch { return iso || ""; } }

  function renderInbox() {
    const items = inboxData || [];
    let count = 0;
    items.forEach((m) => { if (currentUser && currentUser.isOwner && !m.read_by_owner) count++; if (currentUser && !currentUser.isOwner && !m.read_by_user) count++; });
    unreadPill.textContent = `${count} unread`;
    unreadPill.classList.toggle("hidden", !currentUser);
    const markReadBtn = $("btn-mark-read");
    if (markReadBtn) markReadBtn.classList.toggle("hidden", !(currentUser && currentUser.isOwner));

    if (!currentUser) { inboxList.innerHTML = `<div class="inbox-empty">Sign in to send a message and see replies here.</div>`; return; }
    if (!items.length) { inboxList.innerHTML = `<div class="inbox-empty">No messages yet.</div>`; return; }
    inboxList.innerHTML = items.map((m) => {
      const replies = (m.replies || []).map((r) => `<div class="reply"><div class="reply-head"><strong>@${esc(r.author_login)}</strong><span>${esc(fmtDate(r.created_at))}</span></div><div class="reply-body">${esc(r.body)}</div></div>`).join("");
      // The shared ScreenGlass worker stores messages without threaded replies.
      const replyBox = "";
      const mine = currentUser && !currentUser.isOwner;
      const unreadMark = (currentUser.isOwner && !m.read_by_owner) || (!currentUser.isOwner && !m.read_by_user);
      return `
        <div class="msg ${unreadMark ? 'msg-unread' : ''}">
          <div class="msg-head">
            <div class="msg-from">${avatarHTML({login:m.sender_login, avatar:m.sender_avatar})}<strong>@${esc(m.sender_login)}</strong>${unreadMark ? '<span class="dot-unread"></span>' : ''}</div>
            <span class="msg-date">${esc(fmtDate(m.created_at))}</span>
          </div>
          ${m.subject ? `<div class="msg-subject">${esc(m.subject)}</div>` : ''}
          <div class="msg-body">${esc(m.body)}</div>
          ${replies ? `<div class="replies">${replies}</div>` : ''}
          ${replyBox}
        </div>`;
    }).join("");

    inboxList.querySelectorAll("[data-reply-send]").forEach((btn) => btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-reply-send");
      const ta = inboxList.querySelector(`[data-reply-for="${id}"]`);
      const body = (ta.value || "").trim();
      if (!body) return;
      btn.disabled = true;
      try { await api(`/api/messages/${id}/reply`, { method: "POST", body: { body } }); ta.value = ""; await loadInbox(); toast("Reply sent.", "ok"); }
      catch (e) { toast(e.message || "Failed to reply.", "err"); }
      finally { btn.disabled = false; }
    }));
  }

  async function loadMe() {
    try {
      const d = await api("/api/me");
      const user = d.user || null;
      if (user) {
        const owner = String(d.owner || "mreclick").toLowerCase();
        user.isOwner = user.role === "owner" || String(user.login || "").toLowerCase() === owner;
      }
      currentUser = user;
    } catch (_) { currentUser = null; }
    renderAuth(); renderContact();
  }
  async function loadInbox() {
    if (!currentUser) { inboxData = []; renderInbox(); return; }
    try {
      const d = await api("/api/messages");
      const raw = Array.isArray(d.messages) ? d.messages : [];
      inboxData = raw.map((m) => ({
        id: m.id,
        sender_login: (m.from && m.from.login) || m.sender_login || m.login || "",
        sender_avatar: (m.from && m.from.avatar) || m.sender_avatar || m.avatar || "",
        subject: m.subject || "",
        body: m.body || "",
        created_at: m.createdAt || m.created_at || "",
        read_by_owner: m.read_by_owner != null ? Boolean(m.read_by_owner) : Boolean(m.read),
        read_by_user: m.read_by_user != null ? Boolean(m.read_by_user) : Boolean(m.read),
        replies: Array.isArray(m.replies) ? m.replies : []
      }));
    } catch (e) { inboxData = []; }
    renderInbox();
  }

  async function login() {
    if (LOCAL_PREVIEW) { toast("Локальный превью: вход через GitHub работает только на опубликованном сайте/Worker.", "warn"); return; }
    if (!CAN_API) { toast("Sign-in needs the live site backend.", "warn"); return; }
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const clientState = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    const tokenBefore = getToken();
    let popup = null;
    try { popup = window.open(OAUTH_RETURN, "sg_oauth", "width=760,height=820"); } catch (_) { popup = null; }
    if (!popup) { toast("Allow pop-ups to sign in with GitHub.", "warn"); return; }
    let navigated = false;
    let done = false;
    const started = Date.now();
    const finish = () => {
      if (done) return;
      done = true;
      clearInterval(timer);
      try { popup.close(); } catch (_) {}
      loadMe().then(loadInbox).then(() => toast("Signed in.", "ok")).catch(() => {});
    };
    const timer = setInterval(() => {
      if (done) return;
      if (!popup || popup.closed) { done = true; clearInterval(timer); return; }
      if (Date.now() - started > 180000) {
        done = true; clearInterval(timer);
        try { popup.close(); } catch (_) {}
        toast("Sign-in timed out, try again.", "err");
        return;
      }
      // Seed the ScreenGlass page's OAuth state in the popup's sessionStorage,
      // then send it through the worker's existing /api/auth/github route.
      try {
        if (!navigated && popup.location.origin === location.origin && popup.location.pathname.startsWith("/ScreenGlass") && popup.document.readyState === "complete") {
          popup.sessionStorage.setItem("sg_oauth_state", clientState);
          navigated = true;
          popup.location.href = `${API_BASE}/api/auth/github?return_to=${encodeURIComponent(OAUTH_RETURN)}&state=${encodeURIComponent(clientState)}`;
          return;
        }
      } catch (_) { /* popup is on the worker/GitHub origin */ }
      // Worker callback returns to ScreenGlass with auth=ok/error in the URL,
      // and ScreenGlass also saves the token in shared localStorage (same origin).
      try {
        if (popup.location.origin === location.origin) {
          const pu = new URL(popup.location.href);
          const auth = pu.searchParams.get("auth");
          if (auth === "error") {
            const reason = pu.searchParams.get("reason") || "try again";
            done = true; clearInterval(timer);
            try { popup.close(); } catch (_) {}
            toast("Sign-in failed: " + reason, "err");
            return;
          }
          if (auth === "ok") {
            const token = pu.searchParams.get("token") || "";
            const returnedState = pu.searchParams.get("state") || "";
            if (!token || returnedState !== clientState) {
              done = true; clearInterval(timer);
              try { popup.close(); } catch (_) {}
              toast("Sign-in failed: state verification failed, try again.", "err");
              return;
            }
            setToken(token);
            finish();
            return;
          }
        }
      } catch (_) { /* popup is on the worker/GitHub origin */ }
      const tokenNow = getToken();
      if (navigated && tokenNow && tokenNow !== tokenBefore) finish();
    }, 150);
  }
  async function logout() {
    try { await api("/api/auth/logout", { method: "POST" }); } catch (_) {}
    setToken(""); currentUser = null; inboxData = []; renderAuth(); renderContact(); renderInbox(); toast("Signed out.", "ok");
  }

  async function sendMessage() {
    const subject = ($("msg-subject").value || "").trim();
    const body = ($("msg-body").value || "").trim();
    if (!body) { toast("Message is empty.", "warn"); return; }
    const btn = $("btn-send"); btn.disabled = true;
    try {
      await api("/api/messages", { method: "POST", body: { subject, body } });
      $("msg-subject").value = ""; $("msg-body").value = ""; $("char-count").textContent = "0 / 4000";
      await loadInbox(); toast("Message sent.", "ok");
    } catch (e) { toast(e.message || "Failed to send.", "err"); }
    finally { btn.disabled = false; }
  }

  $("btn-signin-2").addEventListener("click", login);
  $("btn-send").addEventListener("click", sendMessage);
  $("btn-inbox-refresh").addEventListener("click", () => loadInbox().then(() => toast("Refreshed.", "ok")).catch(()=>{}));
  $("btn-mark-read").addEventListener("click", async () => {
    try { await api("/api/messages/read", { method: "POST", body: {} }); await loadInbox(); toast("Inbox marked as read.", "ok"); } catch (e) { toast(e.message || "Failed to mark read.", "err"); }
  });
  const msgBody = $("msg-body");
  msgBody.addEventListener("input", () => { $("char-count").textContent = `${msgBody.value.length} / 4000`; });

  // Handle auth redirect token (?sg_token=... or ScreenGlass ?auth=ok&token=...)
  (function handleAuthReturn() {
    try {
      const url = new URL(location.href);
      let token = url.searchParams.get("sg_token") || "";
      let authErr = url.searchParams.get("sg_auth_error") || "";
      if (url.searchParams.get("auth") === "ok") token = token || url.searchParams.get("token") || "";
      if (url.searchParams.get("auth") === "error") authErr = authErr || url.searchParams.get("reason") || "try again";
      if (token) { setToken(token); }
      if (authErr) { toast("Sign-in failed: " + authErr, "err"); }
      if (token || authErr) {
        ["sg_token", "sg_auth_error", "auth", "token", "state", "reason"].forEach((key) => url.searchParams.delete(key));
        history.replaceState(null, "", url.toString());
      }
    } catch (_) {}
  })();

  // initial
  renderAuth(); renderContact(); renderInbox();
  loadMe().then(loadInbox).catch(() => {});
})();
