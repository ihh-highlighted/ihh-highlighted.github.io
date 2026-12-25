# ihh_highlighted

Free rhyme highlighting tool. Paste lyrics, highlight the rhymes, set every time by hand, export the video.

- Plain HTML, CSS and JavaScript. Nothing to build or install, no server code, no AI.
- Put this whole folder on any static host with **https** (GitHub Pages, Netlify, Cloudflare Pages). Without https the fast video export and the share menu do not work.
- Names, links, email and the thank-you and sharing texts are all in `js/brand.js`.
- After changing a file, raise the `?v=5` numbers in `index.html` so visitors get the new version.
- Projects and songs stay in the visitor's browser. The only outside request is Google Fonts, for the lyric fonts.

Font: Jost, SIL Open Font License (`assets/fonts/jost-OFL.txt`).
