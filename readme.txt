Rish's Little Gallery
=====================
Files:
  index.html  - the page content (text, headings, sections)
  style.css   - colors, fonts, layout (colors are the --variables at the top)
  script.js   - gallery, video memories, music player, message letter
  gallery-data.js - list of the built-in photos and videos (edit captions/categories here)
  gallery/    - photos/ and videos/ that ship with the site

How to use:
  Double-click index.html to open it in your browser (needs internet once for the Google Fonts).
  The photos and videos in the gallery/ folder show up for everyone.
  Anything you add with the buttons (photos, videos, songs, the message) is saved in YOUR
  browser (IndexedDB), so it only shows on the device/browser where you added it.
  Keep the gallery/ folder in the same folder as index.html.

Easy edits:
  - Title / subtitle: index.html (look for "Rish's Little Gallery")
  - Colors: style.css, the :root block at the very top
  - Categories: script.js, the CATS list near the top
  - Number of empty photo slots: script.js, MIN_SLOTS
  - Add more built-in pictures: put the file in gallery/photos and add a line in gallery-data.js
  - Deleting a built-in photo/video only hides it on this browser; the file stays in the folder.
  - Songs: put .mp3 files in gallery/music and list them in gallery-data.js (name + a memory note).
    The 🔀 button is ON by default, so play picks a random song each time; tap it to play in order.
    The 💭 button next to a song lets you write the memory that shows while it plays.
