/** English strings. Other languages arrive with the page from app/lang/viewer. */
const en = {
  search: 'Search', searchHint: 'Find a word, product or code', noResults: 'Nothing found for “{q}”', results: '{n} matches', oneResult: '1 match', searching: 'Reading the pages…',
  contents: 'Contents', pages: 'Pages', page: 'Page {n}', pageOf: 'Page {n} of {total}', goTo: 'Go to page', next: 'Next page', prev: 'Previous page', first: 'First page', last: 'Last page',
  zoomIn: 'Zoom in', zoomOut: 'Zoom out', fit: 'Fit to screen', share: 'Share', shareVia: 'Share…', copyLink: 'Copy link', copied: 'Copied', startAt: 'Open at page {n}', embed: 'Embed code', copyEmbed: 'Copy embed code', qr: 'QR code', saveQr: 'Save QR code', email: 'Email',
  download: 'Download PDF', print: 'Print', printThis: 'Pages on screen', printAll: 'All {n} pages', preparing: 'Preparing pages…', fullscreen: 'Full screen', exitFullscreen: 'Exit full screen', soundOn: 'Sound on', soundOff: 'Sound off', play: 'Turn pages automatically', pause: 'Stop turning pages', close: 'Close', menu: 'More', shortcuts: 'Keyboard shortcuts',
  list: 'Enquiry list', listEmpty: 'Your list is empty. Tap a product marker on any page and add it here.', addToList: 'Add to enquiry list', inList: 'In your enquiry list', added: 'Added to your enquiry list', remove: 'Remove', qty: 'Quantity', askWhatsApp: 'Ask on WhatsApp', sendWhatsApp: 'Send on WhatsApp', sendEmail: 'Send by email', sendRequest: 'Send request', yourDetails: 'Your details', note: 'Anything to add?', backToList: 'Back to list', onRequest: 'Price on request', code: 'Code', view: 'View details', onPage: 'On page {n}',
  waHello: 'Hello {brand}, I am interested in this from “{title}”:', waHelloMany: 'Hello {brand}, I am interested in these from “{title}”:',
  name: 'Name', phone: 'Phone', company: 'Company', message: 'Message', city: 'City', send: 'Send', sending: 'Sending…', sent: 'Sent. Thank you.', continue: 'Continue reading', skip: 'Not now', optional: 'optional', required: 'Please fill this in', badEmail: 'Check the email address', badPhone: 'Check the phone number', failed: 'That did not go through. Check your connection and try again.',
  gateTitle: 'Keep reading', gateText: 'Tell us where to send updates and the rest of the pages open straight away.',
  save: 'Save this page', unsave: 'Remove from saved pages', savedPages: 'Saved pages', pageSaved: 'Page saved', selectText: 'Select text', selectHint: 'Drag over the words you want to copy', copy: 'Copy',
  notes: 'Notes', pen: 'Pen', marker: 'Highlighter', arrow: 'Arrow', circle: 'Circle', comment: 'Comment', eraser: 'Eraser', undo: 'Undo', done: 'Done', colour: 'Colour {n}', writeNote: 'Write a note for this page', yourNote: 'Your note', saveNote: 'Save', cancel: 'Cancel', edit: 'Edit', drawing: 'Drawing',
  noNotes: 'No notes yet. Choose a tool and mark something on the page.', hideNotes: 'Hide notes', showNotes: 'Show notes', notesPrivate: 'Only you can see these notes. They stay in this browser.', notesStudio: '{brand} can see what you draw and write here.', notesShared: 'Everyone who opens this can see your notes.', yourName: 'Your name', start: 'Start',
  codeText: 'Enter your email address. If you are on the list, we will send you a code.', sendCode: 'Send code', codeSent: 'If {email} is on the list, a code is on its way. It can take a minute.', enterCode: 'Code from the email', wrongCode: 'That code is not right or has expired.', otherEmail: 'Use another address',
  password: 'Password', passTitle: 'This catalogue is private', passText: 'Enter the password you were given to open it.', unlock: 'Open', wrongPass: 'That password is not right. Try again.', tooMany: 'Too many tries. Wait a minute and try again.',
  openLink: 'Open link', call: 'Call', writeMail: 'Send email', playVideo: 'Play video', playAudio: 'Play audio', openGallery: 'Open gallery', badPage: 'This page could not be loaded. Tap to try again.', offline: 'You are offline'
};
export function translator(strings) {
  const t = { ...en, ...(strings || {}) };
  return (k, v) => { let s = t[k] ?? k; if (v) for (const [a, b] of Object.entries(v)) s = s.replaceAll('{' + a + '}', b); return s; };
}
export const enStrings = en;
