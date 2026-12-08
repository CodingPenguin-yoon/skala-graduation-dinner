const escapeText = value => String(value).replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[c]);

const formatTime = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit"
});

function layout(content, headerAction = "") {
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>수료 회식 참석 확인</title><style>
*{box-sizing:border-box}body{margin:0;background:#fffaf5;color:#1d2433;font:16px/1.6 system-ui,sans-serif}
main{max-width:42rem;margin:clamp(2rem,9vh,7rem) auto;padding:0 1.3rem}a{color:#914017}
header,.actions,.identity{display:flex;align-items:baseline;gap:.6rem;flex-wrap:wrap}header,.identity{justify-content:space-between}
h1{font-size:clamp(1.7rem,5vw,2.3rem);margin:.6rem 0}h2{margin-top:0}
section{background:white;border:1px solid #f0dccd;border-radius:16px;padding:clamp(1rem,4vw,1.7rem);overflow-wrap:anywhere}
input,button,summary{font:inherit;border-radius:9px;padding:.45rem .8rem}input{display:block;width:100%;border:1px solid #777;margin:.35rem 0 .65rem}
button{background:#1d2433;color:white;border:0;cursor:pointer}.danger{background:#92330e}summary{background:#f9eee5;cursor:pointer;width:fit-content}
.edit{margin-top:.5rem}p{margin:.4rem 0 1rem}.error{color:#9d3211}ul{list-style:none;margin:0;padding:0}
li{padding:.85rem 0;border-top:1px solid #f0dccd}.identity{margin-bottom:.45rem}time{color:#62666c;white-space:nowrap;font-size:.9rem}.count{font-size:2rem;color:#a84216}
</style></head><body><main><a href="/">← 회식 초대장</a>
<header><h1>수료 회식 참석 확인</h1>${headerAction}</header>
<section>${content}</section></main></body></html>`;
}

const alert = message => `<p class="error" role="alert">${escapeText(message)}</p>`;
const hidden = (key, value) => `<input type="hidden" name="${key}" value="${escapeText(value)}">`;
const targetFields = (guest, csrf) => hidden("id", guest.id) + hidden("version", guest.version) + hidden("csrf", csrf);
const identity = guest => `<div class="identity"><strong>${escapeText(guest.name)}</strong>
  <time datetime="${guest.created_at.toISOString()}">${formatTime.format(guest.created_at)}</time></div>`;

export function loginPage(message = "") {
  return layout(`<form method="post" action="/check/login"><label for="password">총무 비밀번호</label>
    <input id="password" type="password" name="password" autocomplete="current-password" required autofocus>
    ${message ? alert(message) : ""}<button>로그인</button></form>`);
}

export function errorPage(message) {
  return layout(`${alert(message)}<a href="/check">명단으로 돌아가기</a>`);
}

export function checkPage(guests, proof) {
  const rows = guests.map(guest => `<li>${identity(guest)}<div class="actions"><details><summary>이름 수정</summary>
    <form class="edit" method="post" action="/check/rename">${targetFields(guest, proof("rename", guest.id, guest.version))}
      <label>새 이름<input name="name" value="${escapeText(guest.name)}" maxlength="40" required></label><button>저장</button></form></details>
    <form method="post" action="/check/delete-preview">${targetFields(guest, proof("delete-preview", guest.id, guest.version))}
      <button>삭제</button></form></div></li>`).join("");
  return layout(`<p><strong class="count">${guests.length}명</strong> 참석 확정</p>
    ${rows ? '<ul aria-label="참석자와 등록 시각">' + rows + '</ul>' : '<p>아직 참석을 확정한 사람이 없습니다.</p>'}
    <a href="/check">명단 새로고침</a>`,
    `<form method="post" action="/check/logout">${hidden("csrf", proof("logout"))}<button>로그아웃</button></form>`);
}

export function deletePage(guest, csrf) {
  return layout(`<h2>참석자 삭제</h2>${identity(guest)}<p>이 참석자를 명단에서 삭제할까요? 삭제하면 되돌릴 수 없습니다.</p>
    <div class="actions"><a href="/check">취소</a><form method="post" action="/check/delete">${targetFields(guest, csrf)}
    <button class="danger">삭제 확인</button></form></div>`);
}
