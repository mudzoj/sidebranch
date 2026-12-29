# Sidebranch privacy policy

**Draft. Not yet published. Add the publication date here before it is.**

Sidebranch is an unofficial browser extension for claude.ai. It is not made or
endorsed by Anthropic. It has no server, no accounts, no analytics and no
advertising. Its developer never receives your data.

## What it reads

On claude.ai, in the chat you have open, Sidebranch reads:

- the text you highlight
- the text of the chat's messages, as far as they have loaded
- the questions you type into its card

It does this to answer your question about the highlighted text, and for
nothing else. It doesn't read other websites, or use your Claude password,
login or session.

## What is sent, and to whom

**If you choose "Open in new chat":** your question, the highlighted text and
the chat's text are typed into the message box of a new claude.ai tab. Nothing
is submitted until you press send. Claude may upload a long draft as an
attachment before then.

**If you add an Anthropic API key and ask in the card:** your question, the
highlighted text, the chat's text and that thread's earlier questions and
answers are sent to Anthropic's API over an encrypted connection. Your key is
sent with them to identify your account, and once when you save it, to check
that it works.

Anthropic handles what it receives under its own terms and privacy policy.
Nothing is sent to anyone else.

## What is kept in your browser

- **Your API key and choice of model**, until you remove or change them.
- **Your side threads**: the highlighted text, your questions, the answers,
  anything typed but not sent, and a copy of the chat's text from when the
  thread started. They are kept until you delete them.
- **A draft on its way to a new chat**, held in memory only until the new tab
  collects it, or at the latest until the browser closes.

These are kept in the extension's own storage, which websites can't read. They
aren't synced. **They aren't encrypted by Sidebranch**, so someone with access
to your computer account could read them. Use a separate API key with a spending
limit.

## Deleting it

- One thread: open "Side threads" in the chat and choose Delete.
- All threads: choose "Delete all side threads" in Sidebranch's settings.
- Your key: choose "Remove key" in settings.
- Everything: remove the extension from Chrome.

This doesn't delete anything Anthropic has already received.

## Limited use

Sidebranch's use of information received from Chrome APIs complies with the
[Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use),
including the Limited Use requirements. Your data is not sold, not used for
advertising or credit decisions, and not read by the developer.

## Changes and questions

Changes to this policy will be published on this page with a new date. Ask
questions at <https://github.com/mudzoj/sidebranch/issues>. Issues are public,
so don't include chat text or your API key.
