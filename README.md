# ihh_highlighted

Free rhyme highlighting tool. Paste lyrics, highlight the rhymes, set every time by hand, export the video.

- Plain HTML, CSS and JavaScript. Nothing to build or install, no server code, no AI.
- Put this whole folder on any static host with **https** (GitHub Pages, Netlify, Cloudflare Pages). Without https the fast video export and the share menu do not work.
- Names, links, email and the thank-you and sharing texts are all in `js/brand.js`.
- After changing a file, raise the `?v=7` numbers in `index.html` so visitors get the new version.
- The site is at https://ihh-highlighted.github.io/, from the repository `ihh-highlighted.github.io`. It was at `/rhymes/` before: the page in the `rhymes` folder sends everybody who still goes there to the new address. Their projects stay, because they belong to the whole domain. Keep that folder.
- A wipe has a start and a length (`animDuration`, 0.5 s to begin with), its end follows from those.
- `js/colorpick.js` is the color chooser under the picture. It takes the place of the browser's own for every `<input type="color">`.
- For Google: the title, the description and the text on the main screen are in `index.html`. The address of the site is written there too (`canonical`, `og:url`, `og:image` and the `ld+json` line), change it if the site moves.
- The logo: `.wm` in `css/app.css` on the page, `brand()` in `js/stage.js` in the videos, `assets/icon-*.png` as the icon. `assets/example.png` is the picture on the main screen and in link previews.
- Projects and songs stay in the visitor's browser. The only outside request is Google Fonts, for the lyric fonts.

Font: Jost, SIL Open Font License (`assets/fonts/jost-OFL.txt`).
