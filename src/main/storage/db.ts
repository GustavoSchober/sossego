import { JSONFilePreset } from 'lowdb/node'
import type { Low } from 'lowdb'
import { writeFileSync, readFileSync, existsSync } from 'node:fs'
import { getDefaultDb, SCHEMA_VERSION } from '@shared/defaults'
import type { DbShape } from '@shared/types'
import { DB_FILE, ensureDirs } from '../paths'
import { logger } from '../logger'

let db: Low<DbShape> | null = null

/**
 * Gravação é serializada numa fila: o engine escreve a cada tick e a UI
 * escreve em cima disso, então duas escritas concorrentes corromperiam o JSON.
 */
let writeChain: Promise<void> = Promise.resolve()

export async function initDb(): Promise<Low<DbShape>> {
  ensureDirs()
  db = await JSONFilePreset<DbShape>(DB_FILE, getDefaultDb())
  await db.read()
  db.data = { ...getDefaultDb(), ...db.data }
  runMigrations(db.data)
  await db.write()
  logger.info(`banco carregado: ${DB_FILE} (${db.data.frictions.length} itens)`)
  return db
}

export function getDb(): Low<DbShape> {
  if (!db) throw new Error('initDb() precisa rodar antes de getDb()')
  return db
}

export const data = (): DbShape => getDb().data

/** Enfileira uma escrita. Devolve quando ela de fato foi para o disco. */
export function write(): Promise<void> {
  writeChain = writeChain.then(() => getDb().write()).catch((e) => {
    logger.error(`falha ao gravar o banco: ${e}`)
  })
  return writeChain
}

/** Altera `db.data` e grava, em uma operação só. */
export async function mutate<T>(fn: (d: DbShape) => T): Promise<T> {
  const result = fn(data())
  await write()
  return result
}

function runMigrations(d: DbShape): void {
  const from = d.schemaVersion ?? 0
  if (from === SCHEMA_VERSION) return
  logger.info(`migrando banco de v${from} para v${SCHEMA_VERSION}`)
  // Ponto de extensão: cada migração roda uma vez e é idempotente.
  // if (from < 2) { ... }
  d.schemaVersion = SCHEMA_VERSION
}

/* ------------------------------------------------------- import/export */

export function exportToFile(filePath: string): void {
  writeFileSync(filePath, JSON.stringify(data(), null, 2), 'utf8')
}

export async function importFromFile(filePath: string): Promise<void> {
  if (!existsSync(filePath)) throw new Error(`arquivo não encontrado: ${filePath}`)
  const incoming = JSON.parse(readFileSync(filePath, 'utf8')) as Partial<DbShape>
  const d = data()
  if (incoming.frictions) d.frictions = incoming.frictions
  if (incoming.settings) d.settings = { ...d.settings, ...incoming.settings }
  if (incoming.focusSession) d.focusSession = incoming.focusSession
  if (incoming.focusHistory) d.focusHistory = incoming.focusHistory
  if (incoming.focusPoints) d.focusPoints = incoming.focusPoints
  runMigrations(d)
  await write()
}
