#!/usr/bin/env node
// Vérifie que la copie du socle de cette app est intacte (aucune modification locale, aucun fichier manquant).
// Le socle se modifie dans CONNECT (socle/) puis se recopie avec `node socle/sync.mjs <app>`.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const lock = JSON.parse(readFileSync(join(here, 'socle.lock.json'), 'utf8'))
const bad = Object.entries(lock.files).filter(([f, h]) => !existsSync(join(root, f)) || createHash('sha256').update(readFileSync(join(root, f))).digest('hex') !== h)
if (bad.length) {
  console.error(`Socle ${lock.version} modifié dans l’app (à corriger dans CONNECT/socle puis resynchroniser) :`)
  for (const [f] of bad) console.error(' - ' + f)
  process.exit(1)
}
console.log(`Socle ${lock.version} (${lock.revision}) intact : ${Object.keys(lock.files).length} fichiers`)
