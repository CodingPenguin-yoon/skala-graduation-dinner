  /* ===== 여기만 수정하세요 ===== */
  const CONFIG = {
    eventDate: "2026-12-18T18:00:00+09:00", // 카운트다운 기준 시각 (시간 정해지면 수정)
    dateText: "12월 18일(금)",
    timeText: "수료식 직후",                   // 예: "저녁 6시 30분"
    placeText: "추후 공지 (인원 파악 후 예약)",   // 예: "판교역 ○○○"
    placeUrl: "",                             // 카카오맵 링크 (있으면 장소가 링크로 바뀜)
    deadlineText: "○일까지",                  // 응답 마감일
    slackUrl: "https://theskala.slack.com/archives/C0BE1K7DMML", // 공지글 링크로 바꾸면 더 좋아요
    confirmed: 0,                             // 현재 ✅ 누른 인원 (업데이트하면 게이지 반영)
    total: 30,                                // 3반 전체 인원
    menus: ["고기 🥩", "곱창 🔥", "포차 🍢", "회 🐟", "치킨 🍗", "막걸리 🍶", "아무거나 다 좋아요 🙆"]
  };
  /* ============================== */

  // 개요 채우기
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

  // D-day 카운트다운
  const target = new Date(CONFIG.eventDate).getTime();
  const pad = n => String(n).padStart(2, "0");
  function tick() {
    let diff = target - Date.now();
    if (diff <= 0) {
      document.getElementById("dday").innerHTML =
        '<div class="box" style="padding:12px 22px"><div class="num">🍻 회식 중!</div></div>';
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
  const classPct = CONFIG.total ? Math.min(100, Math.round(CONFIG.confirmed / CONFIG.total * 100)) : 0;
  document.getElementById("classBar").dataset.w = classPct;
  document.getElementById("classPct").textContent =
    CONFIG.confirmed ? `${CONFIG.confirmed}/${CONFIG.total}명 (${classPct}%)` : "여러분께 달렸습니다";

  // 스크롤 등장 + 게이지 채우기
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      e.target.classList.add("in");
      e.target.querySelectorAll(".meter > div").forEach(bar => bar.style.width = bar.dataset.w + "%");
      io.unobserve(e.target);
    });
  }, { threshold: 0.15 });
  document.querySelectorAll(".reveal").forEach(el => io.observe(el));

  // 도망가는 불참 버튼
  const noBtn = document.getElementById("no");
  const yesBtn = document.getElementById("yes");
  const box = document.getElementById("btns");
  const noMsg = document.getElementById("noMsg");
  const lines = [
    "다시 한번 생각해 주십시오 🙏",
    "이범진은 지금 울고 있습니다 😢",
    "매니저님도 오십니다…!",
    "마지막 회식입니다…",
    "정량적 성과가 걸려 있습니다 📉",
    "알겠습니다. 버튼을 고쳐드리겠습니다."
  ];
  let dodges = 0;
  function dodge() {
    if (dodges >= lines.length - 1) {
      noMsg.textContent = lines[lines.length - 1];
      noBtn.textContent = "✅ 그래도 참석합니다";
      noBtn.style.background = "var(--soju)";
      noBtn.style.color = "#fff";
      noBtn.onclick = attend;
      noBtn.removeEventListener("mouseenter", dodge);
      noBtn.removeEventListener("touchstart", onTouch);
      return;
    }
    noMsg.textContent = lines[dodges];
    dodges++;
    const bw = box.clientWidth, bh = box.clientHeight;
    const w = noBtn.offsetWidth, h = noBtn.offsetHeight;
    const x = Math.random() * Math.max(0, bw - w);
    const y = Math.random() * Math.max(0, bh - h);
    noBtn.style.transform = "none";
    noBtn.style.left = x + "px";
    noBtn.style.top = y + "px";
  }
  function onTouch(e) { e.preventDefault(); dodge(); }
  noBtn.addEventListener("mouseenter", dodge);
  noBtn.addEventListener("touchstart", onTouch, { passive: false });
  noBtn.addEventListener("click", e => { if (dodges < lines.length - 1) { e.preventDefault(); dodge(); } });

  function attend() {
    document.getElementById("btns").style.display = "none";
    noMsg.textContent = "";
    const r = document.getElementById("result");
    r.classList.add("show");
    r.scrollIntoView({ behavior: "smooth", block: "center" });
    confetti();
  }
  yesBtn.addEventListener("click", attend);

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
  function menuText() {
    return `범진님, 수료 회식 메뉴로 ${[...picked].join(", ")} 희망합니다!`;
  }
  function renderMenu() {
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
