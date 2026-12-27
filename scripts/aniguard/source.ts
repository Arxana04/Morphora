// TypeScript 7 has no JavaScript interface to read source with, so this uses the one of version 5.
import ts from 'typescript-api';

// Scope this rule to the two Studio mixers. Fixed-step simulation loops elsewhere
// are valid and should not be diagnosed as display-frame dependent playback.
export function checkPlaybackSource(file: string, text: string) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const errors: string[] = [];
  let updates = 0;
  function visit(node: ts.Node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.getText(source) === 'mixer' &&
      node.expression.name.text === 'update'
    ) {
      updates++;
      const identifiers = new Set<string>();
      function collect(arg: ts.Node) {
        if (ts.isIdentifier(arg)) identifiers.add(arg.text);
        ts.forEachChild(arg, collect);
      }
      if (node.arguments[0]) collect(node.arguments[0]);
      for (const id of ['dt', 'speed']) {
        if (!identifiers.has(id)) {
          const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
          errors.push(`${file}:${line} mixer.update must use ${id}`);
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  if (!updates) errors.push(file + ': playback entry point missing, review AniGuard coverage');
  return errors;
}
