# Cue Store Community feed

`community.json` lists the developer-submitted apps that show in Cue Store under **Community**.

* Developers use **Submit an app** in Cue Store. Each submission lands in the Yathin OS inbox
  (the Yathin AI Worker's OS feedback inbox) with kind **`app-submit`** and status `new`.
  Nothing is published automatically.
* The owner reviews it (`osfb.sh list`; the icon and screenshots come from the worker's admin `img` call)
  and approves it with the local approve script, which copies the icon to `icons/<id>.png`, adds the entry
  here and marks the inbox item `approved`. Committing and pushing this file publishes it.
* Rejected or junk submissions get `osfb.sh status <id> rejected` or `spam`.

Entry fields: `id`, `name`, `short`, `full`, `category`, `age` (Everyone / Teen / 18+), `source`
(`flathub` | `deb` | `appimage` | `web`), `target` (app ID or https URL), `dev`, `website`, `icon` (https URL),
`kid_safe` (only honoured for age Everyone), `approved` (date).
