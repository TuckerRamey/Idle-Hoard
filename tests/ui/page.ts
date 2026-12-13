// The game's page, loaded into happy-dom for the UI tests.

import INDEX from '../../index.html?raw';

/** Put index.html's body on the page, with a fresh store and no saved tab. */
export function freshPage() {
  const body = /<body[^>]*>([\s\S]*)<\/body>/.exec(INDEX)?.[1] ?? '';
  // the start-up script is imported by the test itself
  document.body.innerHTML = body.replace(/<script[\s\S]*?<\/script>/g, '');
  localStorage.clear();
}
