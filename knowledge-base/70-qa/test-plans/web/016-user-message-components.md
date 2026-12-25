---
id: "PLAN-web-016"
type: "test-plan"
title: "Web · 16. User-message components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "16"
---
# Web · 16. User-message components

17 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S16.01 User identity/avatar.

- **Expected:** The author of each turn is distinguishable visually (avatar, name, alignment/bubble style or terminal marker) AND announced to assistive tech (R-n).
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:2582; apps/web/features/chat/components/messages/MessageBubble.tsx:1982 (quoted code not found in the file now); apps/web/features/chat/components/messages/ChatMessageList.tsx:808
- **Where to find it:** no screen of its own. Expected mentions an avatar and a name, but the code states 'No avatars'; the author is shown by alignment and the hidden 'You said:' heading only.
- **Needs:** a Free or paid account; VoiceOver for the screen-reader step

## S16.02 Message text.

- **Expected:** The text the user sent is shown in their message in the transcript.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2900; apps/web/lib/hooks/useChatStream.ts:1394; apps/web/features/chat/pages/WebChatPage.tsx:7729; apps/web/features/chat/components/messages/ChatMessageList.tsx:808; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Earlier check in the running app:** PASS: E104 [PASS; synthetic temporary response completed]: Temporary request returned exact TEMP_QA_8402_OK. Conversation URL 20c45353-c2e3-4606-a039-692504921dcf and temporary status visible. This establishes inference in temporary mode, not retention enforcement.
- **Where to find it:** Chat screen: type in the box that reads 'Ask anything. Type / for commands', then press Enter (labels found in the code)
- **Needs:** a signed-in account

## S16.03 Attachment group.

- **Expected:** Files and images sent with a user turn are listed on that message (thumbnail or named chip) after sending.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3007; apps/web/features/chat/components/messages/MessageBubble.tsx:3050; apps/web/features/chat/components/messages/ChatMessageList.tsx:608; apps/web/lib/hooks/useChatStream.ts:4305; apps/web/features/chat/pages/WebChatPage.tsx:7729; apps/web/features/chat/components/messages/ChatMessageList.tsx:808; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat screen: attach a file or image in the composer, then send. The sent message shows the file as a thumbnail or named chip (labels found in the code)
- **Needs:** a file to upload (an image and a document)

## S16.04 Source and context chips.

- **Expected:** A sent user message shows chips for the non-file context it carried (quoted text, connector/MCP resources, page, editor selection, @mentions).
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3132; apps/web/features/chat/components/messages/MessageContextChips.tsx:17; apps/web/lib/hooks/useChatStream.ts:4228; apps/web/features/chat/lib/mcp-context-summary.ts:11
- **Where to find it:** Composer > Connectors, pick a prompt or a resource, then send. Or type / and pick a skill, then send (some labels not found in the code; trust the screen)
- **Needs:** a connected connector with a prompt or resource, or an available skill

## S16.05 Timestamp.

- **Expected:** Each user message exposes when it was sent (inline or on demand).
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3962; apps/web/features/chat/components/messages/ChatMessageList.tsx:688; apps/web/features/chat/pages/WebChatPage.tsx:7729; apps/web/features/chat/components/messages/ChatMessageList.tsx:808; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Hover your message > More message actions > Sent at (labels found in the code)

## S16.06 Edited-message indicator.

- **Expected:** A user message that was edited after sending is visibly marked as edited.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:1000; apps/web/features/chat/components/messages/MessageBubble.tsx:3695; apps/web/features/chat/components/messages/VariantPager.tsx:25
- **Where to find it:** Hover your message > Edit message > change text > submit; then page the versions with Previous version and Next version (labels found in the code)
- **Needs:** a sent message you can edit

## S16.07 Copy action.

- **Expected:** A sent user message offers a Copy action that puts its text on the clipboard.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3751; apps/web/features/chat/components/messages/MessageBubble.tsx:2273; apps/web/features/chat/components/messages/MessageBubble.tsx:2389; apps/web/features/chat/pages/WebChatPage.tsx:7729; apps/web/features/chat/components/messages/ChatMessageList.tsx:808; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Hover your message > Copy message (labels found in the code)

## S16.08 Edit action.

- **Expected:** A sent user message can be edited in place and resubmitted, producing a new reply.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3734; apps/web/features/chat/components/messages/MessageBubble.tsx:2811; apps/web/features/chat/pages/WebChatPage.tsx:5627; apps/web/features/chat/pages/WebChatPage.tsx:5589; apps/web/features/chat/pages/WebChatPage.tsx:7729; apps/web/features/chat/components/messages/ChatMessageList.tsx:808; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Hover your message > Edit message (labels found in the code)
- **Needs:** a sent message you can edit

## S16.09 Resend action.

- **Expected:** A sent user message can be re-sent unchanged from the message itself to get a fresh reply.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:3708; apps/web/features/chat/components/messages/MessageBubble.tsx:3717; apps/web/features/chat/pages/WebChatPage.tsx:5778; apps/web/features/chat/components/messages/ChatMessageList.tsx:1116
- **Where to find it:** Hover your message > Retry this message (path not confirmed in the code; trust the screen)
- **Needs:** a sent message; the button is disabled while a reply is still streaming

