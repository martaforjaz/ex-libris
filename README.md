# Ex Libris

**A personal bookshelf for the books you own.** Find a title by any of its authors, photograph a new purchase, or pick up where you left off. Browse the spines, switch to covers or scan a compact list.

![Illustration of the demo shelf with Charles Dickens highlighted](docs/bookshelf.svg)

[Browse the illustrated catalog](docs/catalog.md) · [How book recognition works](docs/recognition.md) · [Back up and restore](#back-up-and-restore)

## Try it locally

Use Node.js 24 with npm. Run these commands from a terminal.

```sh
git clone https://github.com/martaforjaz/ex-libris.git
cd ex-libris
npm run install:ci
npm run build
npm run db:local
npm run dev
```

Open [your local library](http://127.0.0.1:5173/library). Run the database setup once on a new installation. On later visits, run `npm run dev` and use the address printed in the terminal. The local database and uploaded covers live under `.wrangler/state`.

The demo includes **24 classics by 16 authors** with original illustrated covers. To start with empty shelves, set `includeDemo` to `false` in [lib/catalog.ts](lib/catalog.ts) before creating your collection. Keep that setting consistent when restoring a backup.

## Add your first book

1. Select **Add book**. Photograph the front cover with all four corners visible, or choose an image. The app finds the edges, straightens the cover and suggests a title and author.
2. Check the suggestions. For a difficult cover, open **Find by ISBN or title**. Scan the barcode on the back or type the ISBN. The front cover stays in place.
3. Use **+ Add author** for any missing names. Select **Save book** to add the book as unread.

A book with several authors appears once on the main shelf. The author index finds it under each surname. Changing its reading status in one view updates the same record everywhere. Switch off **Motion** for a still shelf.

## Back up and restore

Use **My reading → Save backup** to export a JSON file. It includes added covers and reading states. Keep it private. **Import backup** is available in the same panel.

To check an export from the command line, place it at `backup/library.json` inside the project. The directory is excluded from Git. Run the restore command in a second terminal while a fresh local server with the same seed catalog is running.

| Command | Purpose |
| --- | --- |
| `npm run catalog:verify` | Validate the export or check the demo if there is no export. |
| `npm run catalog:index` | Write a local illustrated index to `backup/catalog.md` when an export is present. Otherwise rebuild the demo index in `docs/`. |
| `npm run catalog:restore` | Replay the export on the local server. The script checks existing records and stops on conflicts. |
| `npm run catalog:art` | Regenerate the illustrated covers and the small grids used to recognize familiar covers. |
| `npm test` | Test barcode decoding, metadata lookup and cover identification without live network calls. |

## Hosting and privacy

The app uses TypeScript, Vinext and a Cloudflare Worker. It needs a D1 database bound as `DB` and an R2 bucket bound as `BUCKET`. The included setup uses local resources. To sync between devices, point them at the same hosted instance. Static hosting alone cannot save changes.

- The development server gives editing access on the loopback address. Keep it local.
- A hosted instance serves a **readable catalog by default**, including reading states. Put it behind an access gateway for a private library.
- Leaving `LIBRARY_LINK_KEY` unset disables open editing outside development. Setting it to a secret enables editing for **any visitor** who opens the library. The secret signs cookies and does not act as a user password.
- For named editors, use a trusted identity gateway that strips incoming identity headers and supplies the verified headers expected by [the authentication adapter](app/chatgpt-auth.ts). Configure `LIBRARY_EDITORS` with the allowed email addresses and enable `LIBRARY_TRUST_AUTH_HEADERS` only behind that gateway. Adapt sign-in routes for your provider.
- Keep secrets, personal exports and photos out of version control. A hosted library stores the selected cover when you save. The [recognition guide](docs/recognition.md) explains what optional searches send to external catalogs.

## Project map

| Directory | Contents |
| --- | --- |
| [app](app) | Page handlers and APIs for updates, uploaded covers and book searches |
| [lib](lib) | Catalog, access rules, page template and bibliographic lookup |
| [public](public) | Shelf controls, recognition, icons and browser-side image processing |
| [db](db) and [drizzle](drizzle) | Database schema and initial migration |
| [scripts](scripts) | Installation, build, demo art, validation and recovery |
| [tests](tests) | Synthetic barcode fixtures, catalog responses and recognition cases |

The cover processor builds on [Book Cover Restorer](https://github.com/martaforjaz/book-cover-restorer). Third-party notices include the [cover processor](public/restore/LICENSE), [OCR engine and English model](public/ocr-license.txt), [UI styles](vendor/shadcn-tailwind-4.13.0.LICENSE.md) and [Sites plugin](scripts/vite/sites-vite-plugin.LICENSE).
