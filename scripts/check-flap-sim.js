#!/usr/bin/env node
/**
 * Vérifie que les deux copies de chaque simulation partagée sont identiques
 * (Flappy Bar, Bar Invaders, règles de Soli Bar, Snake & Shots).
 *
 * Railway construit backend/ et frontend/ depuis deux racines séparées : le
 * fichier ne peut pas être partagé par import, il est donc dupliqué. Le serveur
 * rejoue les entrées des joueurs pour fixer les résultats officiels (distance
 * de Flappy Bar, score de Bar Invaders, coups de Soli Bar) ; la moindre divergence entre les deux
 * copies les fausserait. Ce script est branché dans `npm run lint` à la racine.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SIMS = [
  {
    name: 'flapSim.ts',
    copies: [
      path.join(ROOT, 'backend', 'src', 'games', 'flappybar', 'flapSim.ts'),
      path.join(ROOT, 'frontend', 'src', 'tables', 'games', 'flappybar', 'sim', 'flapSim.ts'),
    ],
  },
  {
    name: 'snakeEngine.ts',
    copies: [
      path.join(ROOT, 'backend', 'src', 'games', 'snakeshots', 'snakeEngine.ts'),
      path.join(ROOT, 'frontend', 'src', 'tables', 'games', 'snakeshots', 'lib', 'snakeEngine.ts'),
    ],
  },
  {
    name: 'invSim.ts',
    copies: [
      path.join(ROOT, 'backend', 'src', 'games', 'barinvaders', 'invSim.ts'),
      path.join(ROOT, 'frontend', 'src', 'tables', 'games', 'barinvaders', 'sim', 'invSim.ts'),
    ],
  },
  {
    name: 'soliRules.ts',
    copies: [
      path.join(ROOT, 'backend', 'src', 'games', 'solibar', 'soliRules.ts'),
      path.join(ROOT, 'frontend', 'src', 'tables', 'games', 'solibar', 'lib', 'soliRules.ts'),
    ],
  },
];

function read(file) {
  try {
    // CRLF normalisé : le poste de dev est sous Windows
    return fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  } catch (err) {
    console.error(`[check-flap-sim] fichier introuvable : ${path.relative(ROOT, file)}`);
    process.exit(1);
  }
}

let failed = false;
for (const sim of SIMS) {
  const [a, b] = sim.copies.map(read);
  if (a === b) {
    console.log(`[check-flap-sim] OK : les deux copies de ${sim.name} sont identiques`);
    continue;
  }
  const linesA = a.split('\n');
  const linesB = b.split('\n');
  let firstDiff = 0;
  while (firstDiff < linesA.length && firstDiff < linesB.length && linesA[firstDiff] === linesB[firstDiff]) {
    firstDiff += 1;
  }
  console.error(`[check-flap-sim] ECHEC : les deux copies de ${sim.name} divergent.`);
  console.error(`  première différence ligne ${firstDiff + 1}`);
  console.error(`  backend  : ${JSON.stringify(linesA[firstDiff] ?? '<fin de fichier>')}`);
  console.error(`  frontend : ${JSON.stringify(linesB[firstDiff] ?? '<fin de fichier>')}`);
  console.error(`  => recopier la version de référence (backend) vers ${path.relative(ROOT, sim.copies[1])}`);
  failed = true;
}
process.exit(failed ? 1 : 0);
