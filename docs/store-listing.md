# Chrome Web Store listing

**Draft. Nothing here has been submitted.** Rules checked 2026-12-28.

## Settle first

1. **Using the name "Claude".** Anthropic's
   [Consumer Terms](https://www.anthropic.com/legal/consumer-terms) (section 12)
   and [trademark guidelines](https://www.anthropic.com/legal/trademark-guidelines)
   ask for written permission before its names are used for other products. They
   don't say whether plainly describing what an extension works with is allowed.
   Ask marketing@anthropic.com before submitting. The product name leaves
   "Claude" out either way.
2. **Automated access.** The same terms restrict it, and don't mention
   extensions. Mention in the same email that Sidebranch reads the open chat and
   types a draft that the user sends.
3. **Encryption.** Chrome's
   [user data FAQ](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)
   asks for user data to be encrypted at rest. Sidebranch stores the key and
   threads unencrypted and says so. Decide whether to change that first.
4. **Where the privacy policy lives.** It needs a public address, and the
   Limited Use statement must be on your homepage or one click from it.

## Listing

**Name:** Sidebranch

**Summary:** Unofficial extension for claude.ai: highlight part of a reply and ask about it beside the text.

**Description:**

> Ask about any part of a Claude reply without derailing your chat.
>
> Highlight some text, click Ask, and type your question. Your main chat stays
> exactly as it was.
>
> TWO WAYS TO ASK
> • In a new chat: your question, the highlighted text and the conversation so
> far are typed in for you. Check it and press send. No setup needed.
> • Right beside the text: add your own Anthropic API key and answers appear in
> a small card on the page. API use is billed to your key by Anthropic.
>
> WITH AN API KEY
> • Ask follow-ups in the same card.
> • Text you've asked about stays highlighted. Click it to reopen the thread.
> • Threads are still there after a reload.
>
> YOUR DATA
> • Sidebranch has no server, no account and no tracking.
> • When you ask, your question, the highlighted text and the chat's text go to
> Claude: to a new chat, or to Anthropic's API if you use a key.
> • Your key and threads are stored in your browser, unencrypted. Delete them at
> any time.
>
> GOOD TO KNOW
> • Text only: images and uploaded files aren't included.
> • Only messages that have loaded are included, and the card says how many.
> • For desktop Chrome.
>
> Unofficial. Not made, endorsed or supported by Anthropic. Claude is a
> trademark of Anthropic.

## Privacy tab

**Single purpose:** Lets the user ask a question about text they highlight in a
claude.ai reply, using that chat as context.

| Permission | Justification |
|---|---|
| `storage` | Keeps the user's API key, choice of model and side threads in their browser, and passes a draft to the new tab it was made for. |
| `unlimitedStorage` | Each thread keeps a copy of the chat's text, so long chats could exceed the 10 MB limit and new threads would fail to save. |
| `https://api.anthropic.com/*` | Sends the user's question to Anthropic's API with their own key, when they ask in the card. |
| Content script on `https://claude.ai/*` | Shows the Ask button and card, and reads the highlighted text and open chat. |

**Remote code:** none. All code is in the package.

**Data types to declare:** authentication information (the API key), website
content, personal communications (chats) and user-generated content (questions).
Match these to the names the dashboard shows.

## Images

- Icon: `static/icon-128.png` (done).
- Screenshots: one to five, 1280x800. Use a made-up chat, with no account name
  or chat history visible. Suggested: Ask beside the toolbar, an answer in the
  card, reopening from a highlight.
- Small promo tile: optional, 440x280.

## Live check before submitting

Without a key:
1. Highlight part of a reply, click Ask, type a question and press Enter. A new
   chat opens with everything filled in. Try a short chat and a long one.

With a separate, low-limit key:

2. Save the key in settings, then ask in the card. An answer appears.
3. Ask a follow-up, close the card, and click the highlight. The thread reopens.
4. Reload the page. The highlight and thread are still there.
5. Reload during an answer. What had arrived is kept, with Retry.
6. Switch to another chat and back. Each shows only its own highlights.
7. Delete a thread and reload. It stays gone.

## Still to do by hand

- The email to Anthropic, the live check and the screenshots
- Three to five people trying it without help
- A 30-second demo video
- A developer account, the submission, then the LinkedIn post
