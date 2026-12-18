#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const VALID_STATUSES = new Set(['draft', 'active', 'deprecated']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function stripInlineCommentAndQuotes(raw) {
  let val = raw.trim();
  if (!val) return '';

  // Remove inline comment only outside quotes
  if ((val.startsWith('"') && val.includes('"', 1)) || (val.startsWith("'") && val.includes("'", 1))) {
    const quote = val[0];
    const endIdx = val.indexOf(quote, 1);
    return val.slice(1, endIdx).trim();
  }

  const hashIdx = val.search(/\s+#/);
  if (hashIdx !== -1) {
    val = val.slice(0, hashIdx).trim();
  }
  return val;
}

function isValidCalendarDate(dateStr) {
  if (!DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function parseFrontmatter(content) {
  const lines = content.split(/\r?\n/);
  if (lines[0]?.trim() !== '---') {
    return { error: 'Falta frontmatter YAML al inicio del archivo (---).' };
  }

  let endLine = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      endLine = i;
      break;
    }
  }

  if (endLine === -1) {
    return { error: 'Frontmatter YAML sin cierre (---).' };
  }

  const fmLines = lines.slice(1, endLine);
  let status;
  let updated;
  let hasCodeKey = false;
  const code = [];
  let inCode = false;

  for (const line of fmLines) {
    if (/^\s*#/.test(line) || line.trim() === '') continue;

    const topKeyMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (topKeyMatch) {
      const [, key, rest] = topKeyMatch;
      inCode = false;

      if (key === 'status') {
        status = stripInlineCommentAndQuotes(rest);
      } else if (key === 'updated') {
        updated = stripInlineCommentAndQuotes(rest);
      } else if (key === 'code') {
        hasCodeKey = true;
        const inline = stripInlineCommentAndQuotes(rest);
        if (inline === '[]') {
          inCode = false;
        } else {
          inCode = true;
        }
      }
      continue;
    }

    if (inCode) {
      const itemMatch = line.match(/^\s+-\s+(.+)$/);
      if (itemMatch) {
        const cleaned = stripInlineCommentAndQuotes(itemMatch[1]);
        if (cleaned) code.push(cleaned);
      }
    }
  }

  return { status, updated, hasCodeKey, code };
}

function main() {
  const cwd = process.cwd();
  const specsDir = path.join(cwd, 'specs');

  if (!fs.existsSync(specsDir)) {
    console.error('ERROR: No existe el directorio specs/.');
    process.exit(1);
  }

  const files = fs
    .readdirSync(specsDir)
    .filter((f) => /^spec-.*\.md$/.test(f))
    .sort();

  if (files.length === 0) {
    console.log('OK: No se encontraron archivos specs/spec-*.md.');
    process.exit(0);
  }

  let errorCount = 0;

  for (const file of files) {
    const fullPath = path.join(specsDir, file);
    const content = fs.readFileSync(fullPath, 'utf8');
    const parsed = parseFrontmatter(content);
    const fileErrors = [];

    if (parsed.error) {
      fileErrors.push(parsed.error);
    } else {
      if (!parsed.status) {
        fileErrors.push('Falta el campo obligatorio `status:`.');
      } else if (!VALID_STATUSES.has(parsed.status)) {
        fileErrors.push(
          `Valor inválido para \`status:\` ("${parsed.status}"). Esperado: draft | active | deprecated.`
        );
      }

      if (!parsed.updated) {
        fileErrors.push('Falta el campo obligatorio `updated:`.');
      } else if (!isValidCalendarDate(parsed.updated)) {
        fileErrors.push(
          `Fecha inválida en \`updated:\` ("${parsed.updated}"). Formato esperado: YYYY-MM-DD.`
        );
      }

      if (!parsed.hasCodeKey) {
        fileErrors.push('Falta el campo obligatorio `code:`.');
      } else if (parsed.status === 'active' && parsed.code.length === 0) {
        fileErrors.push('Una spec `active` debe listar al menos un archivo en `code:`.');
      }

      for (const relPath of parsed.code) {
        const target = path.resolve(cwd, relPath);
        if (!fs.existsSync(target)) {
          fileErrors.push(`Path inexistente en \`code:\`: ${relPath}`);
        }
      }
    }

    if (fileErrors.length > 0) {
      errorCount += fileErrors.length;
      console.error(`FAIL specs/${file}:`);
      for (const err of fileErrors) {
        console.error(`  - ${err}`);
      }
    }
  }

  if (errorCount > 0) {
    console.error(`\nValidación fallida: ${errorCount} error(es) en ${files.length} spec(s).`);
    process.exit(1);
  }

  console.log(`OK: ${files.length} spec(s) validadas sin errores.`);
}

main();
