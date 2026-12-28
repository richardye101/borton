#!/usr/bin/env python3
"""Private, in-memory receipt OCR endpoint backed by Ollama vision."""
import base64
import datetime as dt
import hmac
import io
import json
import math
import os
import re
import secrets
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from PIL import Image, ImageOps, UnidentifiedImageError
from pillow_heif import register_heif_opener

register_heif_opener()

MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_EDGE = 800
CROP_WIDTH = 0.8
IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"}
MAX_MULTIPART_OVERHEAD = 128 * 1024
TOKEN = os.environ["RECEIPT_OCR_TOKEN"]
HOST = os.environ.get("RECEIPT_OCR_HOST", "10.88.111.32")
PORT = int(os.environ.get("RECEIPT_OCR_PORT", "8765"))
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://10.88.111.32:11434/api/chat")
OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL", "qwen3.5:9b-q4_K_M")
OLLAMA_TIMEOUT = int(os.environ.get("OLLAMA_TIMEOUT", "600"))
JOBS = {}
JOB_LOCK = threading.Lock()
JOB_SLOT = threading.BoundedSemaphore(4)

SCHEMA = {
    "type": "object",
    "properties": {
        "receipts": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "merchant": {"type": "string"},
                    "date": {"type": "string"},
                    "total": {"type": "number"},
                    "currency": {"type": "string"},
                    "subtotal": {"type": "number"},
                    "tax": {"type": "number"},
                    "card_last4": {"type": "string"},
                    "line_items": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "name": {"type": "string"},
                                "quantity": {"type": "number"},
                                "unit_price": {"type": "number"},
                                "total": {"type": "number"},
                            },
                            "required": ["name", "total"],
                            "additionalProperties": False,
                        },
                    },
                },
            "required": ["merchant", "date", "total", "currency", "card_last4", "line_items"],
                "additionalProperties": False,
            },
        },
    },
    "required": ["receipts"],
    "additionalProperties": False,
}

PROMPT = (
    "Read this full receipt image and return its structured purchase data. "
    "It is an Ontario, Canada purchase: use CAD unless another currency is clearly printed. "
    "Return exactly one entry for the one receipt. Use its printed grand total. "
    "Read the purchase date from the receipt and normalize it as YYYY-MM-DD; do not use the photo's metadata date. "
    "If the printed purchase date cannot be read, return an empty date string. "
    "Return the last four card digits only when clearly printed; otherwise return an empty card_last4 string. "
    "Include each purchased item and its final printed line total, including quantity. "
    "Report quantity and unit price only when clearly printed; never infer quantity from a department, "
    "style, or item code. Exclude subtotal, tax, tips, discounts, and coupons from item lines. "
    "Return printed subtotal and tax when present; do not infer them from the total. "
    "Return an empty line_items array only when no purchased items can be read. "
    "Do not guess or silently correct illegible values."
)


class RequestError(Exception):
    pass


class ValidationError(Exception):
    pass


class BusyError(Exception):
    pass


class ReceiptJob:
    def __init__(self):
        self.stage = "queued"
        self.started_at = None
        self.completed_at = None
        self.started_monotonic = None
        self.completed_monotonic = None
        self.result = None
        self.error = None

    def advance(self, stage):
        if self.started_at is None:
            self.started_at = dt.datetime.now(dt.UTC).isoformat().replace("+00:00", "Z")
            self.started_monotonic = time.monotonic()
        self.stage = stage

    def ready(self, result):
        self.stage = "ready"
        self.result = result
        self.completed_at = dt.datetime.now(dt.UTC).isoformat().replace("+00:00", "Z")
        self.completed_monotonic = time.monotonic()

    def failed(self, error):
        self.stage = "failed"
        self.error = error
        self.completed_at = dt.datetime.now(dt.UTC).isoformat().replace("+00:00", "Z")
        self.completed_monotonic = time.monotonic()

    def snapshot(self):
        if self.started_monotonic is None:
            elapsed_ms = 0
        else:
            elapsed_ms = round(1000 * ((self.completed_monotonic or time.monotonic()) - self.started_monotonic))
        return {"stage": self.stage, "startedAt": self.started_at, "completedAt": self.completed_at, "elapsedMs": elapsed_ms, "result": self.result, "error": self.error}


