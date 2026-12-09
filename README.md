# Pax: setup

## Server
Pax is already connected to your Supabase project **pax** (`qndffjoyewpnatlrpwub`, US East). The tables and login functions are set up, and the project URL and public key are already in `index.html`. `supabase_setup.sql` is a record of the setup, in case you ever rebuild it on a new project.

## Accounts
Accounts use just a **username and password**, with no email. Usernames are 3-20 letters, numbers or `_`. Passwords are stored only as bcrypt hashes. After 5 wrong passwords, an account is locked for 5 minutes. Logins stay active for 60 days. There's no email, so a forgotten password can't be recovered. You can reset it from the Supabase dashboard (table `pax_accounts`).

## Run it
**Download `index.html` and open it in Chrome, Edge or Safari.** Don't open it inside the Claude app's preview, because the preview blocks connections to the server and you won't be able to sign in. You can also upload it to any static host (Netlify Drop, GitHub Pages, your own site).

## Shared brain, growing network, web search
- **One shared brain:** everything any account teaches Pax trains the same brain on the server, and every open copy of Pax picks up new lessons about every 12 seconds. Chats stay private to each account, but facts you teach can come out when someone else asks.
- **No reset:** there's no button to erase Pax's brain.
- **Self-expanding:** Pax starts with 20 hidden neurons and grows 2 more for every 150 new words it learns, up to 40. It can know up to 5,000 words.
- **Looks things up first:** when you ask a question, Pax (1) searches the whole web (Tavily search, plus Wikipedia) through the `pax-search` function on your server and reads the top websites, (2) answers from what those pages say, then (3) trains on what it just looked up. No other AI writes its answers. Questions about Pax or about you come from memory. With no internet, it answers from what it already learned. The online page can't search the web.

## Works offline
- **Everything Pax looks up is learned.** Every web result it finds, up to 4 per search and about 3,000 characters each, trains the brain and is shared with every account.
- **A copy of the brain is kept on your device.** If you open index.html with no internet while signed in, Pax starts from that copy and still answers with everything it knows, including what it found on the web before.
- **Learning offline:** whatever you teach it offline is saved on the device. Within about 15 seconds of the internet coming back, it uploads to the shared brain. Chats you have while offline are kept on that device only.

## Smarter answers
- **Answers from several sources:** for a question, Pax picks the best 1–3 sentences across all the websites it read and skips repeats and ads. For specific questions ("how tall…", "when…", "how many…") it gives one short, direct answer that contains the number or date.
- **"Tell me more"** gives the next best sentences on the last thing it looked up.
- **Remembers its answers:** ask the same question again and it answers instantly, even offline.
- **"What do you know about …"** lists what it has learned about a topic.
- **Words** (free dictionary services, no key): "what does ephemeral mean?", "another word for happy", "what rhymes with cat?", "how do you spell definately?"

## Timers, alarms, reminders and weather (like Alexa)
- **Timers:** "set a timer for 5 minutes", "set a pizza timer for 12 minutes", "how much time is left?", "cancel all timers"
- **Alarms:** "wake me up at 7:30 am", "set an alarm for 6 pm"
- **Reminders:** "remind me in 10 minutes to check the oven", "remind me to call mom at 5 pm"
- When one goes off, Pax beeps, says it out loud, shows a **Stop** button and posts a message. Timers are saved in your browser, so they survive a reload (keep the page open for them to ring).
- **Weather** (from Open-Meteo, free, no key): "what's the weather?", "will it rain tomorrow?", "do I need a jacket?", "what's the weather this week?", "weather in Pittsburgh tomorrow". Set your city once with "my city is Pittsburgh, PA" (or allow location access).

## Math and small talk
Pax works math out exactly, with no AI and no web search:
- **Arithmetic:** "what is 5 plus 3", "seven times eight", "(4 + 6) * 3 - 2"
- **Percents, powers, roots, factorials:** "15% of 80", "2^10", "3 cubed", "square root of 144", "5!"
- **Equations:** "solve 2x + 3 = 11", "x^2 = 49"
- **Unit conversions:** "convert 10 miles to km", "100 f to c", "72 kg in pounds", "3 cups to ml"

It also remembers your name ("my name is …"), knows the time and date, and understands follow-up questions like "how tall is it?".

## Learning log
The **Learning log** button opens a bar on the right side of the screen showing each training step live: the 2 words it read, the word it should guess, how wrong it was (loss), and which weights changed.

## Folders
Click **+ Folder** in the left sidebar to make a folder, and name it. To put a chat in a folder, drag it onto the folder, or click 📁 on the chat and pick a folder. Click a folder to open or close it. Its **+** starts a new chat inside it, ✎ renames it, and 🗑 (click twice) deletes it. Deleting a folder keeps its chats. With an account, folders are saved on your server. In guest mode and on the online page they're saved in that browser.

## More web searches (optional)
Pax searches with Tavily's free "keyless" mode, which is rate-limited. For more searches, get a free Tavily key at app.tavily.com (1,000 searches a month, no card). Then add it in Supabase under **Edge Functions → Secrets** as `TAVILY_API_KEY`.

