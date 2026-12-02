# Screen-reader walkthrough: the demo path (VoiceOver and TalkBack)

A script for a **person** to run by hand. CI runs axe on the key pages and the six desks (`scripts/a11y-axe.mjs`), but it cannot hear what a screen reader says. This walkthrough checks that.

Rules for this run:

- Use the production website in Safari (iPhone) and Chrome (Android), or a store build Kyle approved. Do not use a hosted preview link.
- Use demo or QA accounts only (reviewer parent / reviewer daycare). **Do not** type real passwords on an emulator, do not tap **Check in**, and do not sign out on a shared emulator.
- Do not send a real tour request, message, bill, or payment to a real centre. Stop at the screen before Send / Pay and listen to it.
- Run once in **English** and once in **French** (`/fr`).
- Write each step as Pass / Fail with what was spoken, in the log at the end.

## 0. Set up (5 minutes)

**iPhone, VoiceOver**

1. Settings → Accessibility → VoiceOver → On. (Or triple-click the side button if Accessibility Shortcut is set.)
2. Settings → Accessibility → Motion → **Reduce Motion: On** for the second pass.
3. Gestures: swipe right = next item, swipe left = previous, double-tap = activate, two-finger swipe up = read all, rotor = twist two fingers (pick **Headings**, **Links**, **Form controls**, **Landmarks**).

**Android, TalkBack**

1. Settings → Accessibility → TalkBack → On.
2. Settings → Accessibility → **Remove animations: On** for the second pass.
3. Gestures: swipe right = next, swipe left = previous, double-tap = activate, swipe down then right = reading controls (pick **Headings**, **Links**, **Controls**).

Set the phone text size to the largest standard size once during the run (step 9).

## 1. Home (guest)

Open `https://www.kidease.ca/`.

| # | Do | Expect to hear | Pass if |
| --- | --- | --- | --- |
| 1.1 | Page loads | Page title with "KidEase" | Title is spoken, not a URL |
| 1.2 | Swipe right from the top | Skip link (if on), the KidEase logo with a name, then the header controls | Every control has a name. No "button" with no label. No "image" with a file name |
| 1.3 | Cookie banner appears | "Cookies and analytics", the body text, "Essential only", "Allow" | Both buttons are reachable and named. Focus does not jump behind the banner |
| 1.4 | Double-tap **Essential only** | Banner closes | Focus lands on the page, not lost at the top of a blank area |
| 1.5 | Rotor / reading controls → Headings | One main heading that says what KidEase is | There is exactly one level-1 heading |
| 1.6 | Find the search pill | "Search" or the search label, as a button | Name says what it does |

## 2. Search

| # | Do | Expect to hear | Pass if |
| --- | --- | --- | --- |
| 2.1 | Activate the search pill | The search panel opens; focus moves into it; its title is read | Focus is inside the panel. Swiping does not reach the page behind it |
| 2.2 | Location field | "Location" (or "Where"), text field | Field has a spoken label, not only placeholder text |
| 2.3 | Child age, start date, schedule | Each control has a name and its current value | Values are read ("Toddler", a date), not only "button" |
| 2.4 | Submit the search | Results load | A short status is spoken (for example the number of results) or the results heading is announced |
| 2.5 | Swipe through two result cards | Centre name, city, distance, then the open link | No duplicate reading of the same card. Photos have real alt text or are skipped as decoration |
| 2.6 | Close the panel (Escape on keyboard, or the close button) | Close button is named "Close" | Focus returns to the search pill |

## 3. Listing page

Open the first result.

| # | Do | Expect to hear | Pass if |
| --- | --- | --- | --- |
| 3.1 | Page loads | Centre name as the main heading | Heading level 1 |
| 3.2 | Headings rotor | Sections: about, hours, fees, location | Order matches the screen |
| 3.3 | Fee lines | The fee and its source / as-of date, or "Ask the centre" | No invented number is read |
| 3.4 | Map | The map is named, or skipped with a text address nearby | The map does not trap focus |
| 3.5 | The one primary button (Request a tour or Contact) | A clear name | One primary action, named in plain words |

