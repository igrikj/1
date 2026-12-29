// Файлы игры: с сервера или из самой страницы, если она собрана одним файлом.
export async function file(name) {
  const own = globalThis.__FILES?.[name];
  if (own) return own;
  const r = await fetch((globalThis.__ASSETS || '/client/assets/') + name);
  if (!r.ok) throw new Error('Could not load the file ' + name);
  return new Uint8Array(await r.arrayBuffer());
}
