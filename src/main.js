  /* ===== 여기만 수정하세요 ===== */
  const CONFIG = {
    eventDate: "2026-12-18T18:00:00+09:00", // 카운트다운 기준 시각 (시간 정해지면 수정)
    dateText: "12월 18일(금)",
    timeText: "수료식 직후",                   // 예: "저녁 6시 30분"
    placeText: "추후 공지 (인원 파악 후 예약)",   // 예: "판교역 ○○○"
    placeUrl: "",                             // 카카오맵 링크 (있으면 장소가 링크로 바뀜)
    deadlineText: "12월 6일(일)까지",                  // 응답 마감일
    slackUrl: "https://theskala.slack.com/archives/C0BE1K7DMML", // 공지글 링크로 바꾸면 더 좋아요
    total: 30,                                // 3반 전체 인원
    menus: ["고기 🥩", "곱창 🔥", "포차 🍢", "회 🐟", "치킨 🍗", "치즈 들어간 거 🧀", "막걸리 🍶", "아무거나 다 좋아요 🙆"]
  };
  /* ============================== */

  // 개요
  document.getElementById("infoDate").textContent = CONFIG.dateText;
  document.getElementById("infoTime").textContent = CONFIG.timeText;
  document.getElementById("infoDeadline").textContent = CONFIG.deadlineText;
  const placeEl = document.getElementById("infoPlace");
  if (CONFIG.placeUrl) {
    const a = document.createElement("a");
    a.href = CONFIG.placeUrl; a.target = "_blank"; a.rel = "noopener";
    a.textContent = CONFIG.placeText + " ↗";
    placeEl.appendChild(a);
  } else {
    placeEl.textContent = CONFIG.placeText;
  }
  document.getElementById("slackLink").href = CONFIG.slackUrl;

  // 히어로 사진: 누를 때마다 다른 범진
  const heroPics = [
    ["assets/hero-thumbs.jpg", "회식하실 분?"],
    ["assets/spiky.jpg", "쿨하게 초대합니다"],
    ["assets/face-pray.jpg", "제발요…"],
    ["assets/face-smile.jpg", "오신다고요?!"],
    ["assets/before.jpg", "맛있습니다"],
    ["assets/face-cover.jpg", "매니저님도요?!"]
  ];
  let heroIdx = 0;
  const heroPhoto = document.getElementById("heroPhoto");
  const heroSpeech = document.getElementById("heroSpeech");
  heroPhoto.addEventListener("click", () => {
    heroIdx = (heroIdx + 1) % heroPics.length;
    heroPhoto.src = heroPics[heroIdx][0];
    heroSpeech.textContent = heroPics[heroIdx][1];
  });

  // D-day
  const target = new Date(CONFIG.eventDate).getTime();
  const pad = n => String(n).padStart(2, "0");
  function tick() {
    let diff = target - Date.now();
    if (diff <= 0) {
      document.getElementById("dday").innerHTML = '<div class="box" style="padding:12px 22px"><div class="num">🍻 회식 중!</div></div>';
      document.getElementById("ddayNote").textContent = "다들 즐거운 시간 보내고 계시죠?";
      return;
    }
    const d = Math.floor(diff / 864e5); diff -= d * 864e5;
    const h = Math.floor(diff / 36e5);  diff -= h * 36e5;
    const m = Math.floor(diff / 6e4);   diff -= m * 6e4;
    const s = Math.floor(diff / 1e3);
    document.getElementById("d").textContent = d;
    document.getElementById("h").textContent = pad(h);
    document.getElementById("m").textContent = pad(m);
    document.getElementById("s").textContent = pad(s);
    setTimeout(tick, 1000);
  }
  tick();

  // 참석 게이지
  function showCount(count) {
    const pct = Math.min(100, Math.round(count / CONFIG.total * 100));
    const bar = document.getElementById("classBar");
    bar.dataset.w = String(pct);
    bar.style.width = pct + "%";
    document.getElementById("classPct").textContent = count + "/" + CONFIG.total + "명";
  }

  fetch("/api/count").then(async response => {
    if (!response.ok) throw new Error();
    showCount((await response.json()).count);
  }).catch(() => {
    document.getElementById("classPct").textContent = "집계 확인 중";
  });

  // 스크롤 등장 + 게이지
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      e.target.classList.add("in");
      e.target.querySelectorAll(".meter > div").forEach(bar => bar.style.width = bar.dataset.w + "%");
      io.unobserve(e.target);
    });
  }, { threshold: 0.12 });
  document.querySelectorAll(".reveal").forEach(el => io.observe(el));

  // 영상: 화면에 보이면 무음 자동재생, 누르면 소리 켜기/끄기
  const vids = document.querySelectorAll(".vid video");
  const vio = new IntersectionObserver(entries => {
    entries.forEach(e => {
      const v = e.target;
      if (e.isIntersecting) { v.play().catch(() => {}); }
      else { v.pause(); }
    });
  }, { threshold: 0.4 });
  vids.forEach(v => vio.observe(v));
  document.querySelectorAll(".vid[data-sound]").forEach(box => {
    const v = box.querySelector("video");
    const label = box.querySelector(".sound");
    const short = label.textContent.trim() === "🔇";
    box.addEventListener("click", () => {
      const turnOn = v.muted;
      if (turnOn) {
        vids.forEach(o => { if (o !== v) o.muted = true; });
        document.querySelectorAll(".vid[data-sound] .sound").forEach(l => {
          if (l !== label) l.textContent = l.dataset.off || l.textContent.replace("🔊", "🔇");
        });
        v.currentTime = 0;
      }
      v.muted = !turnOn;
      v.play().catch(() => {});
      if (!label.dataset.off) label.dataset.off = label.textContent;
      label.textContent = turnOn ? (short ? "🔊" : "🔊 소리 끄기") : label.dataset.off;
    });
  });

  // RSVP: 도망가는 불참 버튼 + 표정 변화
  const noBtn = document.getElementById("no");
  const yesBtn = document.getElementById("yes");
  const box = document.getElementById("btns");
  const noMsg = document.getElementById("noMsg");
  const mood = document.getElementById("mood");
  const moodCap = document.getElementById("moodCap");
  const steps = [
    ["다시 한번 생각해 주십시오 🙏", "assets/face-pray.jpg", "간절"],
    ["이범진은 지금 울고 있습니다 😢", "assets/face-cry.jpg", "오열"],
    ["매니저님도 오십니다…!", "assets/face-point.jpg", "삿대질"],
    ["마지막 회식입니다…", "assets/face-hmm.jpg", "체념"],
    ["정량적 성과가 걸려 있습니다 📉", "assets/face-blank.jpg", "무(無)"],
    ["알겠습니다. 버튼을 고쳐드리겠습니다.", "assets/face-nose.jpg", "현실 부정"]
  ];
  function setMood(src, cap) {
    mood.src = src; moodCap.textContent = "이범진의 현재 표정: " + cap;
    mood.classList.remove("bump"); void mood.offsetWidth; mood.classList.add("bump");
  }
  let dodges = 0;
  function dodge() {
    const step = steps[Math.min(dodges, steps.length - 1)];
    noMsg.textContent = step[0];
    setMood(step[1], step[2]);
    if (dodges >= steps.length - 1) {
      noBtn.textContent = "✅ 그래도 참석합니다";
      noBtn.style.background = "var(--soju)";
      noBtn.style.color = "#fff";
      noBtn.onclick = attend;
      noBtn.removeEventListener("mouseenter", dodge);
      noBtn.removeEventListener("touchstart", onTouch);
      return;
    }
    dodges++;
    const bw = box.clientWidth, bh = box.clientHeight;
    const w = noBtn.offsetWidth, h = noBtn.offsetHeight;
    noBtn.style.transform = "none";
    noBtn.style.left = Math.random() * Math.max(0, bw - w) + "px";
    noBtn.style.top = Math.random() * Math.max(0, bh - h) + "px";
  }
  function onTouch(e) { e.preventDefault(); dodge(); }
  noBtn.addEventListener("mouseenter", dodge);
  noBtn.addEventListener("touchstart", onTouch, { passive: false });
  noBtn.addEventListener("click", e => { if (dodges < steps.length - 1) { e.preventDefault(); dodge(); } });

  function attend() {
    box.style.display = "none";
    noMsg.textContent = "";
    setMood("assets/hero-thumbs.jpg", "행복 (참석 확률 100% 유지)");
    const r = document.getElementById("result");
    r.classList.add("show");
    r.scrollIntoView({ behavior: "smooth", block: "center" });
    document.getElementById("guestName").focus();
  }
  yesBtn.addEventListener("click", attend);

  const rsvpForm = document.getElementById("rsvpForm");
  const rsvpMessage = document.getElementById("rsvpMessage");
  const guestName = document.getElementById("guestName");
  const storageKey = "skala-dinner-rsvp-2026";
  const pendingKey = storageKey + "-pending";
  const actions = document.getElementById("rsvpActions");
  const previousName = document.getElementById("previousName");
  const previousField = document.getElementById("previousNameField");
  const submit = rsvpForm.querySelector("button[type=submit]");
  let key, mode = "register";

  function loadRegistration() {
    const pending = sessionStorage.getItem(pendingKey) || localStorage.getItem(pendingKey);
    key = pending || localStorage.getItem(storageKey);
    actions.hidden = !key || Boolean(pending);
    if (pending) rsvpMessage.textContent = "저장 결과를 확인하려면 같은 이름으로 다시 제출해 주세요.";
    else if (key) rsvpMessage.textContent = "같은 이름으로 참석을 확인하거나, 마지막 등록 이름 수정 또는 다른 참석자 추가를 선택하세요.";
  }
  try { loadRegistration(); } catch { /* Check storage again before sending. */ }

  function chooseMode(next) {
    if (rsvpForm.hidden) guestName.value = "";
    mode = next;
    if (next === "add") key = null;
    previousField.hidden = previousName.disabled = next !== "rename";
    previousName.required = next === "rename";
    previousName.value = "";
    submit.textContent = next === "rename" ? "이름 수정 저장" : "새 참석자 확정";
    rsvpMessage.textContent = next === "rename"
      ? "이 기기에서 마지막으로 등록한 이름과 수정할 이름을 입력하세요."
      : "기존 참석자는 그대로 두고 한 명을 추가합니다.";
    actions.hidden = true;
    rsvpForm.hidden = false;
    (next === "rename" ? previousName : guestName).focus();
  }
  document.getElementById("renameGuest").onclick = () => chooseMode("rename");
  document.getElementById("addGuest").onclick = () => chooseMode("add");

  rsvpForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const name = guestName.value.trim();
    if (!name) { guestName.focus(); return; }
    submit.disabled = true;
    actions.hidden = true;
    rsvpMessage.textContent = "저장 중…";
    try {
      if (!key && mode === "register") loadRegistration();
      if (!key) {
        // Persist once before sending, so even a reload after a lost response reuses this key.
        const candidate = Array.from(crypto.getRandomValues(new Uint8Array(24)),
          byte => byte.toString(16).padStart(2, "0")).join("");
        localStorage.setItem(pendingKey, candidate);
        key = candidate;
      }
      // A second tab may finish a different add before this tab gets its response.
      sessionStorage.setItem(pendingKey, key);
      actions.hidden = true;
      const payload = { name, key };
      if (mode === "rename") Object.assign(payload, { action: "rename", previousName: previousName.value });
      const response = await fetch("/api/rsvp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (response.status === 409) {
        sessionStorage.removeItem(pendingKey);
        actions.hidden = false;
        rsvpMessage.textContent = mode === "rename" ? "기존 등록 이름을 확인해 주세요. 이름을 수정하지 않았습니다."
          : "이 기기에 다른 이름이 등록되어 있습니다. 이름을 수정할지, 다른 참석자를 추가할지 선택하세요.";
        return;
      }
      if (!response.ok) throw new Error();
      const { count } = await response.json();
      if (localStorage.getItem(pendingKey) === key) {
        localStorage.setItem(storageKey, key);
        localStorage.removeItem(pendingKey);
      }
      sessionStorage.removeItem(pendingKey);
      showCount(count);
      rsvpForm.hidden = true;
      actions.hidden = false;
      rsvpMessage.textContent = name + "님, 참석이 확정됐습니다! 🎉";
      confetti();
    } catch {
      rsvpMessage.textContent = "저장 결과를 확인하지 못했습니다. 브라우저 저장 공간과 연결을 확인하고 같은 이름으로 다시 시도해 주세요.";
    } finally {
      submit.disabled = false;
    }
  });

  function confetti() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const items = ["🍻", "🎉", "🥩", "✨", "🍢", "👏"];
    for (let i = 0; i < 36; i++) {
      const el = document.createElement("div");
      el.className = "confetti";
      el.textContent = items[i % items.length];
      el.style.left = Math.random() * 100 + "vw";
      el.style.animationDuration = 2.2 + Math.random() * 1.8 + "s";
      el.style.animationDelay = Math.random() * 0.6 + "s";
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 5000);
    }
  }

  // 메뉴 희망
  const tagsWrap = document.getElementById("menuTags");
  const out = document.getElementById("menuOut");
  const copyBtn = document.getElementById("copyBtn");
  const warn = document.getElementById("menuWarn");
  const picked = new Set();
  CONFIG.menus.forEach(m => {
    const b = document.createElement("button");
    b.className = "tag"; b.type = "button"; b.textContent = m;
    b.onclick = () => {
      picked.has(m) ? picked.delete(m) : picked.add(m);
      b.classList.toggle("on");
      renderMenu();
    };
    tagsWrap.appendChild(b);
  });
  const menuText = () => `범진님, 수료 회식 메뉴로 ${[...picked].join(", ")} 희망합니다!`;
  function renderMenu() {
    const cheese = [...picked].some(m => m.includes("치즈"));
    warn.classList.toggle("show", cheese);
    const wv = warn.querySelector("video");
    cheese ? wv.play().catch(() => {}) : wv.pause();
    if (!picked.size) { out.textContent = ""; copyBtn.classList.remove("show"); return; }
    out.textContent = menuText();
    copyBtn.classList.add("show");
  }
  copyBtn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(menuText());
      copyBtn.textContent = "복사 완료! 디앰으로 보내주세요";
    } catch (e) {
      copyBtn.textContent = "복사가 안 되면 위 문구를 직접 복사해 주세요";
    }
    setTimeout(() => copyBtn.textContent = "디앰용 문구 복사", 2500);
  };
