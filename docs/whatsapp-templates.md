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
https://<WEB_DOMAIN>/r/{{1}}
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

## SMS (MSG91 + DLT)

Register on a DLT portal (Jio/Vodafone/Airtel) as the Principal Entity, register a 6-letter header (e.g. `RVWMGR`),
then register this content template and create a matching MSG91 Flow:

```
Hi ##name##, thanks for visiting ##business##. Please rate your visit: ##link## -RVWMGR
```

Put the Flow id in `MSG91_FLOW_REVIEW_REQUEST`.

## Webhook

In the Meta app → WhatsApp → Configuration, set the callback URL to `https://<API_DOMAIN>/api/webhooks/whatsapp`,
the verify token to `WHATSAPP_VERIFY_TOKEN`, and subscribe to the `messages` field. Delivery receipts update
request status, and undeliverable WhatsApp messages fall back to SMS automatically.
