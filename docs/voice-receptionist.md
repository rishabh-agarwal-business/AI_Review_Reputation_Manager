# AI voice receptionist (add-on)

Calls to a business's **ExoPhone** (an Exotel virtual number) are answered by an AI receptionist that speaks
Hindi, Hinglish or English, answers from the business's details and catalogue (the same ones as the WhatsApp
sales agent), books appointments, takes messages and can put the caller through to the owner. Businesses forward
their missed and busy calls to the ExoPhone.

```
Caller → business number ─(forwarded)→ ExoPhone → Exotel call flow:
  1. Voicebot applet ──wss──▶ /api/voice/exotel/stream ⇄ OpenAI Realtime (speech to speech)
  2. Passthru applet ──GET──▶ /api/voice/exotel/after-bot
        200 → 3a. Connect applet → owner's phone   (caller asked for a person, the bot was off, or minutes ran out)
        302 → 3b. Hangup
```

## One-time setup

1. **OpenAI**: create an API key with Realtime access. Set `VOICE_API_KEY` (and optionally `VOICE_MODEL`,
   default `gpt-realtime-2.1`).
2. **Stream credentials**: pick a user and a long random password; set `VOICE_STREAM_USER` and
   `VOICE_STREAM_PASSWORD`. Exotel sends them as Basic auth on both URLs; without them every stream is refused.
3. **nginx** (EC2): add the WebSocket location from `infra/ec2/nginx-ratingbadhao.conf` and reload nginx.
   Cloudflare proxies WebSockets as is.
4. **Exotel**: ask Exotel (hello@exotel.com) to enable AgentStream / Voicebot on the account.
5. **WhatsApp templates**: create `call_message` and `call_followup` (see whatsapp-templates.md).

## For each business

1. The owner opens Receptionist and taps **Get my receptionist number**.
2. Buy an ExoPhone in Exotel and build a call flow for it in App Bazaar:
   - **Voicebot** applet, URL
     `wss://VOICE_STREAM_USER:VOICE_STREAM_PASSWORD@ratingbadhao.in/api/voice/exotel/stream?sample-rate=24000`
     (Record on, if you want recordings in the call log).
   - **Passthru** applet, URL `https://VOICE_STREAM_USER:VOICE_STREAM_PASSWORD@ratingbadhao.in/api/voice/exotel/after-bot`,
     synchronous. On **200** go to a **Connect** applet dialling the owner's mobile; on **302** go to **Hangup**.
3. In Rating Badhao, signed in as platform staff, open that business's Receptionist page and save the ExoPhone.
4. The owner switches the receptionist on and forwards calls (the page shows the codes).

## Minutes and costs

Each business gets 300 minutes a month (`VOICE_MINUTES_PER_MONTH`). When they are used up, calls go straight to
the owner through the Passthru 200 branch. Costs per minute are Exotel's call charges plus the OpenAI Realtime
audio tokens; check both price lists before changing the add-on price.

## How a call runs

- Audio is 16-bit mono PCM at 24 kHz both ways (Exotel `sample-rate=24000`, Realtime `audio/pcm` 24000), so
  nothing is resampled. Audio to Exotel goes in 100 ms chunks of whole 20 ms frames.
- The caller can interrupt: on `input_audio_buffer.speech_started` the API sends Exotel `clear` and truncates the
  assistant's audio to what was heard.
- Tools: `book_appointment` (creates a booking in Orders, channel "call"), `take_message`, `transfer_to_person`,
  `end_call`. Hanging up closes the stream; Exotel then runs the Passthru.
- After the call: an AI summary, a WhatsApp alert to the owner for messages and bookings, and (if switched on) a
  WhatsApp follow-up to the caller.
- Calls are capped at 15 minutes.
