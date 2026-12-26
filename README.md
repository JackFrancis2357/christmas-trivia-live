# Christmas Trivia Live

A real-time Kahoot / Mentimeter / Jackbox-style holiday trivia web app built in the same warm, festive feel as **Christmas Family Feud** and **Christmas Card Game**.

| Screen | Real Party Game | Practice Demo (with bots) |
|---|---|---|
| Players (Phones) | `/` | `/demo` |
| TV / Big Screen | `/tv` | `/demo/tv` |
| Host Remote & Importer | `/host` | `/demo/host` |

## Features
- **6 Question Types**: Multiple Choice (4 colored Kahoot tiles), True / False, Pick From a List (searchable long list), Select All That Apply (multi-select with partial credit), Closest Number / Estimate, and Short Answer (typo-tolerant).
- **Speed-Weighted Scoring + Streaks**: Up to 1,000 pts per question (500 base + up to 500 speed bonus, doubled to 2,000 on `2×` rounds, plus streak bonuses).
- **Word (`.docx`) & Text (`.txt`) Question Importer**: Upload a `.docx` or `.txt` file or paste directly in `/host`, preview every parsed question, and load it live into the game. Downloadable `.docx` and `.txt` templates are built right into `/host`.
- **Mentimeter / Kahoot TV Experience**: Dynamic QR lobby with twinkling bulbs, synchronized countdown ring, live player lock-in chips, animated bar-chart answer reveals, **round-by-round leaderboard updates** with rank-change arrows and point deltas, 3-step champion podium, and synthesized Web Audio holiday sound effects.
- **Zero-Dependency Free Real-Time Stack**: Node 24 ESM + Vercel Serverless Functions + Upstash Redis (free tier, atomic Lua hash writes so 30+ phones answering simultaneously never collide).

## Run Locally
```bash
npm run dev
# Open http://localhost:3000 (host password: jingle)
npm test
```

## Vercel Environment Variables
- `ADMIN_PASSWORD`: Host login password (changing it signs out active host sessions).
- `SESSION_SECRET`: Random secret for signing the host cookie.
- `KV_REST_API_URL` & `KV_REST_API_TOKEN`: Upstash Redis REST credentials (uses the `xmasquiz:*` key namespace).