def is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def validate_response(payload):
    if not isinstance(payload, dict) or set(payload) != {"receipts"} or not isinstance(payload["receipts"], list):
        raise ValidationError("Model response must contain a receipts array.")
    if len(payload["receipts"]) != 1:
        raise ValidationError("Model response must contain exactly one receipt.")
    receipts = []
    fields = {"merchant", "date", "total", "currency", "subtotal", "tax", "card_last4", "line_items"}
    for source in payload["receipts"]:
        if not isinstance(source, dict) or not {"merchant", "total"} <= set(source) or not set(source) <= fields:
            raise ValidationError("Receipt does not match the normalized schema.")
        receipt = dict(source)
        if not isinstance(receipt["merchant"], str) or not receipt["merchant"].strip() or not is_number(receipt["total"]) or receipt["total"] <= 0:
            raise ValidationError("Receipt merchant and total are invalid.")
        receipt["merchant"] = receipt["merchant"].strip()
        raw_date = receipt.get("date", "")
        if not isinstance(raw_date, str):
            raise ValidationError("Receipt date is invalid.")
        try:
            receipt["date"] = dt.date.fromisoformat(raw_date).isoformat() if raw_date else ""
        except ValueError:
            receipt["date"] = ""
        receipt["card_last4"] = receipt.get("card_last4", "")
        currency = receipt.get("currency") or "CAD"
        if not isinstance(currency, str) or not re.fullmatch(r"[A-Z]{3}", currency):
            raise ValidationError("Receipt currency is invalid.")
        receipt["currency"] = currency
        if "card_last4" in receipt and (not isinstance(receipt["card_last4"], str) or (receipt["card_last4"] and not re.fullmatch(r"\d{4}", receipt["card_last4"]))):
            raise ValidationError("Receipt card suffix is invalid.")
        for key in ("subtotal", "tax"):
            if key in receipt and not is_number(receipt[key]):
                raise ValidationError(f"Receipt {key} is invalid.")
        items = receipt.get("line_items", [])
        if not isinstance(items, list):
            raise ValidationError("Receipt line items are invalid.")
        for item in items:
            if not isinstance(item, dict) or not {"name", "total"} <= set(item) or not set(item) <= {"name", "quantity", "unit_price", "total"}:
                raise ValidationError("Receipt line item is invalid.")
            if not isinstance(item["name"], str) or not item["name"].strip() or not is_number(item["total"]):
                raise ValidationError("Receipt line item values are invalid.")
            for key in ("quantity", "unit_price"):
                if key in item and not is_number(item[key]):
                    raise ValidationError(f"Receipt line item {key} is invalid.")
        receipt["line_items"] = items
        warnings = []
        if not receipt["date"]:
            warnings.append("Purchase date could not be read; verify it against the receipt.")
        if not items:
            warnings.append("No purchased item lines were extracted; verify them against the receipt.")
        subtotal = receipt.get("subtotal")
        tax = receipt.get("tax")
        if subtotal is not None and tax is not None and abs(round(subtotal + tax, 2) - round(receipt["total"], 2)) > 0.02:
            warnings.append("Subtotal plus tax does not equal the receipt total.")
        if subtotal is not None and subtotal > 0:
            if not items:
                warnings.append("The receipt shows a subtotal but no item lines were extracted.")
            elif abs(round(sum(item["total"] for item in items), 2) - round(subtotal, 2)) > 0.02:
                warnings.append("Item line totals do not equal the printed subtotal.")
        for item in items:
            if "quantity" in item and "unit_price" in item and abs(round(item["quantity"] * item["unit_price"], 2) - round(item["total"], 2)) > 0.02:
                warnings.append(f"Quantity times unit price does not equal the line total for {item['name']}.")
        receipt["review_warnings"] = warnings
        receipts.append(receipt)
    return {"receipts": receipts}


def parse_model_json(response):
    response = response.strip()
    if response.startswith("```"):
        response = re.sub(r"^```(?:json)?\s*|\s*```$", "", response, flags=re.IGNORECASE)
    try:
        return json.loads(response)
    except json.JSONDecodeError as exc:
        raise ValidationError("Model returned invalid JSON.") from exc


def read_image(headers, body):
    content_type = headers.get("Content-Type", "")
    match = re.fullmatch(r'multipart/form-data;\s*boundary=(?:"([^"]+)"|([^;\s]+))', content_type, re.IGNORECASE)
    if not match:
        raise RequestError("Content-Type must be multipart/form-data.")
    boundary = (match.group(1) or match.group(2)).encode()
    parts = body.split(b"--" + boundary)
    image_parts = []
    for part in parts[1:-1]:
        if not part.startswith(b"\r\n"):
            continue
        headers_raw, separator, data = part[2:].partition(b"\r\n\r\n")
        if not separator or not data.endswith(b"\r\n"):
            continue
        part_headers = {}
        for line in headers_raw.split(b"\r\n"):
            key, colon, value = line.partition(b":")
            if colon:
                part_headers[key.decode("ascii", "ignore").lower()] = value.decode("ascii", "ignore").strip()
        disposition = part_headers.get("content-disposition", "")
        media_type = part_headers.get("content-type", "").lower()
        if 'name="image"' in disposition and "filename=" in disposition:
            image_parts.append((media_type, data[:-2]))
    if len(image_parts) != 1:
        raise RequestError("Provide exactly one image field named image.")
    media_type, image = image_parts[0]
    if media_type not in IMAGE_TYPES:
        raise RequestError("Unsupported image type. Use JPEG, PNG, WebP, HEIC, or HEIF.")
    if not image or len(image) > MAX_IMAGE_BYTES:
        raise RequestError("Receipt image is empty or exceeds the 10 MB limit.")
    return image


