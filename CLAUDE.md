## Design work
Before any design, styling, layout, animation or copy change:
- Load the nate-taste skill if it's available. It holds my core rules, the meaning of my words (premium, calm, clean, interactive) and the design process.
- Get my design catalog from the private GitHub repo Natehansen10/design-guide. If `.design-guide/` exists, run `git -C .design-guide pull --ff-only`; otherwise run `git clone --depth 1 https://github.com/Natehansen10/design-guide .design-guide`. Read `.design-guide/catalog/index.md` first. Open `.design-guide/guide/premium-feel.html` only at the sections you pick (search for id="fxN"), and `.design-guide/guide/grounds.html` only for a picked texture's code.
- This app's own look (palette, type, depth, corners, motion) lives in DESIGN.md. If there is no DESIGN.md, propose 2 or 3 recipes from the nate-taste options menu and let me pick before building.
- Who wins when sources disagree: my words now > DESIGN.md > nate-taste core rules > your defaults. Never fill a gap with a generic default; ask or offer options.
- Animations are intentional. Never remove or reduce existing animations unless I ask.
- Before building, send me an interpretation check: what changes in plain words, your picks by field guide number or texture id, what else it affects, and a quick mockup for anything visual. Wait for my approval.
- Work on a branch, open a pull request with a preview link and before/after screenshots, and never touch the database, queries or app logic during design work unless I ask.
- When I correct something, update DESIGN.md (or propose an edit to nate-taste) so the same miss doesn't happen twice. Any new animation gets added to DESIGN.md's motion list.

## Database queries
- Every `sql` query outside a transaction must carry at least one `${value}`. A query with none can be stacked onto a busy connection, and Supabase's pooler can lose it, which blanks the app. See the note at the top of `lib/db.ts`.
- Don't remove the deadlines in `lib/db.ts` (`withDeadline`) from Today or Play.
