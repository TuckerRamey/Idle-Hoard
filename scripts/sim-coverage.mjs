// What a player can do in the game that the sim's player never does. Read from
// the code: every function of the game's that the panels call and that changes
// the warren, and every part of the warren a panel sets itself, less the ones
// the sim uses too. So a new button shows up here by itself.
import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('..', import.meta.url));

/** Not things a player does: working something out, writing a line, or the clock itself. */
const NOT_ACTIONS = new Set(['addChronicle', 'fieldsFree', 'GameState.lastTick', 'Settings.skew']);
/** Files whose buttons aren't part of play. */
const NOT_PLAY = ['debug-tools.ts', 'settings-view.ts', 'save-hold.ts'];
/** Plainer words for the ones known today. Anything new shows by its name in the code. */
const PLAIN = {
  moveDown: 'Moving down a depth',
  'Legacy.carryStores': 'Choosing how much of the stores to carry down',
  demote: 'Sending a named kobold back to the crowd',
  failChallenge: 'Challenges (picking one, or giving up on it)',
  'Legacy.joinKeep': 'Joining two lines, and picking the traits to keep',
  cancelResearch: 'Stopping a project part-way',
  setSnailReserve: "Setting what the snails mustn't touch",
  swapRoom: 'Swapping one work room for another',
  happen: 'The small happenings while the game is open',
  idleMoment: 'The idle moments while the game is open',
};

const files = (dir) =>
  readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && f.name.endsWith('.ts'))
    .map((f) => join(f.parentPath, f.name));

const words = (name) =>
  name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());

export function coverage() {
  const game = files('src/game');
  const panels = [...files('src/ui'), ...files('src/app')].filter((f) => !NOT_PLAY.some((n) => f.endsWith(n)));
  const sim = files('sim');
  const program = ts.createProgram([...game, ...panels, ...sim], {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    types: ['vite/client'],
  });
  const check = program.getTypeChecker();
  const inDir = (node, dir) => relative(root, node.getSourceFile().fileName).replaceAll('\\', '/').startsWith(dir);
  const walk = (node, f) => {
    f(node);
    ts.forEachChild(node, (c) => walk(c, f));
  };
  const symbolOf = (node) => {
    const s = check.getSymbolAtLocation(node);
    return s && s.flags & ts.SymbolFlags.Alias ? check.getAliasedSymbol(s) : s;
  };
  const rootOf = (e) => {
    while (
      ts.isPropertyAccessExpression(e) ||
      ts.isElementAccessExpression(e) ||
      ts.isNonNullExpression(e) ||
      ts.isParenthesizedExpression(e)
    )
      e = e.expression;
    return e;
  };
  const writes = (n) =>
    ts.isBinaryExpression(n) &&
    n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
    n.operatorToken.kind <= ts.SyntaxKind.LastAssignment
      ? n.left
      : (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) &&
          (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken)
        ? n.operand
        : ts.isDeleteExpression(n)
          ? n.expression
          : null;

  // which of the game's functions change the warren they're given: directly, through a
  // name for a part of it, or by handing it to another that does
  const fns = new Map();
  for (const f of game)
    walk(program.getSourceFile(f), (n) => {
      if (!ts.isFunctionDeclaration(n) || !n.name || !n.body || !n.parameters[0] || !ts.isIdentifier(n.parameters[0].name)) return;
      if (n.parameters[0].type?.getText() !== 'GameState') return;
      const mine = new Set([symbolOf(n.parameters[0].name)]);
      const calls = new Set();
      let changes = false;
      walk(n.body, (x) => {
        if (ts.isVariableDeclaration(x) && x.initializer && mine.has(symbolOf(rootOf(x.initializer)))) {
          if (ts.isIdentifier(x.name)) mine.add(symbolOf(x.name));
          else for (const el of x.name.elements) if (el.name) mine.add(symbolOf(el.name));
        }
        const w = writes(x);
        if (w && !ts.isIdentifier(w) && mine.has(symbolOf(rootOf(w)))) changes = true;
        if (ts.isCallExpression(x)) {
          if (ts.isIdentifier(x.expression) && x.arguments.some((a) => ts.isIdentifier(a) && mine.has(symbolOf(a))))
            calls.add(symbolOf(x.expression));
          if (
            ts.isPropertyAccessExpression(x.expression) &&
            ['push', 'splice', 'pop', 'shift', 'unshift'].includes(x.expression.name.text) &&
            mine.has(symbolOf(rootOf(x.expression)))
          )
            changes = true;
        }
      });
      fns.set(symbolOf(n.name), { name: n.name.text, changes, calls });
    });
  // the dice are part of the warren, so a function that only rolls them isn't an action
  for (const f of fns.values()) if (f.name === 'rng') f.changes = false;
  for (let again = true; again;) {
    again = false;
    for (const f of fns.values()) if (!f.changes && [...f.calls].some((c) => fns.get(c)?.changes)) f.changes = again = true;
  }

  /** The actions and settings used in some files. */
  const usedIn = (list) => {
    const out = new Map();
    for (const f of list)
      walk(program.getSourceFile(f), (n) => {
        if (ts.isIdentifier(n) && !ts.isImportSpecifier(n.parent)) {
          const fn = fns.get(symbolOf(n));
          if (fn?.changes) out.set(fn.name, relative(root, f));
        }
        const w = writes(n);
        if (w && ts.isPropertyAccessExpression(w)) {
          const d = symbolOf(w.name)?.declarations?.[0];
          if (d && inDir(d, 'src/game/') && ts.isInterfaceDeclaration(d.parent))
            out.set(`${d.parent.name.text}.${w.name.text}`, relative(root, f));
        }
      });
    return out;
  };
  const can = usedIn(panels);
  const does = usedIn(sim);
  const missing = [...can]
    .filter(([k]) => !does.has(k) && !NOT_ACTIONS.has(k))
    .map(([k, where]) => ({ what: PLAIN[k] ?? words(k.split('.').pop()), id: k, where }));
  return { missing, uses: [...can.keys()].filter((k) => does.has(k)) };
}