def prepare_image(image_bytes):
    try:
        with Image.open(io.BytesIO(image_bytes)) as source:
            image = ImageOps.exif_transpose(source)
            image.load()
            width, height = image.size
            crop_width = max(1, round(width * CROP_WIDTH))
            left = (width - crop_width) // 2
            image = image.crop((left, 0, left + crop_width, height))
            image.thumbnail((MAX_IMAGE_EDGE, MAX_IMAGE_EDGE), Image.Resampling.LANCZOS)
            if image.mode != "RGB":
                image = image.convert("RGB")
            output = io.BytesIO()
            image.save(output, format="JPEG", quality=90, optimize=True)
            return output.getvalue()
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise RequestError("Image data is invalid.") from exc


def extract_with_qwen(image_bytes):
    request_body = {
        "model": OLLAMA_MODEL,
        "messages": [{"role": "user", "content": PROMPT, "images": [base64.b64encode(image_bytes).decode("ascii")]}],
        "format": SCHEMA,
        "stream": False,
        "think": False,
        "options": {"temperature": 0, "num_predict": -1},
    }
    request = urllib.request.Request(OLLAMA_URL, data=json.dumps(request_body).encode(), headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(request, timeout=OLLAMA_TIMEOUT) as response:
            body = json.loads(response.read())
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, json.JSONDecodeError) as exc:
        raise RuntimeError("Receipt extraction is temporarily unavailable (503).") from exc
    content = body.get("message", {}).get("content") if isinstance(body, dict) else None
    if not isinstance(content, str) or not content.strip():
        raise RuntimeError("Receipt extraction is temporarily unavailable (503).")
    return parse_model_json(content)


def set_job_stage(job_id, stage):
    with JOB_LOCK:
        JOBS[job_id].advance(stage)


def run_job(job_id, image_bytes):
    try:
        set_job_stage(job_id, "ocr")
        extracted = extract_with_qwen(image_bytes)
        set_job_stage(job_id, "validating")
        result = validate_response(extracted)
        with JOB_LOCK:
            JOBS[job_id].ready(result)
    except ValidationError as exc:
        with JOB_LOCK:
            JOBS[job_id].failed(str(exc))
    except Exception:
        with JOB_LOCK:
            JOBS[job_id].failed("Receipt extraction is temporarily unavailable (503).")
    finally:
        JOB_SLOT.release()


def enqueue_job(image_bytes):
    if not JOB_SLOT.acquire(blocking=False):
        raise BusyError("Receipt extraction is busy (503).")
    job_id = secrets.token_urlsafe(16)
    with JOB_LOCK:
        JOBS[job_id] = ReceiptJob()
    threading.Thread(target=run_job, args=(job_id, image_bytes), daemon=True).start()
    return job_id


def job_snapshot(job_id):
    with JOB_LOCK:
        job = JOBS.get(job_id)
        return job.snapshot() if job else None


class Handler(BaseHTTPRequestHandler):
    server_version = "ReceiptOCR/2"

    def log_message(self, format, *args):
        pass

    def authorized(self):
        authorization = self.headers.get("Authorization", "")
        return authorization.startswith("Bearer ") and hmac.compare_digest(authorization[7:], TOKEN)

    def respond(self, status, payload):
        encoded = json.dumps(payload, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self):
        if self.path == "/health":
            self.respond(200, {"status": "ok"})
            return
        if not self.path.startswith("/jobs/"):
            self.respond(404, {"error": "Not found."})
            return
        if not self.authorized():
            self.respond(401, {"error": "Unauthorized."})
            return
        status = job_snapshot(self.path.removeprefix("/jobs/"))
        self.respond(200, status) if status else self.respond(404, {"error": "Job not found."})

    def do_POST(self):
        if self.path != "/extract":
            self.respond(404, {"error": "Not found."})
            return
        if not self.authorized():
            self.respond(401, {"error": "Unauthorized."})
            return
        try:
            length = int(self.headers.get("Content-Length", ""))
            if length < 1 or length > MAX_IMAGE_BYTES + MAX_MULTIPART_OVERHEAD:
                raise RequestError("Request body is invalid or exceeds the 10 MB limit.")
            body = self.rfile.read(length)
            if len(body) != length:
                raise RequestError("Request body is incomplete.")
            image = prepare_image(read_image(self.headers, body))
            job_id = enqueue_job(image)
        except RequestError as exc:
            self.respond(400, {"error": str(exc)})
        except BusyError as exc:
            self.respond(503, {"error": str(exc)})
        else:
            self.respond(202, {"id": job_id})


def main():
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()


if __name__ == "__main__":
    main()
