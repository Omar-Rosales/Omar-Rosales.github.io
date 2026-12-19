// Asks this website for a file. Now and then the server answers that it is busy, so it gets two more tries.
// What the head of a page has asked for already, so that it comes sooner, is not asked for again.
export async function ask(url, options) {
  const begun = globalThis.early?.get(String(url));
  if (begun) { globalThis.early.delete(String(url)); const answer = await begun; if (answer?.ok) return answer; }
  for (const wait of [600, 2400]) {
    const answer = await fetch(url, options).catch(() => null);
    if (answer && answer.status < 500 && answer.status !== 429) return answer;
    await new Promise(next => setTimeout(next, wait));
  }
  return fetch(url, options);
}
