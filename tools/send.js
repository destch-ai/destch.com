/* "Send to DESTCH": writes a ready email. Nothing is sent before the person presses Send in their own email. */
{
const TO = 'reachus@destch.com', $ = i => document.getElementById(i);
document.head.insertAdjacentHTML('beforeend', `<style>
#sendDlg{border:0;border-radius:16px;padding:0;width:min(520px,calc(100vw - 20px));max-height:96dvh;overflow:auto;color:#0b1f3a;font:15px/1.45 "Open Sans",Arial,sans-serif}#sendDlg::backdrop{background:#0b1f3aa8}
#sendDlg .sh{background:#0b1f3a;color:#fff;border-top:4px solid #ff6b00;padding:10px 20px;display:flex;align-items:center}#sendDlg h2{font:700 20px/1.2 Poppins,Arial,sans-serif;margin:0;flex:1;color:#fff}#sendDlg .sh button{background:none;border:1px solid #ffffff50;color:#fff;border-radius:8px;min-height:40px;padding:4px 12px;cursor:pointer;font:inherit}
#sendDlg form{padding:14px 20px 12px;display:grid;gap:10px}#sendDlg fieldset{border:0;padding:0;margin:0;display:flex;flex-wrap:wrap;gap:6px}#sendDlg legend,#sendDlg label{font-weight:600;padding:0;margin-bottom:6px;display:block}
#sendDlg .pick{margin:0;font-weight:400}#sendDlg .pick input{position:absolute;opacity:0}#sendDlg .pick span{display:block;border:1px solid #d9e0ea;border-radius:8px;padding:9px 13px;cursor:pointer}#sendDlg .pick input:checked+span{background:#0b1f3a;color:#fff}#sendDlg .pick input:focus-visible+span{outline:3px solid #ff6b00}
#sendDlg .in{width:100%;border:1px solid #b9c4d3;border-radius:8px;padding:10px;font:16px "Open Sans",Arial,sans-serif;color:inherit;font-weight:400}#sendDlg .two{display:grid;grid-template-columns:2fr 1fr;gap:12px;margin:0}
#sendDlg .add{background:#f3f6fb;border-radius:10px;padding:12px 14px;font-size:14px}#sendDlg .add b{display:block;margin-bottom:2px}#sendDlg .add p{margin:0;white-space:pre-line;max-height:62px;overflow:auto}
#sendDlg .go{background:#ff6b00;color:#0b1f3a;border:0;border-radius:10px;min-height:50px;font:700 16px "Open Sans",Arial,sans-serif;cursor:pointer}#sendDlg .cp{background:none;border:0;text-decoration:underline;color:#53617a;cursor:pointer;font:inherit;min-height:36px}#sendDlg .sm{margin:0;color:#53617a;font-size:13px}#sendDlg .er{color:#b3261e;margin:0}#sendDlg .er:empty{display:none}
.sendB{background:#ff6b00!important;color:#0b1f3a!important;border-color:#ff6b00!important;font-weight:700!important}.build .sendB{width:100%;min-height:46px;border:0;border-radius:8px;cursor:pointer;font-size:15px}
#sendDlg :focus-visible{outline:3px solid #ff6b00;outline-offset:1px}</style>`);
document.body.insertAdjacentHTML('beforeend', `<dialog id="sendDlg" aria-labelledby="sendT"><div class="sh"><h2 id="sendT">Send to DESTCH</h2><button type="button" id="sendX">Close</button></div><form id="sendF" novalidate>
<fieldset id="sendK"><legend>What do you need?</legend></fieldset>
<div class="two"><label>Your name<input class="in" id="sendN" maxlength="80" autocomplete="name"></label><label>How many<input class="in" id="sendQ" type="number" min="1" max="100000" value="1"></label></div>
<label style="margin:0">Message<textarea class="in" id="sendM" rows="2" maxlength="700" placeholder="Example: I need this working in 2 weeks"></textarea></label>
<div class="add"><b>We add this for you</b><p id="sendI"></p></div><p class="er" id="sendE" role="alert"></p>
<button class="go" id="sendG">Open my email</button><p class="sm" id="sendH"></p><button type="button" class="cp" id="sendC">No email app? Copy the text</button></form></dialog>`);
let info = null;
const text = () => { const k = document.querySelector('[name=sendk]:checked')?.value || ''; return { s: `${info.tool}: ${info.title}`, b: `Hello DESTCH,\n\nI need: ${k}\nHow many: ${$('sendQ').value || 1}\n${$('sendM').value.trim() ? '\n' + $('sendM').value.trim() + '\n' : ''}\n${info.lines.join('\n').slice(0, 1000)}\n\n${info.hint}\n\n${$('sendN').value.trim()}` }; };
window.openSend = () => {
  info = window.sendInfo?.(); if (!info) return;
  $('sendK').innerHTML = '<legend>What do you need?</legend>' + info.needs.map((n, i) => `<label class="pick"><input type="radio" name="sendk" value="${n}"${i ? '' : ' checked'}><span>${n}</span></label>`).join('');
  $('sendI').textContent = info.lines.join('\n'); $('sendH').textContent = info.how; $('sendE').textContent = ''; $('sendDlg').showModal();
};
const ok = () => { if ($('sendN').value.trim()) return true; $('sendE').textContent = 'Please write your name.'; $('sendN').focus(); return false; };
$('sendF').addEventListener('submit', async e => { e.preventDefault(); if (!ok()) return; const t = text(); try { await info.file?.(); } catch {} location.href = `mailto:${TO}?subject=${encodeURIComponent(t.s)}&body=${encodeURIComponent(t.b)}`; });
$('sendC').addEventListener('click', async () => { if (!ok()) return; const t = text(); try { await navigator.clipboard.writeText(`To: ${TO}\nSubject: ${t.s}\n\n${t.b}`); $('sendC').textContent = 'Copied. Paste it in your email.'; } catch { $('sendE').textContent = 'Could not copy. Please write to ' + TO; } });
$('sendN').addEventListener('input', () => { $('sendE').textContent = ''; });
$('sendX').addEventListener('click', () => $('sendDlg').close()); $('sendDlg').addEventListener('click', e => { if (e.target === $('sendDlg')) $('sendDlg').close(); });
document.querySelectorAll('.sendB').forEach(b => b.addEventListener('click', window.openSend));
}
