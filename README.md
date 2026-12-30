# Designer’s Cut

A website that turns PDFs into catalogues people can leaf through, and hosts them for your customers. Every customer gets their own login, link, logo and colours. They can place catalogues on their own website, use their own domain, and pay for a plan.

The name, logo, colours and the text of the website can be changed in the admin panel.

## What is in it

- **Flipbooks**: drop in a PDF and share the link. Eight page-turn effects, zoom, search, contents, thumbnails, saved pages, copying text, page sound, background music, full screen, right-to-left reading, 14 languages.
- **On the page**: links, products with an enquiry list, videos, audio, picture galleries and pop-up texts. Videos and sounds can be uploaded.
- **Notes from readers**: they draw on a page or pin a remark to it. You choose whether a note stays on the reader’s device, comes to you, or is open to everyone. In the editor you tick them off one by one.
- **Customers**: own workspace, team, bookshelf, link, domain and brand. You can open any workspace from the panel.
- **Plans**: monthly or yearly, with limits and features you choose. Payments by UPI, bank transfer or Razorpay, with receipts or GST invoices.
- **Sharing**: embed code, QR code, clickable cover for emails, link previews, start and end date, one offline file.
- **Access**: open to everyone, only with the link, with a password, or for people you invite. They open it with a code sent to their email.
- **Numbers**: visits, time per page, clicks, searches, enquiries, and a report link for clients. No cookies.

## Put it online

It needs a web host with PHP 8.1 or newer. Nothing else has to be installed. These steps are for Hostinger.

1. **Create the website** in hPanel, for example for `catalogue.yourdomain.com`. Choose an empty PHP or HTML website.
2. **Connect this repository.** Open the website’s Dashboard, then Advanced, then Git. Choose Connect with GitHub, pick this repository and its branch, and deploy it into `public_html`. The first deployment replaces what is in that folder.
3. **Open `/install` straight away**, for example `https://catalogue.yourdomain.com/install`. Whoever completes this page first owns the website. Enter a name, your email and a password. The built-in database suits most studios. Choose MySQL if you expect hundreds of customers, and create the database in hPanel first.
4. **Sign in at `/admin`** and set up:
   - Brand: your logo and contact details
   - Settings, Email: a mailbox, so that invitations, enquiries and the codes for invited readers arrive
   - Settings, Payments: UPI, bank details or Razorpay
   - Settings, Invoices and GST: your business details
   - Plans: names, prices and limits
   - Website: the text on the home page, terms and privacy

The three sample customers can be removed under Settings, System.

### Where the data is

PDFs, page images, settings and the built-in database are in the folder `designers-cut-data`, beside `public_html` and not inside it. A new deployment does not touch them. Settings, System shows the exact place. To choose another folder, set the environment variable `APP_DATA_DIR`.

## A customer’s own domain

1. The customer opens Brand and enters a domain such as `catalogue.theirbrand.com`. The page shows the DNS record they have to add.
2. You add the same domain to this website as a parked domain in hPanel. Hostinger installs the security certificate by itself, usually within two hours.
3. Open the domain once in a browser. From then on the customer’s links use it.

## Updates

Merge changes into the branch that Hostinger deploys. The database updates itself on the next visit.

The server never runs a build. After changing anything in `resources/`, run `npm run build` and commit `public/assets/build` too.

## Backups

You need two things:

- **The database**: Settings, System, Download the database.
- **The data folder** `designers-cut-data`: include it in your hosting’s backups. It also holds `config.php` with the key for saved passwords. Without that file, the mail and Razorpay passwords have to be entered again.

To restore, put the project and the data folder back in place. Then:

- Built-in database: save the downloaded file as `app.sqlite` in the data folder. Delete `app.sqlite-wal` and `app.sqlite-shm` if they are there.
- MySQL: import the downloaded `.sql` file with phpMyAdmin. It replaces what is in the tables. On a new server, enter the new database details in `config.php` first.

A backup from an older version updates itself on the next visit.

After moving to another address, change it under Settings, General.

## Placing a catalogue on another website

The editor’s Share tab has ready-made code. This is what it does:

```html
<!-- The catalogue in the page -->
<div data-flipbook="https://your-address/brand/catalogue"></div>

<!-- Only the cover. It opens over the page -->
<div data-flipbook="https://your-address/brand/catalogue" data-view="cover"></div>

<!-- Any link or button -->
<a href="https://your-address/brand/catalogue" data-flipbook>Read the catalogue</a>

<script async src="https://your-address/embed.js"></script>
```

Optional: `data-height="640"`, `data-page="3"`, `data-title="Spring catalogue"`. A plain `<iframe>` with `?embed=1` at the end of the link works too, and so does pasting a link into WordPress sites that allow it (oEmbed).

For developers: the `<div>` fires `flipbook` events (`event.detail.flipbook` is `ready` or `page`). To turn pages, send the frame `{ flipbookCommand: 'next' }`, `'prev'`, or `{ flipbookCommand: 'goto', page: 5 }` with `postMessage`.

## Before you rely on it

- **Razorpay** has only been tested with a stand-in. Make one payment with Razorpay’s test keys before you switch to live keys.
- **Reader languages** other than English were translated by machine. Ask a native speaker to look over the ones you use. They are in `app/lang/viewer`.
- **PDFs are converted in the browser** of whoever uploads them. For PDFs with hundreds of pages, use a computer.

## Working on the code

You need Node 20 or newer and PHP.

```sh
npm install
npm run build                                        # after changes in resources/
APP_DATA_DIR=/tmp/cut-data npm run serve             # http://127.0.0.1:8080
npm test                                             # server, about 3 seconds
npm run test:browser                                 # Chromium, about 25 seconds
```

| Folder | What is in it |
| --- | --- |
| `app/` | PHP: requests, database, accounts, plans, statistics |
| `views/` | The public pages |
| `resources/viewer` | The flipbook |
| `resources/admin` | The admin panel |
| `resources/site` | Scripts and styles of the public pages, and `embed.js` |
| `resources/samples` | The three sample catalogues |
| `public/` | The web root, with the built files |
| `tests/` | Tests |

The tests can also run against a real web server and MySQL. `tests/lib.mjs` explains the settings.

Licences of the open-source parts are in `public/assets/LICENSES.txt`.
