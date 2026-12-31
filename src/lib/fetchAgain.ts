const LONGEST_MS = 30_000;

/**
 * Asks for lost files of the app once more, before the page is loaded again.
 * Safari remembers for a whole tab that a script got lost, and does not ask for it again when it needs it.
 * After a file came in this way, it does. Files that are there already come out of the memory of the browser.
 */
export async function fetchAgain(files: readonly string[]): Promise<void> {
  const all = Promise.allSettled(files.map((file) => fetch(file).then((answer) => answer.arrayBuffer())));
  await Promise.race([all, new Promise((done) => window.setTimeout(done, LONGEST_MS))]);
}
