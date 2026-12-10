# Local OCR Receipt Flow Plan

**Goal:** Use Emmy PaddleOCR plus Qwen text extraction before Gemini for every Borton receipt image.

**Spec:** `docs/superpowers/specs/2026-12-10-local-ocr-receipt-flow-design.md`

### Task 1: Private Emmy OCR Service

- Create: private Python OCR service and systemd unit on Emmy.
- Test: service request, auth, schema, malformed/transient paths.
- [ ] Implement one-image multipart extraction with PaddleOCR and Qwen 3B text parsing.
- [ ] Bind to trusted LAN, use bearer auth, retain no image bytes, and install systemd unit.
- [ ] Benchmark Shoppers receipt and verify response schema.

### Task 2: Borton Local OCR Adapter

- Modify: receipt extraction provider and configuration.
- Test: local-first ordering, fallback, auth/error classes, every receipt path.
- [ ] Add environment-gated Emmy provider; preserve existing behavior when unset.
- [ ] Route all image extraction paths through local first, Gemini fallback.
- [ ] Run tests, build, review, deploy, and verify read-only extraction.
