import { javascriptLanguage } from '@codemirror/lang-javascript';

export function getLibraryExportNames(script: string): string[] {
  const names = new Set<string>();
  const root = javascriptLanguage.parser.parse(script).topNode;

  for (let statement = root.firstChild; statement; statement = statement.nextSibling) {
    if (statement.name !== 'ExpressionStatement') continue;
    const assignment = statement.firstChild;
    if (assignment?.name !== 'AssignmentExpression') continue;
    const member = assignment.firstChild;
    const equals = member?.nextSibling;
    if (member?.name !== 'MemberExpression' || equals?.name !== 'Equals'
        || !equals.nextSibling || equals.nextSibling.type.isError) continue;

    const object = member.firstChild;
    if (object?.name !== 'VariableName' || script.slice(object.from, object.to) !== 'exports') continue;
    const accessor = object.nextSibling;
    const property = accessor?.nextSibling;
    if (accessor?.name === '.' && property?.name === 'PropertyName') {
      names.add(script.slice(property.from, property.to));
    } else if (accessor?.name === '[' && property?.name === 'String') {
      const literal = script.slice(property.from, property.to);
      const match = /^(['"])([$A-Z_a-z][$\w]*)\1$/.exec(literal);
      if (match) names.add(match[2]);
    }
  }

  return [...names];
}