## Chats
Click **+ New chat** in the left sidebar to start a new chat. Click a chat to open it, ✎ to rename it, and 🗑 twice to delete it. New chats are named after your first message. Every chat teaches the same Pax brain, so something you tell it in one chat, it can answer in another.

## Files & images
Click the paperclip, paste, or drag files onto the page. Pax reads the words out of them and trains on them:
- text files (.txt, .md, .csv, .json, code), .html, **.pdf**, and **.docx** (Word)
- **images**: Pax shows them in the chat and reads any words in them (OCR). The image reader downloads once the first time you use it.
Image previews are saved with your chat history. The text read from each file is saved to your account as training data.

## How Pax works
- **The brain:** a small neural network that runs in your browser. It reads the last 2 words (each word has a 12-number "meaning"), passes them through 20 hidden neurons, and guesses the next word. It knows up to 2,500 words.
- **Training:** every message you send and every text you import is turned into examples of "these 2 words → next word". The network is trained on them with backpropagation. It never uses Pax's own replies or any outside data.
- **The background:** the live network. Blue lines are positive weights and orange lines are negative ones. Lines that just changed light up, and dots travel along the connections being updated. The right column shows Pax's current guess for each word. The **Learning log** shows the exact weights changing.
- **Replies:** Pax mixes the network's guesses with a simple memory of which words followed which. It's meant to be dumb, so expect fun nonsense until you've taught it a few thousand words.
- **Saving:** the brain, your chats and your imported texts are saved to your username's account in Supabase. Guest mode saves only in that browser.

## Voice chat
- Click the 🎤 in the message box to ask one question out loud. Pax answers in text and says it out loud.
- Click **🎙 Voice** for hands-free chat. Pax listens, answers out loud, then listens again. Say "stop" or click **End voice chat** to finish.
- It needs Chrome, Edge or Safari, plus permission to use the microphone.

## Smarter answers (v3)
- It connects facts: "my dog is named Max" + "Max is 5 years old" → "how old is my dog?" → "Max is 5 years old."
- It answers yes/no questions about what you told it: "is my dog named Bixby?" → "No. Your dog is named Max."
- It solves word problems: "I had 10 balloons, 3 popped and I bought 5 more" → 10 − 3 + 5 = 12.
- It does date math: days until Christmas or Thanksgiving, what day July 4 falls on, the date in 10 days or 100 days ago, and leap years.
- If you ask about yourself and it doesn't know yet, it asks you to tell it instead of searching the web.
- The logo has no white box behind it.

## Pax's library (training)
- Pax has a library: the start of about 10,000 of Wikipedia's most important ("vital") articles. It uses Simple English Wikipedia where it can, plus the normal English Wikipedia.
- The server builds it with the `pax-study` edge function and stores it in the `pax_knowledge` table. A `pg_cron` job reads the articles in batches.
- The first time Pax opens, it downloads the library and keeps it on the device, so it can answer from it instantly, even offline. It only searches the web for things the library doesn't cover, or for news, "current" questions and prices.
- When nobody is chatting, Pax studies the library a few sentences at a time and trains its neural network on them. The 📚 chip shows how much it has studied, and the progress is saved in the shared brain.

## 🥽 HUD / VR (Iron Man mode)
- Click **🥽 HUD** at the top. In the Meta Quest browser the button says **🥽 Enter VR**. It opens mixed reality, so you still see your room through passthrough, with floating widgets:
  - **Pax // Comms** (the chat), **Neural net** (the live network), **Learning log** and **Status** (time, timers, library).
- **Dock buttons:**
  - 🎤 **Talk**: hands-free voice chat. You can also press **A** on the controller.
  - ⌨ **Type**: opens the Quest keyboard.
  - ⛑ **Helmet / 🏠 Room**: in Helmet mode the widgets follow your head; in Room mode they stay where you put them.
  - ▦ **Widgets**: show or hide each widget, or reset the layout.
  - ✕ **Exit**
- **Moving widgets:** point and hold the trigger (or pinch with your hand) to grab one and move it. The thumbstick pushes it nearer or farther. Pax remembers your layout.
- **On a phone, tablet or laptop**, Pax shows your camera behind the widgets, so you see through it like a helmet visor. Use 📷 **Camera** to turn it on or off. Drag to look around, drag widgets to move them, and press Esc to leave.
- **Pax's own ears:** browsers without speech recognition (like the Quest browser) use a small Whisper speech-to-text model that runs on the device. It's a one-time download of about 40 MB.

## ⚙️ Settings & cloud mode
- **⚙️ Settings** sits above **+ New chat**. It holds the brain stats, the tools (learning log, HUD, voice chat, import text), your account, and the run options.
- **Where Pax runs:**
  - **💻 On this device:** the normal mode. Works offline.
  - **☁️ In the cloud:** the `pax-cloud` edge function runs Pax's brain on the server. It loads the same model code as the site, the shared brain and the library. It answers, trains on what you say and on what it looks up, pulls in lessons from other accounts, and saves the shared brain every couple of minutes. Your device doesn't train, doesn't study, and doesn't download the library. Timers, alarms, weather and voice still run on the device. Cloud mode needs an account, and if the cloud doesn't answer, Pax answers on the device.
- **Animate the neural network:** turn this off to save battery.
