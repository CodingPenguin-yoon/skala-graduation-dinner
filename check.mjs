const escapeText = value => String(value).replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[c]);

const formatTime = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit"
});

export function checkPage(guests, message = "") {
  const loggedIn = Array.isArray(guests);
  const rows = loggedIn ? guests.map(guest => `<li><strong>${escapeText(guest.name)}</strong>
    <time datetime="${new Date(guest.created_at).toISOString()}">${formatTime.format(guest.created_at)}</time></li>`).join("") : "";
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>수료 회식 참석 확인</title><style>
*{box-sizing:border-box}body{margin:0;background:#fffaf5;color:#1d2433;font:16px/1.6 system-ui,sans-serif}
main{max-width:42rem;margin:clamp(2rem,9vh,7rem) auto;padding:0 1.3rem}a{color:#914017}
header{display:flex;align-items:center;justify-content:space-between;gap:1rem}h1{font-size:clamp(1.7rem,5vw,2.3rem);margin:.6rem 0}
section{background:white;border:1px solid #f0dccd;border-radius:16px;padding:clamp(1rem,4vw,1.7rem)}
input,button{font:inherit;border-radius:9px;padding:.6rem .8rem}input{display:block;width:100%;border:1px solid #777;margin:.35rem 0 1rem}
button{background:#1d2433;color:white;border:0;cursor:pointer}p{margin:.4rem 0 1rem}.error{color:#9d3211}
ul{list-style:none;margin:0;padding:0}li{padding:.65rem 0;border-top:1px solid #f0dccd;display:flex;justify-content:space-between;gap:1rem;overflow-wrap:anywhere}
time{color:#62666c;white-space:nowrap;font-size:.9rem}.count{font-size:2rem;color:#a84216}
</style></head><body><main><a href="/">← 회식 초대장</a>
<header><h1>수료 회식 참석 확인</h1>${loggedIn ? '<form method="post" action="/check/logout"><button>로그아웃</button></form>' : ""}</header>
<section>${loggedIn ? `<p><strong class="count">${guests.length}명</strong> 참석 확정</p>
${rows ? '<ul aria-label="참석자와 등록 시각">' + rows + '</ul>' : '<p>아직 참석을 확정한 사람이 없습니다.</p>'}
<a href="/check">명단 새로고침</a>` : `<form method="post" action="/check/login">
<label for="password">총무 비밀번호</label>
<input id="password" type="password" name="password" autocomplete="current-password" required autofocus>
${message ? '<p class="error" role="alert">' + escapeText(message) + '</p>' : ''}
<button>로그인</button></form>`}</section></main></body></html>`;
}
