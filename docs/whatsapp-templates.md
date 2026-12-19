# Message templates

WhatsApp only allows business-initiated messages through **pre-approved templates**, and Indian SMS needs
**DLT-registered templates**. Create these exactly as written; the variable order matters.

## WhatsApp (Meta Business Manager → WhatsApp Manager → Message templates)

### `review_request` — category: Marketing *(Utility is usually rejected for review asks)*, language: English (`en`)

Body:
```
Hi {{1}}, thank you for visiting {{2}}! 🙏
How was your experience? It takes 10 seconds to tell us.
```
- `{{1}}` customer name (falls back to "there"), `{{2}}` business name

Button: **Visit website**, type *Dynamic*, text `Rate your visit`, URL:
```
https://ratingbadhao.in/r/{{1}}
```
Sample for `{{1}}`: `sharma-dental-k3x9?t=AbC123xy`

Optional Hindi copy: create the same template name with language `hi` and set `WA_TEMPLATE_LANGUAGE=hi`.

### `bad_review_alert` — category: Utility, language: `en` *(Week 3)*

```
⚠️ New {{1}}-star review for {{2}} from {{3}}:
"{{4}}"
Reply now: {{5}}
```

### `feedback_alert` — category: Utility, language: `en` *(Week 3)*

```
📝 Private feedback ({{1}}★) for {{2}} from {{3}}:
"{{4}}"
See details: {{5}}
```

### `monthly_report` — category: Utility, language: `en`

```
📊 {{1}}: your {{2}} review report
New reviews: {{3}}, average rating: {{4}}★
{{5}}
Full report: {{6}}
```
- `{{1}}` business, `{{2}}` month (e.g. "November 2026"), `{{3}}` review count, `{{4}}` average, `{{5}}` one-line headline, `{{6}}` link.
Sent on the 1st of each month at 9 am IST to businesses on Growth or Multi-branch.

### `password_reset` — category: Utility, language: `en`

```
Hi {{1}}, tap this link to set a new Rating Badhao password:
{{2}}
It works for 30 minutes. If you didn't ask for this, you can ignore this message.
```
- `{{1}}` first name, `{{2}}` reset link (`https://ratingbadhao.in/reset-password?token=...`)

### `order_alert` — category: Utility, language: `en` *(WhatsApp sales agent add-on)*

```
🛒 New {{1}} #{{2}} on WhatsApp from {{3}}:
{{4}}
See it: {{5}}
```
- `{{1}}` "order" or "booking", `{{2}}` order number, `{{3}}` customer, `{{4}}` items and total, `{{5}}` link to Orders

### `chat_handover` — category: Utility, language: `en` *(WhatsApp sales agent add-on)*

```
🙋 {{1}} needs a person on WhatsApp: {{2}}
Reply here: {{3}}
```
- `{{1}}` customer, `{{2}}` why the assistant handed over, `{{3}}` link to the chat

## SMS (MSG91 + DLT)

Register on a DLT portal (Jio/Vodafone/Airtel) as the Principal Entity, register a 6-letter header (e.g. `RTGBDH`),
then register this content template and create a matching MSG91 Flow:

```
Hi ##name##, thanks for visiting ##business##. Please rate your visit: ##link## -RTGBDH
```

Put the Flow id in `MSG91_FLOW_REVIEW_REQUEST`.

## Webhook

In the Meta app → WhatsApp → Configuration, set the callback URL to `https://ratingbadhao.in/api/webhooks/whatsapp`,
the verify token to `WHATSAPP_VERIFY_TOKEN`, and subscribe to the `messages` field. Delivery receipts update
request status, and undeliverable WhatsApp messages fall back to SMS automatically.

### Businesses' own numbers (WhatsApp sales agent)

Customers chat with the **business's own number**, not the Rating Badhao number. Each business number must be on
the WhatsApp Business Platform (Cloud API) in a WhatsApp Business Account that this Meta app can access, with the
app subscribed to that account's webhooks (`POST /{waba-id}/subscribed_apps`). Then, in Rating Badhao →
Sales agent → WhatsApp number, enter the Phone number ID and a permanent system-user token; they are checked with
Meta and stored encrypted. Inbound messages are routed to the business by `phone_number_id`.

To onboard many businesses without manual steps, become a Meta Tech Provider and add Embedded Signup later.

Free-form replies are only allowed within 24 hours of the customer's last message; after that the chat shows a
notice instead of the reply box.
