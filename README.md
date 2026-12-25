<img src="docs/icon.png" alt="" width="96" align="left">

# AIvoid Tube

Avoid AI on YouTube, and Shorts too.

<br clear="left">

![A video page with Shorts removed and two AI-labelled videos blurred](docs/screenshot.png)

A Chrome extension that hides Shorts everywhere on desktop YouTube, and hides or blurs videos that
YouTube itself labels as made with AI.

**It cannot catch every AI video.** It relies on YouTube's own label. In a small test on
24 December 2026, 16 of 30 videos with AI or an AI tool in the title had one. For the rest, block
the channel.

AIvoid Tube is free, open source and independent. YouTube is a trademark of Google LLC, which neither
made nor endorses this extension.

## Install

It is not in the Chrome Web Store yet, so you load it yourself:

1. Download the file ending in `-chrome.zip` from the
   [latest release](https://github.com/T-Berger/aivoid-tube/releases/latest) and unzip it.
2. Move the folder to a place where it can stay. Chrome runs the extension from there.
3. Open `chrome://extensions` and turn on **Developer mode**.
4. Choose **Load unpacked** and select the folder.
5. Reload any YouTube tabs that were already open.

Chrome does not update it for you. To update, replace the files in that folder with the new ones and
click the reload arrow on `chrome://extensions`. Your settings stay.

To build it yourself, run `npm ci` and `npm run build`, then select this project's `dist/` folder in
step 4.

## Use it

- **Hide Shorts** is on from the start. It removes shelves, Shorts mixed into search results, the
  sidebar button and the Shorts tab on channels. Shorts links open in the normal player.
- **Filter videos labelled AI** is off until you turn it on in the popup, which first explains the
  requests it makes. Choose **Blur** to see the reason and a Show button, or **Hide** to remove the
  video. If you allow Shorts, AI-labelled ones are skipped, up to five in a row.
- **Channel rules:** point at a video and use the filter button at its top left to block the
  channel, hide that video or always allow the channel. **Settings and rules** lists every rule
  with an Undo button.

## What to expect

- A video stays visible until YouTube has answered, usually after about a second.
- If YouTube refuses or cannot be reached, checks pause for 15 minutes and videos stay visible.
  The popup says so and offers to try again.
- With the AI filter off, a blocked channel is hidden only where YouTube names the channel on the
  video. Shorts and the list beside a playing video do not name it.
- Playlists and mixes are left alone, and so is the video you are watching.
- The filter button follows the mouse. There is no keyboard way to open it yet.

## How it finds the label

YouTube does not show the label on video cards. For each video on screen, the extension sends the
request YouTube's own watch page makes, without cookies, and reads two fields: the AI badge and the
"How this was made" section. It makes at most three requests at a time and 60 a minute, about 60 KB
each, and remembers the answers.

YouTube's terms restrict automated requests. That is why the AI filter is off until you turn it on,
and why the limits in `src/lib/lookups.ts` are low.

## Build and test

| Command              | What it does                                                            |
| -------------------- | ----------------------------------------------------------------------- |
| `npm run dev`        | Open a development browser that reloads changes                         |
| `npm run test:unit`  | Test label reading, rules and request limits                            |
| `npm run check:all`  | Format, lint, unit tests, packaging and browser tests with sample pages |
| `npm run check:live` | Check the built extension against the real YouTube                      |

Run `check:live` before a release, and whenever something stops being hidden. YouTube changes its
pages often. Most repairs belong in `src/entrypoints/content/style.css` (Shorts),
`src/page/cards.ts` (video cards) or `src/lib/youtube.ts` (the label).

See [PRIVACY.md](PRIVACY.md) for what is stored and sent.

## Report a problem

Open an issue and include a link to the video. Issues are public.

## Licence

[MIT](LICENSE)
