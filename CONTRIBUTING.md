# Contributing

## Workflow

1. Branch from `main`: `feat/...`, `fix/...`, `content/...`, `docs/...`.
2. Keep commits focused; we use [Conventional Commits](https://www.conventionalcommits.org/)
   (`feat(web): ...`, `fix(core): ...`, `content: add dining prompt`).
3. Before pushing: `npm run format && npm run typecheck && npm test`.
4. Open a pull request. CI must pass; one review before merging.

## Content rules

Prompts live in `pipeline/content/prompts/<id>.json`:

```json
{
  "id": "residences",
  "prompt": "Name a residence on Western's main campus",
  "category": "Residence",
  "rarity": "manual",
  "answers": [
    { "display": "Saugeen-Maitland Hall", "aliases": ["Saugeen", "Sauga"], "tier": "common" }
  ]
}
```

- **Only real, current answers.** If you aren't sure something exists under that name, leave it
  out or ask in the PR. A wrong answer that scores is worse than a missing one.
- **Aliases** are nicknames and abbreviations students actually type. Case, punctuation,
  "the", "&"/"and" and "center"/"centre" are handled automatically, and typos are forgiven by
  the matcher, so don't add misspellings.
- **An alias must not match two answers.** `content:compile` rejects that.
- **Tiers** (`common`, `uncommon`, `rare`, `epic`, `legendary`) are your best guess at how
  many players would say it. Real play data adjusts them later (`db:recalibrate`). Set
  `"locked": true` only when an answer's tier must never change automatically.
- **Exactly one Legendary per prompt:** the single least-known correct answer, the one in a
  Westernillion. `content:compile` rejects a manual prompt with none or with two. Everything
  else is Common to Epic, most popular first: the obvious picks (Tim Hortons, Starbucks,
  The Spoke for campus food) are Common.
- **Popularity numbers** can grade a prompt for you. Set `"rarity": "popularity"`, a
  `"popularitySource"` (for example `"Residence beds, residence.uwo.ca 2024-25"`), and a
  `"popularity"` number on every answer: beds, population, review counts. Tiers come from
  each answer's share of the total, and the lowest number becomes the Legendary.
- **People:** don't add private individuals. For prompts about professors or staff, use only
  names published on official Western pages, and expect to update them every year.
- Renaming an answer changes its id and resets its stats. To keep them, add `"id": "old-id"`.

After editing, run `npm run content:compile` and commit the regenerated bundle.

### Claude-assisted drafting (optional)

These scripts call Claude offline to draft content for **human review**. Nothing they produce
reaches players until you copy it into a prompt file yourself.

```bash
ant auth login            # or set ANTHROPIC_API_KEY in .env
npm run llm:suggest  -w @goose/pipeline -- campus-buildings   # missing answers, aliases, doubtful entries
npm run llm:estimate -w @goose/pipeline -- campus-buildings   # rarity estimates for answers with no tier
```

`llm:suggest` writes `pipeline/content/review/<id>.suggestions.json` (gitignored).
`llm:estimate` writes `pipeline/content/estimates/<id>.json`, which fills in tiers only for
answers you left without one.

### Word-frequency tiers (optional)

For prompts whose answers are everyday words, set `"rarity": "wordfreq"` and run:

```bash
pip install wordfreq
npm run wordfreq -w @goose/pipeline
npm run content:compile
```

This ranks answers by how common they are in written English. It works badly for
Western-specific answers (it rated "Social Work" more familiar than "Psychology"), which is why
the seed prompts use manual tiers plus play-data recalibration instead.