## S16.10 Branch-from-message action.

- **Expected:** From a chosen user message the user can start a new branch conversation that contains the thread up to that message.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:4014; apps/web/features/chat/hooks/use-conversation-branches.ts:103; apps/web/app/api/chat/conversations/[id]/branches/route.ts:52; apps/web/app/api/chat/conversations/[id]/branches/route.ts:67; apps/web/features/chat/pages/WebChatPage.tsx:7729; apps/web/features/chat/components/messages/ChatMessageList.tsx:808; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Hover your message > Branch conversation from here, or More message actions > Branch conversation from here (labels found in the code)
- **Needs:** a conversation with at least two exchanges

## S16.11 Message-version navigation.

- **Expected:** When a user message has several revisions the user can page between them (n of m) and the thread follows the chosen revision.
- **Code:** done. Evidence moved: apps/web/features/chat/components/messages/MessageBubble.tsx:994; apps/web/features/chat/components/messages/VariantPager.tsx:44 (quoted code not found in the file now); apps/web/features/chat/components/messages/VariantPager.tsx:69 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:2087; apps/web/features/chat/lib/message-variants-gate.ts:49
- **Known to be unfinished:** ['ui']
- **Where to find it:** Under an edited user message: 'Previous version' and 'Next version' buttons around the count (labels found in the code)
- **Needs:** a sent message you can edit

## S16.12 Expand long message.

- **Expected:** A long user message is shown collapsed with a control that expands it to full length.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2950; apps/web/features/chat/components/messages/MessageBubble.tsx:927; apps/web/features/chat/components/messages/MessageBubble.tsx:2856; apps/web/features/chat/pages/WebChatPage.tsx:7729; apps/web/features/chat/components/messages/ChatMessageList.tsx:808; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat screen: a long user message shows a 'Show more' link under it (labels found in the code)
- **Needs:** a message long enough to collapse (paste several paragraphs)

## S16.13 Collapse long message.

- **Expected:** An expanded long user message can be collapsed again.
- **Code:** done. Evidence present: apps/web/features/chat/components/messages/MessageBubble.tsx:2950; apps/web/features/chat/components/messages/MessageBubble.tsx:927; apps/web/features/chat/components/messages/MessageBubble.tsx:2856; apps/web/features/chat/pages/WebChatPage.tsx:7729; apps/web/features/chat/components/messages/ChatMessageList.tsx:808; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat screen: after 'Show more', the same link reads 'Show less' (labels found in the code)
- **Needs:** a message long enough to collapse

## S16.15 Delivery-failed state.

- **Expected:** When a user message fails to deliver, the transcript shows a clear failed state for that turn.
- **Code:** done. Evidence present: apps/web/lib/hooks/useChatStream.ts:6207; apps/web/lib/hooks/useChatStream.ts:6214; apps/web/lib/hooks/useChatStream.ts:5123
- **Where to find it:** not found in the code. No visible failed-state text for a user message was found; a failed user save only logs to the console. The only failure copy is the composer notice "Couldn't send. Restored here so you can try again." (ChatComposerNew.tsx) and an assistant 'Response failed' label.
- **Needs:** a way to make a send fail, such as a dropped connection

## S16.16 Retry-send action.

- **Expected:** A failed send offers Retry that re-sends the same turn (text and attachments) and replaces the failure with the new outcome.
- **Code:** done. Evidence present: apps/web/lib/hooks/useChatStream.ts:6207; apps/web/lib/hooks/useChatStream.ts:6214; apps/web/lib/hooks/useChatStream.ts:5123
- **Where to find it:** not found in the code. No Retry is found on a failed send: the composer restores the draft with the notice "Couldn't send. Restored here so you can try again." and the 'Retry this message' button exists on sent messages, but not as a failure action. Searched useChatStream.ts and ChatComposerNew.tsx for failed-send retry.
- **Needs:** a way to make a send fail

## S16.17 Queued-message state.

- **Expected:** A message sent while a reply is still running is shown as queued (not yet sent) until it goes out.
- **Code:** done. Evidence present: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:5010; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:359; apps/web/features/chat/components/Composer/ChatComposerNew.tsx:4340; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat screen: send a message while a reply is still running. A 'Queued messages' list appears above the message box (labels found in the code)
- **Needs:** a prompt that gives a reply long enough to send a second message during

## S16.18 Draft versus submitted distinction.

- **Expected:** Unsent composer text is kept as a draft per conversation, separate from sent messages, and a failed send returns to the composer as an unsent draft.
- **Code:** done. Evidence moved: apps/web/features/chat/components/Composer/ChatComposerNew.tsx:689; apps/web/features/chat/hooks/use-conversation-draft-sync.ts:28 (quoted code not found in the file now); apps/web/features/chat/pages/WebChatPage.tsx:1972; apps/web/app/api/chat/conversations/[id]/route.ts:223; apps/web/features/chat/pages/WebChatPage.tsx:7670; apps/web/features/chat/components/WebChatRoot.tsx:25; apps/web/app/chat/page.tsx:16
- **Where to find it:** Chat screen: type text in the box that reads 'Ask anything. Type / for commands' without sending, then switch to another conversation and come back (labels found in the code)
- **Needs:** two conversations in the account
