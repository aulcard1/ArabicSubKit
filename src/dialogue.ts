/** Count the visible script in cue text only. Names, metadata and short samples
 * are not reliable enough to reject a track. Never alter selection automatically. */
export function dialogueInspector() {
  let spokenCues = 0, arabicCues = 0, letters = 0, arabicLetters = 0;
  return {
    add(payload: string, ass = false) {
      if (ass && /\{[^{}]*\\p\s*[1-9]/i.test(payload)) return;
      const visible = payload.slice(0, 1200)
        .replace(/\{[^{}]*\}|<[^<>]*>|&(?:\w+|#\d+);|\\[Nnh]/gu, " ")
        .normalize("NFKC");
      const chars = visible.match(/\p{L}/gu);
      if (!chars) return;
      const count = chars.filter(c => /\p{Script=Arabic}/u.test(c)).length;
      spokenCues++;
      if (count >= 2) arabicCues++;
      letters += chars.length;
      arabicLetters += count;
    },
    summary() {
      const likelyArabic = spokenCues < 3 || letters < 12 ? null :
        arabicCues * 2 >= spokenCues && arabicLetters * 5 >= letters;
      return { spokenCues, arabicCues, likelyArabic };
    },
  };
}
