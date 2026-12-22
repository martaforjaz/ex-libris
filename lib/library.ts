import {baseBooks, baseCovers, references} from "./catalog"

// JSON embedded in the page must never be able to close its own script element.
function embeddedJson(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}

export function libraryPage(editable: boolean) {
  const catalog = editable
    ? embeddedJson({ books: baseBooks, covers: baseCovers })
    : '__COLLECTION__'

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>My library · Ex Libris</title>
  <meta name="description" content="Browse your books by title or author, explore the shelves, and keep track of what you read.">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Ex Libris">
  <meta property="og:title" content="My library · Ex Libris">
  <meta name="theme-color" content="#103d36">
  <meta name="apple-mobile-web-app-title" content="Ex Libris">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="mobile-web-app-capable" content="yes">
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="stylesheet" href="/shortcuts.css">
  <script src="/shortcuts.js" defer></script>
  <link rel="icon" href="/icon.svg">
  <meta name="robots" content="noindex,nofollow">
  <link rel="stylesheet" href="/library.css">
  <script src="/authors.js"></script>
  ${editable ? '<link rel="stylesheet" href="/restore/ui.css"><script src="/restore/add.js"></script><script src="/recognize.js"></script><script src="/identify.js?v=13"></script><script src="/isbn.js?v=13"></script><link rel="stylesheet" href="/lookup.css?v=13"><script src="/lookup.js?v=13"></script>' : ''}
</head>
<body>
  <header>
    <div class="wrap">
      <button id="brand" aria-label="Ex Libris, return to shelves">
        <img src="/icon.svg" alt="">
        <span><small>EX LIBRIS</small>My library</span>
      </button>
      <label class="search"><svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/></svg><input type="search" id="q" aria-label="Search by title or author" placeholder="Search by title or author" autocomplete="off"><button hidden id="clear" aria-label="Clear search"></button></label>
      ${editable ? '<button id="add" disabled><svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></svg>Add book</button>' : '__ACCOUNT__'}
    </div>
  </header>
  <main class="wrap">
    ${editable ? '<button id="sync" aria-live="polite" title="Sync library">Syncing…</button>' : '__NOTICE__'}
    <div class="tools">
    <div class="tabs"><button id="books">Books <span id="num"></span></button><button id="authors">Authors <span id="numA"></span></button></div>
    <div class="options">
    <label class="choose"><svg viewBox="0 0 24 24"><path d="M3 7h6m4 0h8M3 17h11m4 0h3"/><circle cx="11" cy="7" r="2"/><circle cx="16" cy="17" r="2"/></svg><select id="filter" aria-label="Filter books"><option value="all">All books</option><option value="0">Unread</option><option value="2">Reading</option><option value="1">Read</option></select><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></label>
    <div class="views"><button id="shelves"><svg viewBox="0 0 24 24"><path d="M3 4h4v16H3zM8 2h4v18H8zM14 5l4-1 4 15-4 1z"/></svg>Shelves</button><button id="gallery"><svg viewBox="0 0 24 24"><path d="M3 3h7v8H3zM14 3h7v8h-7zM3 15h7v6H3zM14 15h7v6h-7z"/></svg>Covers</button><button id="list"><svg viewBox="0 0 24 24"><path d="M8 5h13M8 12h13M8 19h13M3 5h.1M3 12h.1M3 19h.1" stroke-width="2.3"/></svg>List</button></div>
    </div></div>
    <nav class="alpha" aria-label="Alphabetical index"></nav>
    <div id="match" aria-live="polite" hidden></div><div class="labels"><button id="titleSort"></button><button id="authorSort"></button><span>Status</span></div>
    <div id="results"></div><div class="pager"></div>
    ${editable ? '<footer>__SIGN_OUT__<button id="backup"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h14v18l-7-5-7 5Z"/></svg>My reading</button><span id="notice" role="alert"></span></footer>' : ''}
  </main>
  <div id="undo" role="status" hidden></div>
  <dialog aria-labelledby="name"><div class="head"><h2 id="name"></h2><button id="close" aria-label="Close"></button></div><div id="works"></div></dialog>
  <script type="application/json" id="collection">${catalog}</script>
  <script type="application/json" id="references">${embeddedJson(references)}</script>
  <script src="/library.js"></script>
  ${editable ? '<script src="/editor.js"></script>' : ''}
</body>
</html>`
}

export const html = libraryPage(true)
