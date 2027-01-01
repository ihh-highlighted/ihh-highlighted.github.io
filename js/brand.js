// brand.js - the name, the links and the kind words, all in one place. Change them here and they change everywhere.
const BRAND = {
  name: "ihh_highlighted",
  email: "ihhhighlighted@gmail.com",
  instagram: { label: "@ihh_highlighted", url: "https://www.instagram.com/ihh_highlighted/", dm: "https://ig.me/m/ihh_highlighted" },
  youtube: { label: "@IHH_HIGHLIGHTED", url: "https://www.youtube.com/@IHH_HIGHLIGHTED" },

  support: {
    title: "Your video is ready",
    text: "Thank you for using ihh_highlighted. I make this tool for free, so please help me a little too. A follow on Instagram and a subscribe on YouTube take a few seconds and keep me going.",
  },
  // ===== THE LOGO (WATERMARK) POP-UPS =====
  // Change only the words between the quotes "...". For a quote inside a text use “ ” or ’, not the plain " sign.
  // title = the big line, text = the words under it, stay = the white button, go = the small button that removes the logo.
  logo: {
    asks: [
      // ----- first pop-up -----
      {
        title: "Remove the watermark?",
        text: "This tool took a lot of time to make. This is completely free and doesnt make me a penny. The watermark is the only thing that helps me advertise this tool to other people. I request that if you are not running a rhyme scheme channel of your own, then please keep the watermark. It will help me in many ways.",
        stay: "Keep the watermark and be a chad",
        go: "Remove it anyways and be a loser",
      },
      // ----- second pop-up (for a third one, copy these lines from { to }, and paste them below) -----
      {
        title: "Really",
        text: "Dawg? you really want to remove the watermark",
        stay: "Nevermind I'll keep the watermark",
        go: "Shut up and remove the watermark",
      },
    ],
    // small messages
    stayed: "Thanks a lot.", // they kept it
    gone: "Sleep with one eye open tonight", // they removed it
    on: " ", // under the switch, logo on
    off: " ", // under the switch, logo off
    back: " ", // they switched it on again
    after: "Your video has no logo on it. I saw that. It is okay, I am not crying. But please follow me on Instagram and subscribe on YouTube at least. It is free for you, and it keeps this tool free for everyone.", // after the export, without the logo
  },
  sharing: {
    title: "Thank you for sharing!",
    text: "It means a lot that you want to send me your project. Please read this first:",
    rules: [
      "I may upload a video made from your project on my YouTube channel, @IHH_HIGHLIGHTED. You will be credited.",
      "No revenue will be shared, if there is any. The songs are copyrighted and belong to their owners.",
    ],
    song: "It is not a must, but it helps me a lot.", // under the song switch
    noSong: "This project has no song. If you have the MP3, please send it too. It is not a must.",
    tooBig: "The song is too big for an email. If you can, send it with a Drive link. It is not a must.",
  },
};

// The small line icons used in the app
const ICON = (() => {
  const i = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + "</svg>";
  return {
    instagram: i('<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r=".6"/>'),
    youtube: i('<rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3z"/>'),
    mail: i('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'),
    send: i('<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>'),
    plus: i('<path d="M12 5v14M5 12h14"/>'),
    file: i('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>'),
    more: i('<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>'),
    back: i('<path d="m15 18-6-6 6-6"/>'),
    next: i('<path d="m9 18 6-6-6-6"/>'),
    play: i('<path d="M7 4.5v15l12-7.5z" class="fill"/>'),
    pause: i('<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" class="fill"/>'),
    full: i('<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>'),
    close: i('<path d="M6 6l12 12M18 6 6 18"/>'),
    music: i('<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>'),
    check: i('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
    alert: i('<path d="M12 7v6"/><circle cx="12" cy="17" r=".7"/><circle cx="12" cy="12" r="9.5"/>'),
    undo: i('<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>'),
    redo: i('<path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13"/>'),
    down: i('<path d="M12 4v11"/><path d="m7 11 5 5 5-5"/><path d="M5 20h14"/>'),
    trash: i('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),
    scissors: i('<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>'),
    palette: i('<circle cx="13.5" cy="6.5" r=".6"/><circle cx="17.5" cy="10.5" r=".6"/><circle cx="8.5" cy="7.5" r=".6"/><circle cx="6.5" cy="12.5" r=".6"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.6-.7 1.6-1.7 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1a1.6 1.6 0 0 1 1.7-1.7h2c3 0 5.5-2.5 5.5-5.6C22 6 17.5 2 12 2Z"/>'),
    motion: i('<rect x="4" y="4" width="16" height="12" rx="2"/><path d="M8 20h8M8 8h8M8 12h5"/>'),
    layout: i('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9h10M7 13h6"/>'),
    photo: i('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="1.6"/><path d="m21 15-4.5-4.5L6 21"/>'),
    dropper: i('<path d="M15 9 6.5 17.5 3 21l.5-4.5L12 6"/><path d="m11.5 5.5 7 7M14.5 8.5l3-3.6a2 2 0 0 1 2.9 2.8L16.5 11"/>'),
    chevron: i('<path d="m6 9 6 6 6-6"/>'),
    copy: i('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>'),
    paste: i('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M12 10v6M9 13h6"/>'),
    spark: i('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.4 2.4M15.6 15.6 18 18M18 6l-2.4 2.4M8.4 15.6 6 18"/>'),
    star: i('<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>'),
    lyrics: i('<path d="M4 6h16M4 12h10M4 18h14"/>'),
    marker: i('<path d="m9 11-6 6v3h9l3-3"/><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"/>'),
    hand: i('<path d="M8 2a2 2 0 0 0-2 2v10.6l-1.2-1.3a2 2 0 0 0-2.9 2.8l3.9 4.2a8 8 0 0 0 5.9 2.5H14a7.5 7.5 0 0 0 7.5-7.5V11a1.8 1.8 0 0 0-3.6 0v-.8a1.9 1.9 0 0 0-3.8 0v-1a2 2 0 0 0-4.1 0V4a2 2 0 0 0-2-2z"/><path d="M10 9.2v2.4M14.1 10.2v1.9M17.9 11v1.6"/>'),
    clock: i('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>'),
    style: i('<path d="M4 7V5h16v2"/><path d="M12 5v14"/><path d="M9 19h6"/>'),
  };
})();
const WORDMARK = '<span class="wm" translate="no">ihh_<b>highlighted</b></span>';
