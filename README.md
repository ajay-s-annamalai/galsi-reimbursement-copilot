# GALSI Reimbursement & Market Access Copilot

Turns a medical device's 510(k) summary into a sourced draft reimbursement plan.

## Run it

1. `npm install`
2. `npm run dev`, then open http://localhost:3000
3. Paste your Claude API key at the top of the page. It stays in that browser tab until you close it.

To avoid pasting it each time, copy `.env.example` to `.env.local` and put the key after `ANTHROPIC_API_KEY=`. A key pasted in the page is used first.

Set a spending limit on the key in the Claude Console. The app runs only on your computer. Add a login before hosting it anywhere, because anyone who can open it can spend your credit.

## How it works

| Agent | Model | Job |
|---|---|---|
| Intake | Haiku 5.5 | Reads the summary. Code checks each quote against the document. |
| Match | Sonnet 5.6 | Finds similar products. Code confirms each number with the FDA. |
| Payment plan | Opus 5.6 | Drafts codes, coverage, evidence gaps and routes. |
| Value research | Sonnet 5.6 | Finds the cost of care. Code works out break-even. |
| Checker | Sonnet 5.6 | Tests each claim against passages from the pages already read. Reopens up to three. |

To change a model or its effort level, edit `lib/models.ts`. Search and page limits are the `maxUses` values in `lib/agents.ts`. Each step prints its token use in the terminal as `[tokens]`.

The founder confirms the facts after Intake and picks a similar product after Match. Payment plan and Value research run at the same time, then the Checker runs.

Prompts are in `lib/agents.ts`. The FDA and Medicare lookups are in `lib/fda.ts` and `lib/cms.ts`.

## Limits

- The FDA's website blocks many automated downloads. If a summary won't open, download it in a browser and upload it.
- Nothing is saved to disk. Results stay in the open browser tab, so the PDF is the copy to keep.
- CPT codes belong to the American Medical Association. Sort out licensing before commercial use.
