# Local OCR Receipt Flow Design

## Intent

Use Emmy for local receipt extraction without CPU vision-model latency: PaddleOCR reads images, Qwen 3B structures the recognized text, and Borton retains Gemini as the fallback.

## Architecture

A private Emmy OCR service accepts one image at a time over the existing trusted network. It:

1. Uses PaddleOCR with oneDNN disabled to produce recognized lines.
2. Sends only OCR text to local `qwen2.5vl:3b` through Ollama.
3. Validates merchant, date, total, currency, and optional card suffix against Borton’s existing receipt schema.

## Contract and Fallback

Borton authenticates with a shared bearer token stored only in Emmy and Borton environment files; Emmy also binds only to the trusted LAN address. Every image extraction path uses Emmy first: Telegram image handling, browser uploads, persisted review jobs, and queued web AI receipt work.

`POST /extract` accepts one JPEG, PNG, WebP, HEIC, or HEIF image up to Borton’s existing upload limit. It returns the existing normalized multi-receipt array. Merchant, date, total, currency, and card suffix stay optional exactly as in Borton’s current extractor; Borton validates and applies its configured-currency rules unchanged.

The service returns 400 for unsupported input, 401 for invalid token, 422 for a parse that fails schema validation, and 503 for transient OCR/Qwen failure. Borton attempts Emmy once per queued job, then falls back to Gemini for 503, timeout, malformed response, or network failure. It does not fall back for 400/401/422. Telegram sends its in-memory image directly; neither Emmy nor Telegram adds image persistence.

## Progress

Emmy runs extraction as a private asynchronous job. Borton creates one job per image and polls safe status: queued, OCR, text structuring, validation, ready, or failed. Each terminal result includes elapsed milliseconds. Borton stores only job ID, stage, timing, and schema result; it displays the current stage and elapsed processing time in the review queue and active panel. Emmy still keeps no image bytes after the active request.
4. Returns structured result or a retryable failure.

Borton sends receipt extraction to Emmy first. On network/OCR/parse failure, it uses Gemini unchanged. No local result writes to Actual without the existing review confirmation.

## Operations

Run the OCR service as a systemd unit on Emmy. Bind to Emmy’s trusted LAN address only. Keep PaddleOCR and Qwen models on Emmy. Preserve original receipt bytes in Borton’s existing private queue; the OCR service retains no images or request logs.

## Verification

Benchmark the Shoppers receipt end-to-end through the service, confirm safe fallback, validate response schema, check that no image is persisted on Emmy, and exercise Borton’s review path without applying a financial write.
