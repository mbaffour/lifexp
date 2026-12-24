# LifeXP sync server

A small mailbox that lets your devices share the same records. It runs on Cloudflare's free plan. One server is enough for you, your family and friends.

It only ever receives scrambled records. They are locked on your device with a key made from your sync code, and the code never reaches the server. Whoever runs the server can see how many records there are, how big they are and when they changed, but not what they say.

## Set it up

You need a free [Cloudflare](https://dash.cloudflare.com/sign-up) account.

### With a button

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/mbaffour/lifexp/tree/main/sync-server)

Press it, sign in, and accept what it suggests. Cloudflare copies this folder to a repository of yours, makes the database and starts the server.

### From a computer with Node.js

```bash
git clone https://github.com/mbaffour/lifexp
cd lifexp/sync-server
npm install
npx wrangler login
npx wrangler d1 create lifexp-sync   # copy the database_id it shows into wrangler.jsonc
npm run deploy
```

Either way you end up with an address like `https://lifexp-sync.your-name.workers.dev`. Open it: it should answer `{"name":"lifexp-sync","version":1}`. The tables are made by themselves on first use.

## Use it

In LifeXP open **Settings**, then **Sync between devices**, paste the address, and press **Turn on sync**. Then choose **Add a device** and scan the square with your other phone.

If you host LifeXP yourself, build it with the address already filled in: `VITE_SYNC_URL=https://… npm run build`. Also put your site's address in `ALLOWED_ORIGINS` in `wrangler.jsonc`.

## Keep it to yourself

Anyone who knows the address could keep their own scrambled records there too. They cannot see or touch yours. To stop that, connect your devices first, then set `ALLOW_NEW` to `"false"` and deploy again. Set it back to `"true"` for a moment before you turn on sync afresh or make a new code.

## Try it on your own computer

```bash
npm run dev
```

The checks in `../tools/test-sync.mjs` and `../tools/test-sync-random.mjs` run this same code with several devices.

## How it works

| Call | What it does |
| --- | --- |
| `PUT /v1/vaults/:id` | Start a vault. The token in `Authorization: Bearer …` is what opens it from then on. |
| `GET /v1/vaults/:id/changes?since=cursor` | Items written after the cursor, with the next cursor. |
| `POST /v1/vaults/:id/changes` `{ after, items }` | Write up to 250 items at once. Refused with 409 if another device wrote since `after`, so nothing is overwritten unseen. |
| `DELETE /v1/vaults/:id?after=seq` | Erase everything. |

The vault's id, its token and the key are all made from the sync code with HKDF-SHA-256. The server keeps only a hash of the token. An unknown vault and a wrong token get the same answer.
