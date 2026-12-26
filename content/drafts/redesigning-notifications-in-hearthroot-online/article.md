# How I built a notification system for my browser MMO

My character is mining Copper Ore in [Hearthroot Online](https://hearthroot.online/). Back at my Homestead, six beds of carrots are growing. I close the tab and go for a walk.

By the time I get home, the carrots are ready, somebody has bought the ore I listed this morning and my friend Rowan has sent me a letter. My character is still mining.

How many notifications should I get?

I started with the little number next to the bell. It took me a while to realise I was trying to make that one number tell me what needed my attention, what had arrived in my inbox and what my character had been up to.

Hearthroot is a medieval idle browser MMO I'm building with React and Supabase. Each character can train one active skill at a time. I have to stop mining if I want to go woodcutting, but crops and station jobs at the Homestead run on their own timers. I can even harvest those carrots without putting down my pickaxe.

The old window had two tabs, Actions and Activity. When I decided to add player mail, I briefly considered putting everything in the inbox. I already needed a sender, a timestamp and some text. How hard could it be to send a letter when a mining session ends?

Then I pictured myself collecting 124 Copper Ore and having to mark a letter from my own pickaxe as read.

## 1. Deciding what deserves a notification

To see where the Marketplace letter came from, rewind to breakfast.

1. My overnight mining session hits its offline cap. If I've opted in, I can get a reminder that my character has stopped mining.
2. I collect 124 Copper Ore. I want to see what else I found and how much XP I earned.
3. I list some of that ore on the Marketplace and start another mining session. When the ore sells during my walk, I want a receipt and a way to collect the silver.

![Mining finishes with an alert, collecting ore creates an Activity Log entry and selling it produces a letter. Only Mail contributes to the unread count.](assets/01-routing.png)

The interesting bit is the gap between the first two events. Something being ready and me collecting it can be hours apart. Once I've picked up the ore, the reminder has done its job. I might still want to look up the result tomorrow.

I kept two tabs in the window. **Activity Log** answers "What happened?" and **Mail** holds things I might want to open, reply to or collect. Only letters count towards the unread badge.

There's also a place for ordinary in-game feedback. When I send a letter, a short "Mail sent" confirmation is enough. If I want to check what I wrote, there's already a copy in Sent.

## 2. Getting a letter from one browser to another

What if Rowan's letter arrives while I still have the game open? How does the bell in my browser find out?

Rowan's browser sends my character's name, the subject, the message and a request ID. The server identifies Rowan from the active character in the session and saves the letter in Postgres.

![A player letter is stored in Postgres. Supabase Realtime sends a character ID. The browser refreshes the summary and, if open, the current page of mail.](assets/01b-realtime.png)

Once the letter exists, a database trigger sends a small event through a private Supabase Realtime channel. Here's the bit of the payload my browser needs.

```json
{ "characterId": "..." }
```

An account can have multiple characters. If I'm playing a different one, the browser ignores the event. Otherwise it schedules a refresh. I give it 250 milliseconds so a burst of changes can share a request.

The dashboard asks a single Postgres function for the unread count, invitation counts and whether I have anything to collect at the Marketplace. If the mailbox list is open, it also refreshes the current page of eight letters.

This gives me a fairly cheap way to recover when I miss an event. When I come back to the tab, the browser can ask for the current count again. I don't have to work out how many times I missed a "+1", or whether I already read the letter on another device.

### Preventing spam and abuse

Now suppose that's Rowan's fifth letter in under a minute. Postgres saves it, but the connection drops before the browser gets a reply. Rowan clicks **Send** again. Should I show a warning about sending too many letters?

The browser reuses the request ID as long as Rowan hasn't edited the draft. Postgres checks that ID before counting letters. If the recipient, subject and body match the saved letter, I can confirm it went through without using another slot. If someone reuses the ID with different text, Postgres rejects the request.

![A matching retry confirms the original letter. New letters go through the sender's rate limits and the recipient's block list before delivery.](assets/01e-spam.png)

For new letters, I count how many that character sent in the last minute and the last 24 hours. The current limits are **5 letters per minute** and **50 per 24 hours**. Both windows roll forward, so waiting until midnight won't give you another 50. Postgres locks the sender's row while it checks and saves the letter. That stops two tabs from grabbing the last slot at the same time.

I'm considering **100 letters in 24 hours**. Five a minute still slows down a burst of spam, but I'd like someone organising a guild event to have room to reply to everyone.

Player mail is text only. I reserve attachments for system rewards. If someone keeps bothering you, **Block** stops their next letter and **Report** saves a copy of the one you received.

## 3. Keeping a useful history on an idle game budget

"Mining completed" is a fairly useless history entry in a game where I spend a lot of time mining.

I'd already solved most of this problem in the Collection Report, the screen you see when you collect the results of an action. It shows little squares for the items you gained, consumed or got back, with separate numbers for skill and specialisation XP.

My first idea was to open that report from the log and remove the Restart button. That would have given me a modal on top of a modal to answer a question I could fit in a row.

![Hearthroot's Activity Log with Copper Ore, Moss Goblin and Copper Bar results. Grey numbers show quantities, red shows costs and green shows XP.](assets/activity.png)

In the mining example, I can see 124 ore, a gem, 248 Mining XP and 992 specialisation XP. For combat, "Moss Goblin · 32 kills" tells me which fight I'm looking at.

One tiny change helped on mobile. I moved the first reward square to the left edge of the card, directly under the skill icon. Previously the whole grid started under the title, leaving an empty column all the way down the card.

The Collection Report and Activity Log share the code that calculates the reward breakdown. When the game saves a collection, it includes a compact version of that breakdown in the action summary. A Postgres trigger moves it into a table called `character_activity`. The trigger removes the copy from the original summary, so I'm only storing the breakdown once.

I also wanted to show events like a friend accepting an invitation. Those already lived in a different table, so I merge the two lists when someone opens the log.

Each query asks for the latest 50 rows from the past week. This is the entire merge, simplified a little.

```ts
const history = [...collections, ...socialEvents]
  .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  .slice(0, 50)
```

Why 50 from each? If the last 50 things I did were all mining sessions, fetching 25 from each table would leave out 25 of those sessions. An entry in 51st place in its own list can't make the combined top 50.

That bounds the work for one read. I still need to keep the tables under control. Once a character has 50 collection entries, each new one pushes the oldest one out. A separate cleanup job removes old records in batches, including those belonging to players who never log in again.

## 4. When should a letter disappear?

Imagine I send you a birthday message with a reward attached. You open it on your phone, see that your inventory is full and decide to collect it later. Then you take a couple of months off. Should the reward still be there when you come back?

I think it should. I'd like to use the same system to thank beta testers and hand out seasonal rewards. I don't want you to have to log in on your birthday.

**A letter with unclaimed rewards has no expiry date.** Opening it only marks it as read. You can't delete it by accident, and **Delete read** skips it too.

![Reading a birthday letter leaves the rewards intact. The letter expires seven days after you collect them.](assets/01c-rewards.png)

The tricky bit is deciding what counts as collecting a reward. Clicking **Take all** is a little too early. Your inventory might be full. I use `infinity` for the expiry date in Postgres until the claim succeeds. The same transaction that adds the items to your inventory sets the expiry date to seven days after collection. If it fails, you can come back and try again.

Marketplace receipts work a little differently. I liked how Albion Online used mail for sales, so I borrowed that idea for Hearthroot. If I delete a letter saying my ore sold, I can still collect the silver. The Marketplace keeps track of what I'm owed. The letter gives me a shortcut to it.

I considered a limit of 25 letters per inbox. That raised another question. What happens to your birthday reward if your inbox is already full? For now, I'm using different retention rules for different kinds of mail.

| What | When it disappears automatically |
| --- | --- |
| Activity Log | Entries drop off after 7 days or when 50 newer entries push them out |
| Personal and system mail without rewards | 30 days after delivery |
| Guild mail without rewards | 14 days after delivery |
| System mail with rewards | 7 days after collecting the rewards |
| Marketplace receipts | 7 days after collecting the proceeds or items |

### What if I report a letter on day 29?

Say somebody sends me an abusive message. On day 29, I report it, block the sender and delete the letter. That hides it from my inbox. On day 30, the letter expires and the cleanup job removes it from Postgres. What happens if a moderator checks the report on day 31?

In my first version, there wouldn't even be a report. Deleting the letter took the complaint with it.

![Delete hides the letter until cleanup. Report saves a separate copy. Block stops new mail and friend requests until I unblock the sender in Friends.](assets/01d-moderation.png)

Now when I click **Report**, Postgres copies the subject, body, sender and timestamps straight from the original into `mail_reports`. The letter ID is the primary key, so reporting it twice still leaves one report. I added a SQL test that reports the same letter twice, runs cleanup and checks that the original is gone and the reported text is still there.

I still need to decide how long to keep that copy after a moderator reviews it. At least the answer no longer depends on how long I waited to report the letter.

### Where does Unblock go?

I can block someone from a letter. If I delete that letter, where do I go to change my mind?

That's how **Unblock** ended up in **Friends > Blocked**. The block applies to this pair of characters. It stops new letters and friend requests from the sender and rejects any incoming request from them that's still pending.

There's a small race here. What if they click **Add friend** just as I click **Block**? Both operations take the same Postgres lock for that pair of characters. If the request gets there first, the block rejects it. If the block gets there first, the request can't be created.

## 5. Fitting the inbox on a phone

My first inbox had three rows above the first letter. Tabs, then folder and category filters, then Select all and New mail. On my phone that was a lot of space to give up before I'd read anything.

I tried four places for **New mail** in Storybook.

![Two inbox sketches. The first puts New mail beside the tabs. The second puts it in the Notifications title bar.](assets/02-layouts-a.png)

**1. Beside the tabs.** The button fitted, but the tabs changed width every time I switched between Activity Log and Mail.

**2. In the title bar.** This was my favourite initially. The tabs stayed put. On a narrow screen, though, New mail sat right next to the button that closes the window.

![Two more sketches. The third puts New mail beside the folder and category filters. The fourth moves it into the footer.](assets/03-layouts-b.png)

**3. Beside the filters.** This looked fine while the category said "All". Try "Marketplace" instead. At 320 pixels I even had to replace New mail with a plus sign to give the folder name enough room.

**4. In the footer.** I got to keep the full-width tabs, both filters and the Select all label on a 390-pixel screen. The default footer has New mail on the left, pagination in the middle and Actions on the right.

All four versions got the header down to two rows. What sold me on the fourth was what happened when I ticked a couple of boxes.

Selection belongs to the current page. Going to the next page clears it. So why was I still showing the page controls while I was deciding what to do with two selected letters?

![The same two letters before and after selection. New mail, pagination and Actions become Mark read, 2 selected and Delete (2).](assets/04-selection.png)

I used the same strip twice. Select a letter and the footer changes. Clear the last checkbox and the page controls come back. The list doesn't move. In Sent, I leave out Mark read.

There's a nice edge case here. If I select three letters and one has an unclaimed reward, the middle says **3 selected** and the red button says **Delete (2)**. Those numbers are deliberately different.

Compare the [mobile inbox](assets/mobile-inbox.png) with [the same inbox with two letters selected](assets/mobile-selected.png). The screenshots use sample data from Storybook.

## 6. Reaching players after they close the tab

The Realtime example depends on a browser tab listening for changes. If I close the game and go for that walk, what tells me the carrots are ready?

Hearthroot already supports Web Push. A scheduled job picks up reminders that are due, groups them and queues deliveries for subscribed browsers. If delivery fails, I can retry it without touching the player's crops.

![Six carrot beds are grouped for one alert. The existing browser delivery path is solid and the proposed native mobile path is dashed.](assets/05-push.png)

I planted all six beds in one go with **Plant All**, so the carrots are ready at the same time. I round each bed's ready time up to the nearest minute for delivery. Within a batch, beds that share a delivery window, character and set of eligible browsers get one reminder.

Here's what I want to see on my phone.

> **Crops ready**
>
> 6 beds are ready to harvest.

**Native push for iOS and Android is still a work in progress.** I'd like to reuse the grouping rules and the player's preferences. The part I'm most interested in testing is what happens when I tap an old notification. If I've already harvested on my laptop, my phone should open the farm as it looks now.

So how many notifications did I get on that walk?

With Homestead reminders enabled in my phone's browser, I'd expect **one push** for the carrots. I left with an empty inbox and came back to **two unread letters**, one for the sale and one from Rowan.

I open Rowan's letter and the count drops to one. I harvest all six beds and the count stays at one. The harvest goes into my Activity Log.

My character is still mining.
