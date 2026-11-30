import { javascriptLanguage } from '@codemirror/lang-javascript';

type SyntaxNode = ReturnType<typeof javascriptLanguage.parser.parse>['topNode'];

export interface LibraryExport {
  name: string;
  parameters?: string[];
}

export function getLibraryExports(script: string): LibraryExport[] {
  const root = javascriptLanguage.parser.parse(script).topNode;
  const functions = new Map<string, string[]>();
  const exports = new Map<string, LibraryExport>();

  function parametersOf(node: SyntaxNode | null): string[] | undefined {
    if (!node || !['FunctionDeclaration', 'FunctionExpression', 'ArrowFunction'].includes(node.name)) return undefined;
    const list = node.getChild('ParamList');
    if (!list) return undefined;
    const parameters: string[] = [];
    let start = list.firstChild?.name === '(' ? list.from + 1 : list.from;
    const end = list.to - (list.lastChild?.name === ')' ? 1 : 0);
    let parameterEnd = end;
    for (let child = list.firstChild; child; child = child.nextSibling) {
      if (child.name === 'Equals') parameterEnd = Math.min(parameterEnd, child.from);
      if (child.name === ',') {
        const parameter = script.slice(start, Math.min(parameterEnd, child.from)).trim();
        if (parameter) parameters.push(parameter);
        start = child.to;
        parameterEnd = end;
      }
    }
    const parameter = script.slice(start, parameterEnd).trim();
    if (parameter) parameters.push(parameter);
    return parameters;
  }

  for (let statement = root.firstChild; statement; statement = statement.nextSibling) {
    if (statement.name === 'FunctionDeclaration') {
      const name = statement.getChild('VariableDefinition');
      const parameters = parametersOf(statement);
      if (name && parameters) functions.set(script.slice(name.from, name.to), parameters);
    } else if (statement.name === 'VariableDeclaration') {
      for (let child = statement.firstChild; child; child = child.nextSibling) {
        if (child.name !== 'VariableDefinition' || child.nextSibling?.name !== 'Equals') continue;
        const parameters = parametersOf(child.nextSibling.nextSibling);
        if (parameters) functions.set(script.slice(child.from, child.to), parameters);
      }
    }
  }

  for (let statement = root.firstChild; statement; statement = statement.nextSibling) {
    if (statement.name !== 'ExpressionStatement') continue;
    const assignment = statement.firstChild;
    if (assignment?.name !== 'AssignmentExpression') continue;
    const member = assignment.firstChild;
    const equals = member?.nextSibling;
    const value = equals?.nextSibling;
    if (member?.name !== 'MemberExpression' || equals?.name !== 'Equals' || !value || value.type.isError) continue;

    const object = member.firstChild;
    if (object?.name !== 'VariableName' || script.slice(object.from, object.to) !== '_export') continue;
    const accessor = object.nextSibling;
    const property = accessor?.nextSibling;
    let name: string | undefined;
    if (accessor?.name === '.' && property?.name === 'PropertyName') {
      name = script.slice(property.from, property.to);
    } else if (accessor?.name === '[' && property?.name === 'String') {
      name = /^(['"])([$A-Z_a-z][$\w]*)\1$/.exec(script.slice(property.from, property.to))?.[2];
    }
    if (!name) continue;
    const parameters = parametersOf(value) ?? (value.name === 'VariableName'
      ? functions.get(script.slice(value.from, value.to)) : undefined);
    exports.set(name, parameters ? { name, parameters } : { name });
  }

  return [...exports.values()];
}
