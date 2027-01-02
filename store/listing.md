# %NAME% in the Chrome Web Store

The fields of the developer dashboard, in its order. Name, short description and icon come from the extension itself.

## Store listing

**Category:** Workflow & Planning
**Language:** English (United States)

**Description**

```
Turn the sites you love into collectible cards.

Bookmarks are easy to save and easy to forget. %NAME% makes something you will want to come back to: the open page moves back, its layout regroups and becomes a card in enamel, watercolor, glass, foil, embroidery or another of fourteen designs. Every card grows out of the layout and colors of its own page.

MAKE A CARD
• Open a site and press the icon, or use a shortcut
• Shuffle the design until it feels right, or edit every detail by hand
• Turn the card over and leave yourself a note

KEEP A COLLECTION
• All your cards on one page, with search and views by site and month
• Drag one card onto another to make a pack
• Pin what you want to see first
• Copy a card as a picture
• Deleted cards wait 30 days in Recently deleted

BRING YOUR BOOKMARKS
• Pick bookmark folders and get a pack of cards from each
• Match the cards to their real sites with one more press
• Your bookmarks are never changed

YOURS
• No account, no ads, no analytics
• The collection stays on your device and can be saved to a file
• Cloud sync through Chrome Sync is optional and off until you turn it on

A collection holds up to 450 cards. %NAME% needs WebGL 2, which Chrome turns on by default on most computers.
```

**Pictures** (`store/images`): five screenshots in the order of their numbers, `promo-440x280.png` as the small promo tile, `marquee-1400x560.png` as the marquee.

## Privacy

**Single purpose**

```
%NAME% saves web pages the user chooses as visual cards and keeps them in a personal collection, in place of bookmarks.
```

**Permission justifications**

| Permission | Text |
|---|---|
| `activeTab` | Reads the layout and colors of the open page and takes a picture of its visible part, only after the user presses the icon's button or a shortcut, to make a card from that page. |
| `scripting` | Runs the packaged scripts that read the layout of the page and show the card over it, after the user asks for a card. |
| `contextMenus` | Adds "Open collection" to the menu of the extension's icon. |
| `storage` | Keeps the sync setting on the device and, if the user turns on Cloud sync, stores the compressed collection in chrome.storage.sync. |
| `alarms` | Retries Cloud sync a few minutes after a failed attempt. Used only when the user has turned sync on. |
| `unlimitedStorage` | The collection keeps the pictures of up to 450 cards on the device, which must not be evicted when space is low. |
| `bookmarks` (optional) | Asked for only when the user presses "Import bookmarks". Reads folders and addresses to make cards from the chosen folders. Bookmarks are never changed. |
| `favicon` (optional) | Asked for together with bookmarks, to show the icons of sites on the cards from the browser's own cache. |
| Host permission, all sites (optional) | Asked for only when the user presses the button that matches imported cards to their sites. The pages of those cards are opened in a small window to read their layout and colors and to call captureVisibleTab, which needs this access outside a user gesture. The sites are any the user has bookmarked, so they can't be listed in advance. The access is given back when the work ends or is stopped. |

**Remote code:** No, I am not using remote code. All JavaScript and the Brotli WebAssembly module are in the package.

**Data usage**, what to tick:

- Web history: the addresses and titles of pages the user saves
- Website content: the layout and colors of those pages
- Personal communications, location, financial, health, authentication data, user activity: no
- All three certifications: yes. Data is not sold, not used for unrelated purposes, not used for credit or lending.

**Privacy policy:** the public address of `privacy.html`.

## Test instructions for the reviewer

```
No account is needed.
1. Open any https page, for example https://en.wikipedia.org/wiki/Origami, press the icon and choose "Make a card". Press "Okay, save it".
2. Press the icon and choose "Open collection" to see the card. Press the card to open it, and press "Back" under it to turn it over.
3. Optional permissions: in the collection open "..." and choose "Import bookmarks". The access to sites is asked for only after that, when cards are matched to their sites.
4. Cloud sync is in the same menu and is off by default.
```

## First release

1. Register the developer account. Its email can't be changed later, so a separate one is better. The two-step verification of the Google account has to be on.
2. Turn on GitHub Pages with "GitHub Actions" as the source. The workflow `pages.yml` publishes the policy there.
3. `bun run build`, then pack `.output/chrome-mv3` with `bunx wxt zip`.
4. Upload it, fill in the fields above, choose the visibility "Private" with your testers first. The extension then has the permanent id that Chrome Sync needs.
5. Check on two computers: a card made on one comes to the other, a note, a deletion.
6. Change the visibility to "Public" and send it for review again.
