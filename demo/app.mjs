import { repairSubtitle, MAX_BYTES, MAX_MANUAL_ANCHOR_RESIDUAL_SEC } from "../dist/index.js";

const el = id => document.getElementById(id);
let current, revision = 0, url;
const save = el("save"), status = el("status");
const drift = el("drift"), fields = ["t1", "at1", "t2", "at2", "testT", "testAt"];

function syncOptions() {
  const enabled = !drift.disabled && drift.checked;
  el("sync").hidden = !enabled;
  for (const id of fields) el(id).disabled = !enabled;
  if (!enabled) return [];
  const [t, at, t2, at2] = fields.map(id => el(id).valueAsNumber);
  if (![t, at, t2, at2].every(n => Number.isFinite(n) && n >= 0))
    throw new Error("Incomplete reference points");
  // Duplicate times would be treated as a revision of the first anchor by the library.
  if (t2 <= t || at2 <= at) throw new Error("Reversed reference points");
  if (el("testT").value || el("testAt").value) {
    const mid = el("testT").valueAsNumber, video = el("testAt").valueAsNumber;
    if (!(mid > t && mid < t2 && Number.isFinite(video) && video >= 0))
      throw new Error("Missing checkpoint");
    const prediction = at + (mid - t) * (at2 - at) / (t2 - t);
    if (Math.abs(video - prediction) > MAX_MANUAL_ANCHOR_RESIDUAL_SEC + 1e-9)
      throw new Error("Checkpoint mismatch");
  }
  return [{ t, at }, { t: t2, at: at2 }];
}

function explain(message) {
  if (message.includes("ambiguous-legacy-encoding"))
    return "تعذّر تحديد الترميز. اختر الترميز الأصلي للملف إن كنت تعرفه.";
  if (message.startsWith("Unsafe decode")) return "قد يحتوي الملف على أحرف تالفة أو ترميزات مختلطة. راجع النسخة الأصلية.";
  if (message === "Missing checkpoint") return "أكمل وقتَي التحقق لجملة بين النقطتين أو امسح الخانتين.";
  if (message === "Checkpoint mismatch") return "التوقيت الوسطي لا يطابق التصحيح. راجع الأوقات ونسخة الفيديو، فقد يختلف المونتاج.";
  if (message.startsWith("Incomplete")) return "أدخل الأوقات الأربعة بالثواني من الصفر فما فوق.";
  if (message.startsWith("Reversed")) return "يجب أن تأتي الجملة الثانية بعد الأولى في الترجمة والفيديو.";
  if (message.endsWith("nearby")) return "اترك ٦٠ ثانية على الأقل بين توقيتَي الجملتين في ملف الترجمة.";
  if (message.endsWith("implausible")) return "يتجاوز تصحيح السرعة ٥٪. راجع الجملتين وأوقاتهما بالثواني.";
  if (message.includes("references")) return "تعذّر ضبط المزامنة. تحقّق من تطابق أوقات الجملتين.";
  if (message.includes("integer shift")) return "اكتب إزاحة صحيحة بالمللي ثانية، بحد أقصى يوم واحد في أي اتجاه.";
  const cue = message.match(/cue (\d+)/i)?.[1];
  if (cue) return "راجع توقيت المقطع رقم " + cue + " والفاصل قبله. تأكّد من أن الإزاحة لا تجعله يبدأ قبل الصفر.";
  const line = message.match(/line (\d+)/i)?.[1];
  if (line) return "راجع بنية السطر رقم " + line + " وتوقيته.";
  return "تعذّرت المعالجة. تأكّد من تطابق صيغة الملف مع امتداده وصحة التوقيت.";
}

