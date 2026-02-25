# Moderation Strategy 2026 (Warn First)

## Source de verite

- Decision finale: **serveur** (`backend/services/ModerationService.php`)
- Client: **prevention douce** seulement (`src/lib/moderationClient.js`)

## Niveaux

- `ALLOW`: envoi normal.
- `WARN`: envoi autorise + information utilisateur.
- `BLOCK`: envoi refuse uniquement pour cas severes (menaces, haine, doxxing, contenu illegal).

## Seuils configurables (env)

- `MODERATION_WARN_THRESHOLD` (defaut: `45`)
- `MODERATION_BLOCK_THRESHOLD` (defaut: `85`)
- `MODERATION_SPAM_DUPLICATE_THRESHOLD` (defaut: `4`)
- `MODERATION_HASH_SALT` (defaut: fallback secret)

## Regles principales

| Regle | Impact score | Decision typique |
|---|---:|---|
| jurons generiques non cibles (`putain`, `merde`, `bordel`) | +8 a +24 | ALLOW/WARN |
| insulte severe (`connard`, `salope`, `fdp`) | +20 a +45 | WARN |
| insulte ciblee (`tu/vous` + insulte) | +25 | WARN/ BLOCK si cumul |
| menace explicite (`je vais te tuer`) | +95 + hard-block | BLOCK |
| haine / doxxing / contenu illegal | +100 + hard-block | BLOCK |
| spam liens multiples / repetition | +25 a +30 | WARN/BLOCK selon cumul |
| negation/citation (`il a dit`, `ne ... pas`) | -15 | reduit les faux positifs |

## UX

- Avant envoi (client):
  - jamais de blocage dur sur juron seul
  - confirmation uniquement pour `WARN`
- Apres envoi:
  - `WARN` serveur => info non bloquante
  - `BLOCK` serveur => message non publie + raison lisible

## Audit & privacy

- Les violations sont stockees avec **hash du contenu**, pas en clair.
- Audit log:
  - decision,
  - score,
  - regles declenchees,
  - content hash.

## QA rapide

- [ ] juron non cible passe (ALLOW ou WARN)
- [ ] insulte ciblee => WARN
- [ ] menace explicite => BLOCK
- [ ] spam liens/repetition => WARN/BLOCK
- [ ] message bloque affiche raison claire cote UI
- [ ] meme comportement dev/prod (seuils env alignes)