## 4. Sign in (parent demo account)

| # | Do | Expect to hear | Pass if |
| --- | --- | --- | --- |
| 4.1 | Open Sign in | Email field with its label | Label is spoken |
| 4.2 | Submit with the email empty | An error | The error is **announced** without moving your finger, and it says how to fix it |
| 4.3 | Enter the demo email and continue | The code step | The code field says it is a one-time code |
| 4.4 | Wrong code (type 000000) | An error is announced | Announced once, in the current language |

Use the demo account Kyle provides. Do not read the code or password aloud into a recording.

## 5. Parent desk

| # | Do | Expect to hear | Pass if |
| --- | --- | --- | --- |
| 5.1 | Desk loads | Page heading, then the desk content | The current tab in the bottom bar is announced as **selected** |
| 5.2 | Swipe to the bottom bar | Five tabs, each named | Each tab says its name and position ("tab, 2 of 5") or "selected" |
| 5.3 | Desk switcher and bell in the header | Named buttons ("Switch desk", "Notifications, 2 new") | Count of new items is spoken |
| 5.4 | Menu button (top right) | "Menu", button | Opens the Menu page; Back returns focus to the button |
| 5.5 | Saved centre / child card | Name and status | No unlabeled icon buttons |

## 6. Request a tour (stop before Send)

| # | Do | Expect to hear | Pass if |
| --- | --- | --- | --- |
| 6.1 | Open Request a tour | Dialog or sheet title | Focus moves into it; background is not reachable |
| 6.2 | Each field | Label + required state | "Required" is spoken for required fields |
| 6.3 | Leave a required field empty and press Send | Error is announced | Focus moves to, or the reader announces, the first error |
| 6.4 | Fill the fields | Values are read back | Date picker is usable by swipe and double-tap |
| 6.5 | **Do not** send. Close | Close is named | Focus returns to the Request a tour button |

## 7. Inbox

| # | Do | Expect to hear | Pass if |
| --- | --- | --- | --- |
| 7.1 | Open Inbox | Heading, list of threads | Each thread reads the other party, last message, time, unread state |
| 7.2 | Open a thread | Messages in order | Sender and time for each message. The message box has a label |
| 7.3 | Toast after an action (for example Save) | The toast text | Toast is announced once (polite), and does not steal focus |

## 8. Daycare desk (daycare demo account)

Sign in with the daycare demo account in a fresh browser.

| # | Do | Expect to hear | Pass if |
| --- | --- | --- | --- |
| 8.1 | Today screen | Arrivals, tours today, waiting requests, each with a heading | One next-step button, named in plain words |
| 8.2 | Open spots | Each age group, its count, and the edit control | Steppers say the current value and what they change |
| 8.3 | A request card | Parent, child age, what they asked for, Approve / Decline | Approve and Decline are separate, named buttons. Do not press them for a real family |
| 8.4 | Billing (look only) | Owed / set aside / sent | Status is spoken in words, not colour only |

## 9. Large text, reduced motion, rotation

| # | Do | Pass if |
| --- | --- | --- |
| 9.1 | Largest standard text size; reload Home, Search, Parent desk, Today | No text is cut off or overlaps; French still fits |
| 9.2 | Reduce Motion / Remove animations on; open the search panel and a sheet | No sliding or zoom animation; content still appears |
| 9.3 | Rotate the phone to landscape on Search | Reader focus stays where it was |

## 10. Language

| # | Do | Pass if |
| --- | --- | --- |
| 10.1 | Repeat steps 1, 2, 4, 5 on `/fr` | The reader switches to a French voice (page `lang` is `fr-CA`) and every label is French |
| 10.2 | Change language in the Menu | The change is announced; focus is not lost |

## Log

| Date | Tester | Device / OS | Reader | Language | Steps failed | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| | | | | | | |

File each failure with the step number, what was spoken, and what should have been spoken. Attach a screen recording only if it shows no personal data.
