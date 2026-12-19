// Asks this website for a file. Now and then the server answers that it is busy, so it gets two more tries.
export async function ask(url, options) {
  for (const wait of [600, 2400]) {
    const answer = await fetch(url, options).catch(() => null);
    if (answer && answer.status < 500 && answer.status !== 429) return answer;
    await new Promise(next => setTimeout(next, wait));
  }
  return fetch(url, options);
}
