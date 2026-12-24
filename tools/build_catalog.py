"""Generates catalog.json: well-known subscription services with typical US list prices (USD)."""
import json, pathlib

# name | url | plan | price | cycle | category
RAW = """
ChatGPT|https://chatgpt.com|Plus|20|monthly|AI
ChatGPT Pro|https://chatgpt.com|Pro|200|monthly|AI
Claude|https://claude.ai|Pro|20|monthly|AI
Claude Max|https://claude.ai|Max 5x|100|monthly|AI
Gemini|https://gemini.google.com|Google AI Pro|19.99|monthly|AI
Gemini Ultra|https://gemini.google.com|Google AI Ultra|249.99|monthly|AI
Perplexity|https://www.perplexity.ai|Pro|20|monthly|AI
Grok|https://grok.com|SuperGrok|30|monthly|AI
Microsoft Copilot|https://copilot.microsoft.com|Pro|20|monthly|AI
GitHub Copilot|https://github.com/features/copilot|Pro|10|monthly|AI
Cursor|https://cursor.com|Pro|20|monthly|AI
Windsurf|https://windsurf.com|Pro|15|monthly|AI
Devin|https://devin.ai|Core|20|monthly|AI
Replit|https://replit.com|Core|25|monthly|AI
Lovable|https://lovable.dev|Pro|25|monthly|AI
v0|https://v0.dev|Premium|20|monthly|AI
Bolt|https://bolt.new|Pro|25|monthly|AI
Midjourney|https://www.midjourney.com|Basic|10|monthly|AI
Runway|https://runwayml.com|Standard|15|monthly|AI
Pika|https://pika.art|Standard|10|monthly|AI
ElevenLabs|https://elevenlabs.io|Starter|5|monthly|AI
Suno|https://suno.com|Pro|10|monthly|AI
Udio|https://www.udio.com|Standard|10|monthly|AI
Character.AI|https://character.ai|c.ai+|9.99|monthly|AI
Poe|https://poe.com|Subscription|19.99|monthly|AI
Jasper|https://www.jasper.ai|Creator|49|monthly|AI
Copy.ai|https://www.copy.ai|Starter|49|monthly|AI
Writesonic|https://writesonic.com|Individual|20|monthly|AI
Grammarly|https://www.grammarly.com|Pro|30|monthly|AI
QuillBot|https://quillbot.com|Premium|19.95|monthly|AI
Otter.ai|https://otter.ai|Pro|16.99|monthly|AI
Fireflies.ai|https://fireflies.ai|Pro|18|monthly|AI
Descript|https://www.descript.com|Hobbyist|24|monthly|AI
Leonardo.Ai|https://leonardo.ai|Apprentice|12|monthly|AI
Ideogram|https://ideogram.ai|Basic|8|monthly|AI
Krea|https://www.krea.ai|Basic|10|monthly|AI
HeyGen|https://www.heygen.com|Creator|29|monthly|AI
Synthesia|https://www.synthesia.io|Starter|29|monthly|AI
Mistral Le Chat|https://chat.mistral.ai|Pro|14.99|monthly|AI
DeepL|https://www.deepl.com|Starter|10.49|monthly|AI
Netflix|https://www.netflix.com|Standard|17.99|monthly|Streaming
Disney+|https://www.disneyplus.com|Premium|15.99|monthly|Streaming
Hulu|https://www.hulu.com|With ads|9.99|monthly|Streaming
Max|https://www.max.com|Standard|16.99|monthly|Streaming
Amazon Prime Video|https://www.primevideo.com|Standalone|8.99|monthly|Streaming
Apple TV+|https://tv.apple.com|Monthly|12.99|monthly|Streaming
Paramount+|https://www.paramountplus.com|With Showtime|12.99|monthly|Streaming
Peacock|https://www.peacocktv.com|Premium|10.99|monthly|Streaming
YouTube Premium|https://www.youtube.com/premium|Individual|13.99|monthly|Streaming
YouTube TV|https://tv.youtube.com|Base|82.99|monthly|Streaming
Crunchyroll|https://www.crunchyroll.com|Fan|7.99|monthly|Streaming
Sling TV|https://www.sling.com|Orange|45.99|monthly|Streaming
Fubo|https://www.fubo.tv|Pro|84.99|monthly|Streaming
Philo|https://www.philo.com|Base|28|monthly|Streaming
Starz|https://www.starz.com|Monthly|10.99|monthly|Streaming
MGM+|https://www.mgmplus.com|Monthly|6.99|monthly|Streaming
AMC+|https://www.amcplus.com|Monthly|8.99|monthly|Streaming
BritBox|https://www.britbox.com|Monthly|8.99|monthly|Streaming
Mubi|https://mubi.com|Standard|14.99|monthly|Streaming
Shudder|https://www.shudder.com|Monthly|6.99|monthly|Streaming
Criterion Channel|https://www.criterionchannel.com|Monthly|10.99|monthly|Streaming
ESPN+|https://plus.espn.com|Monthly|11.99|monthly|Streaming
DAZN|https://www.dazn.com|Standard|29.99|monthly|Streaming
NBA League Pass|https://www.nba.com/watch/league-pass-stream|Premium|22.99|monthly|Streaming
NFL+|https://www.nfl.com/plus|Premium|14.99|monthly|Streaming
MLB.TV|https://www.mlb.com/live-stream-games|Monthly|29.99|monthly|Streaming
Twitch Turbo|https://www.twitch.tv/turbo|Turbo|11.99|monthly|Streaming
Curiosity Stream|https://curiositystream.com|Standard|4.99|monthly|Streaming
Discovery+|https://www.discoveryplus.com|Ad-free|8.99|monthly|Streaming
Spotify|https://open.spotify.com|Premium|12.99|monthly|Music
Apple Music|https://music.apple.com|Individual|10.99|monthly|Music
YouTube Music|https://music.youtube.com|Premium|10.99|monthly|Music
Amazon Music Unlimited|https://music.amazon.com|Individual|11.99|monthly|Music
Tidal|https://tidal.com|Individual|10.99|monthly|Music
Deezer|https://www.deezer.com|Premium|11.99|monthly|Music
Pandora|https://www.pandora.com|Premium|10.99|monthly|Music
SiriusXM|https://www.siriusxm.com|All Access|24.99|monthly|Music
SoundCloud Go+|https://soundcloud.com|Go+|10.99|monthly|Music
Qobuz|https://www.qobuz.com|Studio|12.99|monthly|Music
Audible|https://www.audible.com|Premium Plus|14.95|monthly|Books
Kindle Unlimited|https://www.amazon.com/kindle-dbs/hz/subscribe/ku|Monthly|11.99|monthly|Books
Scribd|https://www.scribd.com|Everand|11.99|monthly|Books
Blinkist|https://www.blinkist.com|Premium|15.99|monthly|Books
Storytel|https://www.storytel.com|Unlimited|14.99|monthly|Books
Libro.fm|https://libro.fm|Monthly|14.99|monthly|Books
Medium|https://medium.com|Member|5|monthly|News
Substack|https://substack.com|Paid subscription|8|monthly|News
The New York Times|https://www.nytimes.com|All Access|25|monthly|News
The Washington Post|https://www.washingtonpost.com|Digital|12|monthly|News
The Wall Street Journal|https://www.wsj.com|Digital|38.99|monthly|News
The Economist|https://www.economist.com|Digital|22|monthly|News
Bloomberg|https://www.bloomberg.com|Digital|34.99|monthly|News
Financial Times|https://www.ft.com|Standard Digital|45|monthly|News
The Atlantic|https://www.theatlantic.com|Digital|8.33|monthly|News
The New Yorker|https://www.newyorker.com|Digital|8.33|monthly|News
Apple News+|https://www.apple.com/apple-news|Monthly|12.99|monthly|News
The Athletic|https://www.nytimes.com/athletic|Monthly|9.99|monthly|News
Wired|https://www.wired.com|Digital|5|monthly|News
Notion|https://www.notion.so|Plus|12|monthly|Productivity
Evernote|https://evernote.com|Personal|14.99|monthly|Productivity
Todoist|https://todoist.com|Pro|5|monthly|Productivity
Things|https://culturedcode.com/things|App|49.99|yearly|Productivity
TickTick|https://ticktick.com|Premium|35.99|yearly|Productivity
Obsidian Sync|https://obsidian.md/sync|Standard|5|monthly|Productivity
Craft|https://www.craft.do|Plus|10|monthly|Productivity
Bear|https://bear.app|Pro|2.99|monthly|Productivity
Superhuman|https://superhuman.com|Starter|30|monthly|Productivity
Microsoft 365|https://www.microsoft.com/microsoft-365|Personal|9.99|monthly|Productivity
Google Workspace|https://workspace.google.com|Business Starter|7|monthly|Productivity
Zoom|https://zoom.us|Pro|15.99|monthly|Productivity
Slack|https://slack.com|Pro|8.75|monthly|Productivity
Calendly|https://calendly.com|Standard|12|monthly|Productivity
Fantastical|https://flexibits.com/fantastical|Individual|6.99|monthly|Productivity
Linear|https://linear.app|Basic|10|monthly|Productivity
Asana|https://asana.com|Starter|13.49|monthly|Productivity
Trello|https://trello.com|Standard|6|monthly|Productivity
Monday.com|https://monday.com|Basic|12|monthly|Productivity
ClickUp|https://clickup.com|Unlimited|10|monthly|Productivity
Airtable|https://www.airtable.com|Team|24|monthly|Productivity
Miro|https://miro.com|Starter|10|monthly|Productivity
Loom|https://www.loom.com|Business|18.75|monthly|Productivity
Raycast|https://www.raycast.com|Pro|10|monthly|Productivity
1Password|https://1password.com|Individual|2.99|monthly|Security
Bitwarden|https://bitwarden.com|Premium|10|yearly|Security
LastPass|https://www.lastpass.com|Premium|3|monthly|Security
Dashlane|https://www.dashlane.com|Premium|4.99|monthly|Security
NordVPN|https://nordvpn.com|Basic|12.99|monthly|Security
ExpressVPN|https://www.expressvpn.com|Monthly|12.95|monthly|Security
Surfshark|https://surfshark.com|Starter|15.45|monthly|Security
Proton|https://proton.me|Proton Unlimited|12.99|monthly|Security
Mullvad|https://mullvad.net|Monthly|5.5|monthly|Security
Norton 360|https://us.norton.com|Deluxe|49.99|yearly|Security
McAfee|https://www.mcafee.com|Total Protection|39.99|yearly|Security
Malwarebytes|https://www.malwarebytes.com|Premium|44.99|yearly|Security
Aura|https://www.aura.com|Individual|15|monthly|Security
iCloud+|https://www.icloud.com|50 GB|0.99|monthly|Cloud storage
iCloud+ 2TB|https://www.icloud.com|2 TB|9.99|monthly|Cloud storage
Google One|https://one.google.com|100 GB|1.99|monthly|Cloud storage
Dropbox|https://www.dropbox.com|Plus|11.99|monthly|Cloud storage
OneDrive|https://onedrive.live.com|100 GB|1.99|monthly|Cloud storage
Box|https://www.box.com|Personal Pro|14|monthly|Cloud storage
pCloud|https://www.pcloud.com|Premium|4.99|monthly|Cloud storage
Backblaze|https://www.backblaze.com|Personal Backup|9|monthly|Cloud storage
Apple One|https://www.apple.com/apple-one|Individual|19.95|monthly|Bundles
Amazon Prime|https://www.amazon.com/prime|Monthly|14.99|monthly|Shopping
Walmart+|https://www.walmart.com/plus|Monthly|12.95|monthly|Shopping
Costco|https://www.costco.com|Gold Star|65|yearly|Shopping
Sam's Club|https://www.samsclub.com|Club|50|yearly|Shopping
Target Circle 360|https://www.target.com/circle|Monthly|10.99|monthly|Shopping
Instacart+|https://www.instacart.com|Monthly|9.99|monthly|Food
DoorDash DashPass|https://www.doordash.com/dashpass|Monthly|9.99|monthly|Food
Uber One|https://www.uber.com/us/en/u/uber-one|Monthly|9.99|monthly|Food
Grubhub+|https://www.grubhub.com/plus|Monthly|9.99|monthly|Food
HelloFresh|https://www.hellofresh.com|Weekly box|69.99|weekly|Food
Blue Apron|https://www.blueapron.com|Weekly box|59.99|weekly|Food
Factor|https://www.factor75.com|Weekly box|79.99|weekly|Food
Home Chef|https://www.homechef.com|Weekly box|59.99|weekly|Food
Xbox Game Pass|https://www.xbox.com/xbox-game-pass|Ultimate|19.99|monthly|Gaming
PlayStation Plus|https://www.playstation.com/ps-plus|Essential|9.99|monthly|Gaming
Nintendo Switch Online|https://www.nintendo.com/switch/online|Individual|19.99|yearly|Gaming
EA Play|https://www.ea.com/ea-play|Monthly|5.99|monthly|Gaming
Ubisoft+|https://www.ubisoft.com/ubisoft-plus|Classics|7.99|monthly|Gaming
Apple Arcade|https://www.apple.com/apple-arcade|Monthly|6.99|monthly|Gaming
GeForce NOW|https://www.nvidia.com/geforce-now|Performance|9.99|monthly|Gaming
Discord Nitro|https://discord.com/nitro|Nitro|9.99|monthly|Gaming
Roblox Premium|https://www.roblox.com/premium|450|4.99|monthly|Gaming
World of Warcraft|https://worldofwarcraft.blizzard.com|Monthly|14.99|monthly|Gaming
Final Fantasy XIV|https://www.finalfantasyxiv.com|Standard|14.99|monthly|Gaming
Humble Choice|https://www.humblebundle.com/membership|Monthly|11.99|monthly|Gaming
Google Play Pass|https://play.google.com/about/pass|Monthly|5.99|monthly|Gaming
Adobe Creative Cloud|https://www.adobe.com/creativecloud.html|All Apps|59.99|monthly|Design
Adobe Photoshop|https://www.adobe.com/products/photoshop.html|Photography|19.99|monthly|Design
Adobe Acrobat|https://www.adobe.com/acrobat.html|Pro|19.99|monthly|Design
Figma|https://www.figma.com|Professional|16|monthly|Design
Canva|https://www.canva.com|Pro|15|monthly|Design
Framer|https://www.framer.com|Basic|10|monthly|Design
Webflow|https://webflow.com|Basic|18|monthly|Design
Sketch|https://www.sketch.com|Standard|12|monthly|Design
Procreate Dreams|https://procreate.com|App|19.99|yearly|Design
Envato|https://elements.envato.com|Individual|16.5|monthly|Design
Shutterstock|https://www.shutterstock.com|Monthly|29|monthly|Design
Squarespace|https://www.squarespace.com|Personal|16|monthly|Web
Wix|https://www.wix.com|Light|17|monthly|Web
Shopify|https://www.shopify.com|Basic|39|monthly|Web
WordPress.com|https://wordpress.com|Personal|9|monthly|Web
GoDaddy|https://www.godaddy.com|Domain|21.99|yearly|Web
Namecheap|https://www.namecheap.com|Domain|13.98|yearly|Web
Cloudflare|https://www.cloudflare.com|Pro|25|monthly|Developer
Vercel|https://vercel.com|Pro|20|monthly|Developer
Netlify|https://www.netlify.com|Pro|19|monthly|Developer
GitHub|https://github.com|Pro|4|monthly|Developer
GitLab|https://gitlab.com|Premium|29|monthly|Developer
JetBrains|https://www.jetbrains.com|All Products|28.9|monthly|Developer
DigitalOcean|https://www.digitalocean.com|Droplet|6|monthly|Developer
Heroku|https://www.heroku.com|Eco|5|monthly|Developer
Render|https://render.com|Starter|7|monthly|Developer
Fly.io|https://fly.io|Usage|5|monthly|Developer
Supabase|https://supabase.com|Pro|25|monthly|Developer
Railway|https://railway.com|Hobby|5|monthly|Developer
AWS|https://aws.amazon.com|Usage|10|monthly|Developer
Google Cloud|https://cloud.google.com|Usage|10|monthly|Developer
Postman|https://www.postman.com|Basic|14|monthly|Developer
Sentry|https://sentry.io|Team|26|monthly|Developer
Tailscale|https://tailscale.com|Personal Plus|5|monthly|Developer
Setapp|https://setapp.com|Mac|9.99|monthly|Developer
LinkedIn Premium|https://www.linkedin.com/premium|Career|39.99|monthly|Social
X Premium|https://x.com/i/premium_sign_up|Premium|8|monthly|Social
Snapchat+|https://www.snapchat.com/plus|Monthly|3.99|monthly|Social
Telegram Premium|https://telegram.org|Monthly|4.99|monthly|Social
Meta Verified|https://about.meta.com/technologies/meta-verified|Monthly|14.99|monthly|Social
Reddit Premium|https://www.reddit.com/premium|Monthly|5.99|monthly|Social
Patreon|https://www.patreon.com|Membership|5|monthly|Social
OnlyFans|https://onlyfans.com|Subscription|9.99|monthly|Social
Tinder|https://tinder.com|Gold|24.99|monthly|Dating
Bumble|https://bumble.com|Premium|39.99|monthly|Dating
Hinge|https://hinge.co|Hinge+|32.99|monthly|Dating
Match|https://www.match.com|Standard|29.99|monthly|Dating
Peloton|https://www.onepeloton.com|App One|12.99|monthly|Fitness
Strava|https://www.strava.com|Subscription|11.99|monthly|Fitness
Fitbit Premium|https://www.fitbit.com/global/us/products/services/premium|Monthly|9.99|monthly|Fitness
Apple Fitness+|https://www.apple.com/apple-fitness-plus|Monthly|9.99|monthly|Fitness
WHOOP|https://www.whoop.com|One|199|yearly|Fitness
Oura|https://ouraring.com|Membership|5.99|monthly|Fitness
MyFitnessPal|https://www.myfitnesspal.com|Premium|19.99|monthly|Fitness
Noom|https://www.noom.com|Monthly|70|monthly|Fitness
Calm|https://www.calm.com|Premium|14.99|monthly|Wellness
Headspace|https://www.headspace.com|Monthly|12.99|monthly|Wellness
BetterHelp|https://www.betterhelp.com|Weekly therapy|80|weekly|Wellness
Planet Fitness|https://www.planetfitness.com|Classic|15|monthly|Fitness
ClassPass|https://classpass.com|Monthly|49|monthly|Fitness
Duolingo|https://www.duolingo.com|Super|12.99|monthly|Education
Babbel|https://www.babbel.com|Monthly|17.95|monthly|Education
Rosetta Stone|https://www.rosettastone.com|Monthly|15.99|monthly|Education
MasterClass|https://www.masterclass.com|Individual|120|yearly|Education
Coursera Plus|https://www.coursera.org/courseraplus|Monthly|59|monthly|Education
Skillshare|https://www.skillshare.com|Annual|168|yearly|Education
LinkedIn Learning|https://www.linkedin.com/learning|Monthly|39.99|monthly|Education
Brilliant|https://brilliant.org|Premium|24.99|monthly|Education
Chegg|https://www.chegg.com|Study|15.95|monthly|Education
Quizlet|https://quizlet.com|Plus|7.99|monthly|Education
Udemy|https://www.udemy.com|Personal Plan|20|monthly|Education
YNAB|https://www.ynab.com|Monthly|14.99|monthly|Finance
Monarch Money|https://www.monarchmoney.com|Monthly|14.99|monthly|Finance
Rocket Money|https://www.rocketmoney.com|Premium|7|monthly|Finance
Copilot Money|https://copilot.money|Monthly|13|monthly|Finance
TurboTax|https://turbotax.intuit.com|Deluxe|69|yearly|Finance
QuickBooks|https://quickbooks.intuit.com|Simple Start|35|monthly|Finance
Robinhood Gold|https://robinhood.com/gold|Monthly|5|monthly|Finance
Experian|https://www.experian.com|Premium|24.99|monthly|Finance
DocuSign|https://www.docusign.com|Personal|15|monthly|Business
Mailchimp|https://mailchimp.com|Essentials|13|monthly|Business
HubSpot|https://www.hubspot.com|Starter|20|monthly|Business
Zapier|https://zapier.com|Professional|29.99|monthly|Business
Make|https://www.make.com|Core|10.59|monthly|Business
Typeform|https://www.typeform.com|Basic|29|monthly|Business
SurveyMonkey|https://www.surveymonkey.com|Standard|39|monthly|Business
Ring Protect|https://ring.com/protect-plans|Basic|4.99|monthly|Home
Nest Aware|https://store.google.com/product/nest_aware|Standard|8|monthly|Home
SimpliSafe|https://simplisafe.com|Standard|21.99|monthly|Home
ADT|https://www.adt.com|Monitoring|45.99|monthly|Home
Arlo Secure|https://www.arlo.com|Single camera|4.99|monthly|Home
Tesla Premium Connectivity|https://www.tesla.com/support/connectivity|Monthly|9.99|monthly|Auto
SiriusXM Car|https://www.siriusxm.com|Music & Entertainment|10.99|monthly|Auto
OnStar|https://www.onstar.com|Basics|14.99|monthly|Auto
Chewy Autoship|https://www.chewy.com|Autoship|30|monthly|Pets
BarkBox|https://www.barkbox.com|Monthly|35|monthly|Pets
Dollar Shave Club|https://www.dollarshaveclub.com|Starter|10|monthly|Personal care
Ipsy|https://www.ipsy.com|Glam Bag|14|monthly|Personal care
FabFitFun|https://fabfitfun.com|Seasonal|59.99|yearly|Personal care
Verizon|https://www.verizon.com|Unlimited|65|monthly|Phone & internet
AT&T|https://www.att.com|Unlimited|65.99|monthly|Phone & internet
T-Mobile|https://www.t-mobile.com|Essentials|60|monthly|Phone & internet
Mint Mobile|https://www.mintmobile.com|Unlimited|30|monthly|Phone & internet
Google Fi|https://fi.google.com|Simply Unlimited|50|monthly|Phone & internet
Xfinity|https://www.xfinity.com|Internet|55|monthly|Phone & internet
Spectrum|https://www.spectrum.com|Internet|49.99|monthly|Phone & internet
Starlink|https://www.starlink.com|Residential|120|monthly|Phone & internet
Google Fiber|https://fiber.google.com|1 Gig|70|monthly|Phone & internet
"""

items = []
seen = set()
for line in RAW.strip().splitlines():
    name, url, plan, price, cycle, cat = [x.strip() for x in line.split("|")]
    if name.lower() in seen:
        continue
    seen.add(name.lower())
    items.append({"name": name, "url": url, "plan": plan, "price": float(price), "cycle": cycle, "category": cat})

out = pathlib.Path(__file__).resolve().parent.parent / "src" / "catalog.json"
out.write_text(json.dumps(items, indent=1))
print(len(items), "services ->", out)
