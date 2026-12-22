# How I keep my Discord bot online for free with Cloudflare Workers

My Discord bot had just posted a message. I clicked on his profile and he was offline.

I could have left it there. Except I'd just spent a fair bit of time in my game's character creator trying to make a medieval version of Mr Bean, and I wanted people to see what he was playing.

![Rowan online under Tavern Keeper in the Discord member list, with Hearthroot Online below his name.](assets/discord-member.png)

This is Rowan, the tavern keeper on the Discord server for [Hearthroot Online](https://hearthroot.online/), a medieval idle browser MMO I'm building. He welcomes new players, announces market listings and occasionally tells everyone that somebody has reached level 15 in Farming.

Of all the things Rowan does, the one that uses up most of my free Cloudflare allowance is sitting in the member list with a little green dot next to his face.

## Why I switched from webhooks

I already had a scheduled job on Vercel that posted new market listings to Discord. I could give an [incoming webhook](https://docs.discord.com/developers/resources/webhook#execute-webhook) Rowan's name and portrait. For anyone reading the announcements, that would have looked pretty convincing.

But I wanted to give him a Tavern Keeper role and have him show up alongside the players. So I made him a bot.

![Rowan lists 31 Premium Passes in Discord with the unit price and total cost in silver.](assets/discord-market.jpg)

I kept the code that draws the item icon and works out the total price. I changed where I sent the card. Instead of posting to a webhook URL, the job now sends a request to Discord's [Create Message endpoint](https://docs.discord.com/developers/resources/message#create-message) with Rowan's bot token and the destination channel ID.

That explains how an offline bot managed to announce a sale. The HTTP request was over as soon as Discord replied. The green dot needed a connection that stayed open.

![Vercel posts a listing over HTTP. A Cloudflare Worker holds a WebSocket open to show what Rowan is playing.](assets/01-connections.png)

There's a useful stopping point here. If you only want a bot to post updates from your app, the left side is all you need.

## Where did the other three messages go?

I sent one example of each announcement to my test server. The market listing arrived. So did the welcome message. The other three went missing.

![Five schedules in development. Activity and Hearthfire resets share one channel. Rankings, new listings and arrivals each have their own.](assets/02-feeds.png)

I had five feeds, but only four channels. Two of the missing messages shared the same destination. Both affected channels belonged to the Development category and had their own permission overrides. Checking the role at server level had given me only half the answer.

For a new bot, I'd check [permissions in each destination](https://docs.discord.com/developers/topics/permissions#permission-overwrites). View Channel and Send Messages cover a plain message. Rowan also needs Embed Links for the cards and Attach Files for the artwork.

Here's what came through in the system channel once Rowan had access.

![Rowan announces level 15 in Farming and the daily Hearthfire reset in the same Discord channel.](assets/discord-system.jpg)

I kept the old webhooks during the switch. A feed used its webhook until I gave it a channel ID. After that, I flagged market timeouts for review instead of trying the webhook again. Discord might already have accepted the listing, and nobody needs to hear about the same sword twice.

## Who keeps the socket open?

Discord calls its WebSocket API the [Gateway](https://docs.discord.com/developers/events/gateway). When Rowan connects, he sends an Identify message. This is the part that controls what you see in the member list.

```js
const presence = {
  status: "online",
  activities: [{ name: "Hearthroot Online", type: 0 }],
  since: null,
  afk: false
}
```

[Type 0](https://docs.discord.com/developers/events/gateway-events#activity-object-activity-types) supplies the word "Playing". I supply the game name. Rowan sends `intents: 0` alongside that presence because he doesn't need a subscription to anyone's chat messages.

![Discord sends Hello with the interval. Rowan identifies with his presence, receives Ready and starts exchanging heartbeats and acknowledgements.](assets/03-heartbeat.png)

I already had a job running every minute. Why couldn't I use it to keep Rowan online?

Suppose Discord asks for a heartbeat every 41 seconds. My minute job would already be late, and a fresh invocation would have no socket to send it down.

I didn't want to rent a server just to run a Discord bot. I gave a single [Cloudflare Durable Object](https://developers.cloudflare.com/durable-objects/) the job of holding that socket. It also keeps the last sequence number Discord sent and the session ID. Here's the entire scheduled handler that looks after it.

```js
export default {
  async scheduled(_event, env) {
    await env.ROWAN.getByName("rowan").ensureOnline()
  }
}
```

The important bit is `getByName("rowan")`. Every minute the Worker asks for the same object. If a connection is already open or opening, the call returns immediately.

Inside the object, an [alarm](https://developers.cloudflare.com/durable-objects/api/alarms/) sends the first heartbeat at a random point in the first interval, then follows Discord's timing. If the previous heartbeat is still waiting for an acknowledgement when the next one is due, Rowan closes the socket.

![The minute check keeps an open session. If the socket is missing, the object checks the retry time before resuming or identifying again.](assets/04-recovery.png)

On a dropped connection, Rowan tries to resume where he left off. If the object itself restarts, the session details in memory are gone. He signs in again. I save the next retry time in storage so a restart can't skip the wait.

## Can I afford a second tavern keeper?

Even if nobody plays Hearthroot today, Rowan still has an open connection. Cloudflare's [WebSocket hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) works when the object accepts a connection. Here Rowan is the client connecting out to Discord.

So I budgeted for a full day at 128 MB per active object. That's 86,400 seconds multiplied by 0.128 GB, or roughly **11,059 GB-s a day**.

![One active object uses about 85 percent of the 13,000 GB-s daily allowance. Two would need about 22,118 GB-s.](assets/05-budget.png)

[Workers Free](https://developers.cloudflare.com/durable-objects/platform/pricing/) includes 13,000 GB-s of Durable Object duration per day across the account. One Rowan fits. A second copy for staging would take me over the limit.

Requests and storage have separate limits. I can test changes locally with a fake Discord connection without leaving another copy running.

## Try it with your own bot

I pulled the bits that keep Rowan online out of the game and put them in [discord-bot-on-cloudflare](https://github.com/ummahusla/discord-bot-on-cloudflare) under the MIT licence. You can try the same experiment with Node.js 24, a Discord server you manage and, for the green dot, a Cloudflare account.

### Send a message while the bot is offline

Create an application in the [Discord Developer Portal](https://discord.com/developers/applications). Under Installation, choose Guild Install, add the `bot` scope and grant View Channels and Send Messages. Use the install link to add the bot to your server. You can leave all privileged intents off.

```sh
git clone https://github.com/ummahusla/discord-bot-on-cloudflare.git
cd discord-bot-on-cloudflare
npm ci
cp .env.example .env
```

In `.env`, set `DISCORD_BOT_TOKEN` to the raw token from the Bot page. Keep it private. In Discord, turn on Developer Mode under User Settings > Advanced, right-click your test channel and choose Copy Channel ID. Paste that number into `DISCORD_CHANNEL_ID`.

```sh
npm run send -- text
```

Look for "A new member has joined." Click the author's name. If your new bot is offline, you've just reproduced the first line of this post.

You can stop here if all you want is announcements. The [examples](https://github.com/ummahusla/discord-bot-on-cloudflare/tree/main/examples) show how to send them from JavaScript, TypeScript, Python, PHP, curl or GitHub Actions. My game runs on Vercel, but any backend that can make an HTTP request will do.

### Give the bot something to play

Edit the three presence settings in the same `.env` file. Pick your own game name.

```dotenv
DISCORD_STATUS=online
DISCORD_ACTIVITY_TYPE=playing
DISCORD_ACTIVITY_NAME="Hearthroot Online"
```

Run the tests and a dry run first. Then sign in to Cloudflare in your browser and deploy.

```sh
npm test
npm run check
npm run login
npm run deploy
```

The script creates a Worker named after your bot ID, stores the Discord token as a secret and sets up the minute check. In the [starter's scheduled handler](https://github.com/ummahusla/discord-bot-on-cloudflare/blob/main/src/index.js), you'll see `env.BOT.getByName("bot")` where my game uses `env.ROWAN.getByName("rowan")`. Both calls find the same object on every tick within their own deployment.

[Cloudflare's schedule](https://developers.cloudflare.com/workers/configuration/cron-triggers/) can take up to 15 minutes to take effect. Look for `READY` in the Worker's logs. Now click the author of that same message again. You should see a green dot and "Playing Hearthroot Online" if you used my settings.

The activity stays fixed until you change the settings and redeploy. If you're done experimenting, delete the test Worker. Removing just the schedule can leave the heartbeat alarm running.

## The last test

Locally, I ran two scheduled calls and 16 heartbeats against a fake Gateway. I still had one socket.

Back in Discord, I sent all five examples again and checked the author, channel and images on each message. For the welcome card I used the most recently created active character in my development database.

It happened to be Rowan.

![Rowan welcomes himself to Hearthroot Village with his own portrait.](assets/discord-welcome.jpg)
