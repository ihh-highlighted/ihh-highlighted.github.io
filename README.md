# ihh_highlighted

Free rhyme scheme video maker. Paste lyrics, highlight the rhymes, time them to the song, export the video.

- Plain HTML, CSS and JavaScript. Nothing to build or install, no server code, no AI.
- Put this whole folder on any static host with **https** (GitHub Pages, Netlify, Cloudflare Pages). Without https the fast video export and the share menu do not work.
- Names, links, email and the thank-you and sharing texts are all in `js/brand.js`.
- After changing a file, raise the `?v=11` numbers in `index.html` so visitors get the new version.
- The site is at https://ihh-highlighted.github.io/, from the repository `ihh-highlighted.github.io`. It was at `/rhymes/` before: the page in the `rhymes` folder sends everybody who still goes there to the new address. Their projects stay, because they belong to the whole domain. Keep that folder.
- A highlight has a start and a length (`animDuration`, 0.5 s to begin with), its end follows from those.
- `js/colorpick.js` is the color chooser under the picture. It takes the place of the browser's own for every `<input type="color">`.
- Timing: `js/timeline.js` is the timeline (blocks above the waveform) and the rule that no two highlights overlap. The simple list and the buttons are in `js/app.js`. Lines and slides (`cues`: `at`, `time`, `len`) are timed with the same screen, the toggle at the top of Timing changes between the two. `allStart` in a project shows all highlights from the start and keeps their own times.
- `js/anims.js` has the highlight animations, `js/styles.js` the looks. A new one needs an entry in the list there and shows up everywhere.
- `js/syllables.js` splits words into syllables: the splitting part of the creator's rhyme model, without its sounds and rhymes. Its word lists are in `js/syllable-data.js` (290 KB), which is only loaded when somebody switches the syllables on. Fixed words are kept in the browser (`ihh_syllable_fixes`).
- `js/tutorial.js` is the tutorial: the button on the main screen, the ? in every tab and the short lessons that open once. Every section is a list of slides with a small moving picture. Keep it true when something changes in the app.
- `js/copylines.js` is "Copy with highlights".
- The guide pages are `how-to-make-a-rhyme-scheme-video/index.html` and `what-is-a-rhyme-scheme/index.html`. A new page also belongs in `sitemap.xml` and `llms.txt`. Raise the number behind `app.css` there too.
- `robots.txt` lets every search engine and AI read the site. `sitemap.xml` is the list of pages for Google. `llms.txt` has the facts about the tool for AIs: keep it true when something changes.
- Google Search Console: the file Google gives you (`google....html`) goes into this folder, next to `index.html`, and has to stay there.
- For Google: the title, the description and the text on the main screen are in `index.html`. The address of the site is written there too (`canonical`, `og:url`, `og:image` and the `ld+json` line), change it if the site moves.
- The logo: `.wm` in `css/app.css` on the page, `brand()` in `js/stage.js` in the videos, `assets/icon-*.png` as the icon. `assets/example.png` is the picture on the main screen and in link previews.
- Projects and songs stay in the visitor's browser. The only outside request is Google Fonts, for the lyric fonts.

Font: Jost, SIL Open Font License (`assets/fonts/jost-OFL.txt`).
