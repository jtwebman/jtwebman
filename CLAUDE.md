# jtwebman.com

Plain static site on Netlify. Read `DEVELOPING.md` for the layout and commands.

- No framework, build step or npm packages. Keep it that way.
- Run `node tools/check.mjs` before committing. Netlify runs it too, and a failure stops the deploy.
- The header and footer are repeated in every page. Change them in all of them.
- Every page has to work without JavaScript or WebGL, with reduced motion, and in light and dark mode.
- The river is real data: one tree per GitHub contribution, and real bridges, buildings and streets. Never add decorative ones.
- Keep the OpenStreetMap credit in the footer.
- If the site starts to collect, store or load anything new, update `privacy.html` and its date.
- Games stay off the buoys. Don't give JT's daughter's name or age.
- The contact form depends on Netlify Forms: keep `data-netlify`, the honeypot and the hidden `form-name`.
- `README.md` is JT’s GitHub profile page (the repo has the same name as the account). It introduces JT. Notes about this site go in `DEVELOPING.md`.
- Copy is short and plain, in JT's voice, with no em dashes. Say honestly how finished each project is.
- Don't mention private repositories or work projects unless JT asks (Literary Salon and Brinku are fine).
