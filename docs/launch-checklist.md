# Launch checklist (Week 4: first 5 pre-sold customers)

## Accounts and approvals (start these first; they take days)
- [ ] Google Cloud project + OAuth consent screen (published, `business.manage` scope) + **GBP API access approved**
- [ ] Meta Business verified, WhatsApp number on Cloud API, templates `review_request`, `bad_review_alert`, `feedback_alert`, `monthly_report` approved
- [ ] DLT registration (entity, header, content template) + MSG91 Flow for SMS fallback
- [ ] Cashfree account activated (KYC), Subscriptions enabled, live keys in `.env` with `CASHFREE_ENV=production`, webhook added
- [ ] GST registration details for invoices (`BILLING_*` values)
- [ ] LLM API key with a monthly spend limit

## Before onboarding customers
- [ ] Production deploy healthy; `https://ratingbadhao.in/api/health` returns ok
- [ ] Sign up as a test business end to end: Google connect → link branch → send a request to your own phone →
      rate 5★ (lands on Google) and 2★ (private feedback + owner alert) → AI draft → post reply → pay ₹1 test plan → invoice
- [ ] You are platform admin and can see the business in `/admin`

## Per pre-sold customer (≈30 minutes on site)
1. Create their account with them on their phone; owner's WhatsApp number for alerts.
2. Connect Google with the account that owns their listing; link each branch.
3. Add front-desk staff; send each staff member their link on WhatsApp and bookmark it on the counter phone.
4. Print the QR card; write the NFC link to their tap card.
5. Settings: reply tone, language (Hinglish works well for most local businesses), sign-off name.
6. Send 3 requests together to recent happy customers so they see it work.
7. In `/admin`, extend the trial if you agreed to a free first month; collect the setup fee separately.
