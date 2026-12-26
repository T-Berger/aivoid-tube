# AI-Voided Tube privacy and permissions

Updated 26 December 2026

**Check the name in Chrome’s extension settings.** Several builds use version 0.1.0.
The [earlier GitHub release](https://github.com/T-Berger/aivoid-tube/releases/tag/v0.1.0)
is called **AIvoid Tube**. The rest of this page describes the full **AI-Voided Tube**
build, which has an Off, Blur and Hide control. The separate title-phrase filter is outside
the scope of this policy.

## If you use AIvoid Tube

The earlier release also checks video IDs with YouTube and stores settings, rules and recent
results locally. Its lookups omit cookies but use browser defaults for redirects and referrers,
so requests can follow redirects and may include information about the referring page.
If you allowed incognito access, video IDs and lookup results from those tabs could be saved in
the same profile. To remove saved checks, turn off automatic checks and open **Settings and rules**
directly from the popup, then choose **Clear remembered videos**. Reload or close open YouTube
tabs to clear results held in memory.

## AI-Voided Tube

AI-Voided Tube filters what appears on desktop YouTube. The extension has no account system,
analytics, advertising or developer-operated server.

## Page access and network requests

The content script runs only in the top-level page at `https://www.youtube.com/*`. It reads video
and channel links, titles, bylines and page metadata to hide Shorts, apply your rules and show
counts. YouTube can observe changes to the page, including which cards are hidden or blurred.

The extension uses pointer position, focus, scrolling, clicks and the Escape key locally to show
and dismiss video controls, apply your choices and handle Shorts links. It does not record or
send a log of these interactions. Choosing a rule can save the video or channel you selected.
Channel names and handles can identify individual creators. Some actions also make the YouTube
requests described below.

With **Hide Shorts** on, a Shorts video opens in the regular player using its video ID.
Extra link parameters are dropped. A Shorts address without a video ID goes to Home.
With Shorts visible, the Shorts player can advance automatically past filtered videos,
including in Blur mode. After five consecutive skips it stops skipping until you choose
**Keep skipping** or leave the Shorts player. These player actions and page navigations
use your normal YouTube session.

- Hiding Shorts cards or individual video cards requires no extra lookup.
- **Block channel** and **Always allow channel** can send the selected video ID to YouTube to
  identify its creators, even when automatic AI checks are off.
- The **AI-labelled videos** setting is off by default. If you turn it on, AI-Voided Tube automatically
  checks visible videos and playing Shorts. These include recommendations you never play.
- **Hide affiliate videos** and **Hide paid promotions** are optional and off by default.
  If your popup has these switches, enabling either one also checks visible videos and playing
  Shorts, even when AI filtering is off. The extension looks for commission and sponsorship
  disclosures in the video's badges and description. It uses the same lookup as the AI filter.
  Older results without disclosure information may need a new lookup.

To stop automatic checks, choose **Off** for AI-labelled videos and turn off both disclosure
switches if present. **Hide Shorts** can stay on.

These checks send the video ID and YouTube web client information (version and fixed English/US
locale) to YouTube’s internal watch endpoint over HTTPS. They omit cookies and the referring
page URL and reject redirects. With automatic checks off, channel rules can still use
previously saved results and information visible on the page.
YouTube still receives your IP address and normal network information and may be able to associate
requests with you. See [Google’s privacy policy](https://policies.google.com/privacy).
The extension sends no data to the developer or other services.

## What stays in Chrome

The `storage` permission saves the following in the local browser profile, without Chrome Sync.

- Your settings, whether you acknowledged the AI and disclosure notices, and times for pausing requests and
  cleaning up saved results.
- Your channel rules (ID, name and handle) and hidden videos (ID and title). Remove individual
  rules in **Rules**. Use **Undo** to restore the most recently removed rule.
- Checked video IDs, labels, channel details and lookup times. If either disclosure switch is on,
  this includes whether each type of disclosure matched. The extension does not save descriptions.
  A new page reuses saved results for 7 days without an AI label or 30 days with one.
  Cleanup runs on a YouTube page load at most once a day. It discards expired results and
  keeps up to 5,000 of the newest valid entries. More entries
  can accumulate between cleanups, and expired entries can remain on disk until the next cleanup.

Use **Rules → Settings and rules → Clear remembered videos** to delete saved checks. This leaves your
rules intact. Open tabs can retain results in memory until you reload or close them. Turn off all
three automatic filters before clearing to prevent new checks. If you allow incognito use, new
lookup results from incognito tabs are not saved to disk. Explicit rule and setting changes
still affect your profile.

Removing AI-Voided Tube deletes its Chrome extension storage. It does not erase browser history
or data YouTube may retain.

## Limited Use

AI-Voided Tube’s use of the information described here follows the
[Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use),
including the Limited Use requirements. The extension uses this data only to filter videos and
manage your choices. The developer does not sell it, use it for advertising or read it.

## Privacy questions

For general questions, use the [project issue tracker](https://github.com/T-Berger/aivoid-tube/issues).
Issues are public. Keep personal details, private links, viewing history and credentials out of reports.
