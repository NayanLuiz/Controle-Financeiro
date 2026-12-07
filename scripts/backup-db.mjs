#!/usr/bin/env node
/**
 * Backup do banco SQLite do FinPulse.
 *
 * Uso: `npm run backup` (ou `node scripts/backup-db.mjs [caminho-do-banco]`).
 * Cria `data/backups/finance-YYYYMMDD-HHmmss.db` com uma cópia consistente
 * via `VACUUM INTO` (lê o banco em modo somente-leitura; funciona mesmo com
 * o servidor rodando, pois o SQLite está em modo WAL).
 *
 * Restauração: pare o servidor e copie o arquivo de backup sobre o banco:
 *   cp data/backups/finance-<data>.db data/finance.db
 *
 * Nunca faz backup de `:memory:` nem cria backup de um banco inexistente.
 */

import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DEFAULT_DATABASE_PATH = 'data/finance.db';
const BACKUP_DIR = 'data/backups';

function formatTimestamp(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

function main() {
  const rawPath = process.argv[2] ?? process.env.DATABASE_PATH ?? DEFAULT_DATABASE_PATH;

  if (rawPath === ':memory:') {
    console.error('Backup recusado: banco em memória (:memory:) não pode ser copiado.');
    process.exitCode = 1;
    return;
  }

  // O teste de ':memory:' usa o valor bruto: resolve() o transformaria em
  // um caminho de arquivo e o teste nunca bateria.
  const databasePath = resolve(rawPath);

  if (!existsSync(databasePath)) {
    console.error(`Backup recusado: banco não encontrado em ${databasePath}.`);
    process.exitCode = 1;
    return;
  }

  const backupDir = resolve(BACKUP_DIR);
  mkdirSync(backupDir, { recursive: true });

  const backupPath = join(backupDir, `finance-${formatTimestamp(new Date())}.db`);
  const db = new DatabaseSync(databasePath, { readOnly: true });
  try {
    // VACUUM INTO produz uma cópia consistente mesmo com o servidor no ar.
    db.exec(`VACUUM INTO '${backupPath.replaceAll("'", "''")}'`);
  } finally {
    db.close();
  }

  console.log(`Backup criado: ${backupPath}`);
}

main();
