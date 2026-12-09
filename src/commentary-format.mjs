export function splitCommentaryLead(text) {
  const sentenceEnd = text.search(/[。！？!?]|\.(?=\s|$)/);
  const colon = [...text.matchAll(/[:：]/g)].find(({ index }) =>
    index > 0 && !(/\d/.test(text[index - 1]) && /\d/.test(text[index + 1])),
  )?.index ?? -1;
  const leadLength = colon > 0 && (sentenceEnd < 0 || colon < sentenceEnd)
    ? colon
    : sentenceEnd < 0 ? text.length : sentenceEnd + 1;
  return { lead: text.slice(0, leadLength), rest: text.slice(leadLength) };
}
