// Development-only source check. This module is never imported by a product route.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextDecoder } from 'node:util';
import ts from 'typescript';

export function damagedCopy(source: string, filename = 'source.tsx'): string[] {
  const file = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true,
    filename.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const failures: string[] = [];
  function inspect(node: ts.Node) {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node)) {
      // A template head containing one '?' prefixes interpolated URL query params.
      const queryPrefix = ts.isTemplateHead(node) && /^\?$/.test(node.text);
      if (!queryPrefix && /^[?？]+$/u.test(node.text.trim())) {
        const {line, character} = file.getLineAndCharacterOfPosition(node.getStart(file));
        failures.push(`${filename}:${line + 1}:${character + 1}: question-mark-only copy`);
      }
    }
    ts.forEachChild(node, inspect);
  }
  inspect(file);
  return failures;
}

export function checkPublicCopy(sourceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')) {
  const files: string[] = [];
  function visit(directory: string) {
    for (const entry of readdirSync(directory, {withFileTypes: true})) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) visit(path);
      else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) files.push(path);
    }
  }
  visit(join(sourceRoot, 'app', '(public)'));
  visit(join(sourceRoot, 'components', 'public'));
  for (const name of readdirSync(join(sourceRoot, 'lib'))) {
    if (/^public.*\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(join(sourceRoot, 'lib', name));
  }
  const failures: string[] = [];
  for (const path of files) {
    const label = relative(sourceRoot, path).replaceAll('\\', '/');
    let source: string;
    try {source = new TextDecoder('utf-8', {fatal: true}).decode(readFileSync(path));}
    catch {failures.push(`${label}: invalid UTF-8`); continue;}
    if (source.includes('\uFFFD')) failures.push(`${label}: replacement character in source`);
    failures.push(...damagedCopy(source, label));
  }
  return {files: files.length, failures};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkPublicCopy();
  if (result.failures.length) {process.stderr.write(`${result.failures.join('\n')}\n`); process.exitCode = 1;}
  else process.stdout.write(`Public copy check passed: ${result.files} UTF-8 source files; no question-mark-only literals or replacement characters.\n`);
}
