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
https://app.ratingbadhao.in/r/{{1}}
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
- `{{1}}` first name, `{{2}}` reset link (`https://app.ratingbadhao.in/reset-password?token=...`)

## SMS (MSG91 + DLT)

Register on a DLT portal (Jio/Vodafone/Airtel) as the Principal Entity, register a 6-letter header (e.g. `RTGBDH`),
then register this content template and create a matching MSG91 Flow:

```
Hi ##name##, thanks for visiting ##business##. Please rate your visit: ##link## -RTGBDH
```

Put the Flow id in `MSG91_FLOW_REVIEW_REQUEST`.

## Webhook

In the Meta app → WhatsApp → Configuration, set the callback URL to `https://app.ratingbadhao.in/api/webhooks/whatsapp`,
the verify token to `WHATSAPP_VERIFY_TOKEN`, and subscribe to the `messages` field. Delivery receipts update
request status, and undeliverable WhatsApp messages fall back to SMS automatically.
