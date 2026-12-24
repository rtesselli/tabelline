# Working on Tabelline

Tabelline helps children learn multiplication in Italian. It runs directly in
the browser and is published at `https://rtesselli.github.io/tabelline/`.
Keep links and asset paths relative so they work under `/tabelline/`.
There is no build step, package manager, or application server.

## Where to make changes

- `index.html` and `app.js`: interactive explanations, visualizations and playback.
- `esercizi.html` and `esercizi.js`: exercise settings, question selection,
  timers, answers and round results.
- `progressi.html` and `progressi.js`: mastery levels and trophy display.
- `common.js`: shared game and trophy definitions, storage, scoring helpers and
  speech for exercises and progress. Both pages load it before their own script.
  The home page loads `app.js` independently.
- `style.css`: shared styles. Check all three pages when changing shared rules.

## Conventions and compatibility

- Use plain HTML, CSS and JavaScript. Match the existing two-space indentation,
  single-quoted JavaScript strings and semicolons.
- Write short, encouraging Italian for visible text, accessible labels and
  spoken prompts. Keep code comments in Italian too.
- Preserve keyboard and touch controls, reduced-motion behavior and the ability
  to finish an exercise without speech synthesis or analytics.
- Use the helpers in `common.js` for saved data. Keep the `tabelline.` storage
  prefix and handle unavailable storage gracefully. Preserve existing game IDs,
  trophy IDs and data formats unless you provide a migration. The Arcobaleno
  trophy still uses `platino` so previously earned trophies remain visible.
- Use `factKey(a, b)` for statistics: `3 × 7` and `7 × 3` share one history.

## Verify changes

From the repository root, run `python3 -m http.server 8000 --bind 127.0.0.1`
and open `http://127.0.0.1:8000/`. Use a separate browser profile for tests
that change or reset progress. There is no automated test suite.

Run `git diff --check` and, if Node.js is available, run `node --check` on
each changed script (for example, `node --check esercizi.js`). Exercise the
affected flows in a browser and check the console for errors:

- **Home:** change both factors, switch views and step through an explanation.
  Check that the visualization and result agree.
- **Exercises:** change settings and complete a 10-question round. Try correct
  and incorrect answers. For timing changes, also let a question expire and
  leave a round early to check that old timers stop.
- **Progress:** check the results of the round, including any earned trophy.
  Reload and verify that progress and settings persist.

For layout changes, check narrow and desktop widths. Report which checks you
ran and any relevant checks you could not perform.
