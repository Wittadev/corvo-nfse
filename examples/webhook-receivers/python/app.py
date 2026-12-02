import hashlib
import hmac
import os
import time
from flask import Flask, jsonify, request

app = Flask(__name__)
WEBHOOK_SECRET = os.environ.get("CONCEITO_WEBHOOK_SECRET", "")
TOLERANCE_SEC = 300


def verify_webhook_signature(raw_body: bytes, header: str | None, secret: str) -> bool:
    if not header or not secret:
        return False
    parts = dict(item.split("=", 1) for item in header.split(",") if "=" in item)
    try:
        timestamp = int(parts.get("t", ""))
    except ValueError:
        return False
    signature = parts.get("v1", "").lower()
    if not signature or abs(int(time.time()) - timestamp) > TOLERANCE_SEC:
        return False
    signed_payload = f"{timestamp}.".encode("utf-8") + raw_body
    expected = hmac.new(secret.encode("utf-8"), signed_payload, hashlib.sha256).hexdigest()
    return hmac.compare_digest(signature, expected)


@app.post("/webhooks/conceito-fiscal")
def handle_webhook():
    raw_body = request.get_data()
    sig_header = request.headers.get("X-Conceito-Signature")
    if not verify_webhook_signature(raw_body, sig_header, WEBHOOK_SECRET):
        return jsonify({"error": "invalid_signature"}), 401

    event_id = request.headers.get("X-Conceito-Event-Id")
    event_type = request.headers.get("X-Conceito-Event-Type")
    # Deduplique por event_id antes de processar
    return jsonify({"received": True, "eventId": event_id, "eventType": event_type}), 200


if __name__ == "__main__":
    app.run(port=4001)