function showReading(report) {
  const title = "فحص سهولة القراءة · ";
  el("readingTitle").textContent = title + (report.checked ?
    report.flagged + " من " + report.checked + " مقطعًا للمراجعة" : "لا يوجد حوار قابل للقياس");
  const rows = ["سريعة " + report.fast + "   ·   سطور طويلة " + report.long + "   ·   سطور كثيرة " + report.crowded];
  if (report.flagged) rows.push("أول " + report.examples.length + " من المقاطع التي تحتاج إلى مراجعة");
  for (const item of report.examples) {
    const secs = Math.floor(item.startMs / 1000);
    const time = [Math.floor(secs / 3600), Math.floor(secs / 60) % 60, secs % 60]
      .map(n => String(n).padStart(2, "0")).join(":");
    rows.push("المقطع " + item.cue + " عند \u2066" + time + "\u2069 · " + item.cps.toFixed(1) +
      " حرف/ث · أطول سطر " + item.longestLine + " · عدد الأسطر " + item.lines);
  }
  el("reading").textContent = rows.join("\n");
  el("report").hidden = false;
}

function clear() {
  save.hidden = true;
  save.removeAttribute("href");
  el("warning").hidden = true;
  el("report").hidden = true;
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
    const anchors = syncOptions();
    const result = repairSubtitle(bytes, { format, anchors,
      readability: { maxCps: Number(el("speed").value || 20) }, shiftMs: el("shift").valueAsNumber,
      rtl: el("rtl").checked, encoding: el("encoding").value || undefined });
    el("before").textContent = new TextDecoder(result.encoding).decode(bytes).slice(0, 4000);
    el("after").textContent = result.text.slice(0, 4000);
    status.dataset.error = "false";
    const parts = [result.encoding, "المقاطع " + result.cues, "علامات الاتجاه " + result.marksAdded,
      "السطور المُصلحة " + result.repairedLines];
    if (result.overlaps !== null) parts.push("التداخلات " + result.overlaps);
    else parts.push("التوقيت محفوظ دون تعديل");
    if (result.separatorsFixed) parts.push("أُصلحت فواصل المقاطع");
    if (anchors.length) {
      const change = (result.timing.ratio - 1) * 100;
      parts.push(Math.abs(change) < 0.0001 ? "إزاحة ثابتة" :
        "تصحيح الانجراف " + Math.abs(change).toFixed(2) + "٪ " + (change > 0 ? "تمديد" : "تقليص"));
      if (el("testT").value) parts.push("نجح التحقق الوسطي");
    }
    showReading(result.readability);
    const nonArabic = result.dialogue?.likelyArabic === false;
    if (nonArabic) {
      el("warning").textContent = "قد يكون الحوار بلغة أخرى. راجع المعاينة قبل الحفظ، فالأداة لا تترجم النص إلى العربية.";
      el("warning").hidden = false;
    }
    status.textContent = parts.join(" · ");
    url = URL.createObjectURL(new Blob([result.text], { type: "text/plain;charset=utf-8" }));
    save.href = url;
    save.download = name.replace(/\.[^.]+$/, "") + (nonArabic ? ".fixed." : ".ar.") + format;
    save.hidden = false;
  } catch (err) {
    error(explain(err.message));
  }
}
async function select(file) {
  if (!file) return;
  const rev = ++revision;
  clear();
  current = null;
  el("filename").textContent = file.name;
  status.dataset.error = "false";
  status.textContent = "جارٍ قراءة الملف…";
  drift.checked = false;
  el("verify").open = false;
  drift.disabled = el("shift").disabled = true;
  for (const id of fields) el(id).value = "";
  syncOptions();
  if (!file.size || file.size > MAX_BYTES) return error("اختر ملفًا غير فارغ حتى ٢ ميبيبايت.");
  const format = file.name.match(/\.(srt|vtt|ass|ssa)$/i)?.[1].toLowerCase();
  if (!format) return error("اختر ملف ترجمة بصيغة SRT أو WebVTT أو ASS أو SSA.");
  drift.disabled = el("shift").disabled = ["ass", "ssa"].includes(format);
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
el("drop").ondrop = event => { event.preventDefault(); return select(event.dataTransfer.files[0]); };
el("example").onclick = () => select(new File([
  "1\n00:00:01,250 --> 00:00:03,500\n- هل وصل القطار؟\n2\n00:00:03,750 --> 00:00:05,000\nالموعد 12:30، على الرصيف B.\n"
], "demo.srt"));
for (const id of ["encoding", "shift", "rtl", "drift", "speed", ...fields]) el(id).oninput = render;
