import { repairSubtitle, MAX_BYTES } from "../dist/index.js";

const el = id => document.getElementById(id);
let current, revision = 0, url;
const save = el("save"), status = el("status");

function clear() {
  save.hidden = true;
  save.removeAttribute("href");
  if (url) URL.revokeObjectURL(url);
  url = null;
  el("before").textContent = el("after").textContent = "…";
}
function error(message) {
  clear();
  status.dataset.error = "true";
  status.textContent = message;
}
function render() {
  if (!current) return;
  clear();
  const { bytes, name, format } = current;
  try {
    const result = repairSubtitle(bytes, { format, shiftMs: el("shift").valueAsNumber,
      rtl: el("rtl").checked, encoding: el("encoding").value || undefined });
    el("before").textContent = new TextDecoder(result.encoding).decode(bytes).slice(0, 4000);
    el("after").textContent = result.text.slice(0, 4000);
    status.dataset.error = "false";
    const parts = [result.encoding, result.cues + " مقطع", result.marksAdded + " علامة اتجاه"];
    if (result.overlaps !== null) parts.push(result.overlaps + " تداخل");
    if (result.separatorsFixed) parts.push("تم تصحيح الفواصل");
    status.textContent = parts.join(" · ");
    url = URL.createObjectURL(new Blob([result.text], { type: "text/plain;charset=utf-8" }));
    save.href = url;
    save.download = name.replace(/\.[^.]+$/, "") + ".ar." + format;
    save.hidden = false;
  } catch (err) {
    error("تعذّرت المعالجة. راجع الترميز والتوقيت. " + err.message);
  }
}
async function select(file) {
  if (!file) return;
  const rev = ++revision;
  clear();
  current = null;
  el("filename").textContent = file.name;
  if (!file.size || file.size > MAX_BYTES) return error("اختر ملفًا غير فارغ حتى ٢ ميبيبايت.");
  const format = file.name.split(".").pop().toLowerCase();
  el("shift").disabled = ["ass", "ssa"].includes(format);
  el("shift").value = 0;
  el("encoding").value = "";
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (revision !== rev) return;
    current = { bytes, name: file.name, format };
    render();
  } catch { if (revision === rev) error("تعذرت قراءة الملف."); }
}
el("choose").onclick = () => el("file").click();
el("file").onchange = event => { select(event.target.files[0]); event.target.value = ""; };
el("drop").ondragover = event => event.preventDefault();
el("drop").ondrop = event => { event.preventDefault(); select(event.dataTransfer.files[0]); };
el("example").onclick = () => select(new File([
  "1\n00:00:01,250 --> 00:00:03,500\n- هل وصل القطار؟\n2\n00:00:03,750 --> 00:00:05,000\nالموعد 12:30، على الرصيف B.\n"
], "demo.srt"));
for (const id of ["encoding", "shift", "rtl"]) el(id).oninput = render;
