"""Automated Serverless Invoice & PDF Generation — Azure Functions (Python v2).

The whole backend is three functions in one Consumption-plan Function App:

  1. SubmitInvoice  POST /api/invoices
     Validates, mints an invoiceId, records status=queued in Table Storage,
     drops one JSON message on Queue Storage and returns 202 immediately.
     It never generates a PDF itself — that is what makes this event-driven.

  2. GeneratePdf    Queue trigger on `invoice-requests`
     The background worker. status=processing -> fpdf2 PDF -> private Blob
     Storage -> status=ready. Idempotent: if the blob already exists (queue
     redelivery), it skips regeneration. On error it marks status=failed and
     re-raises, so the queue runtime retries (5 attempts) and then moves the
     message to the poison queue `invoice-requests-poison`.

  3. GetStatus      GET /api/invoices/{invoiceId}/status
     Reads the job row from Table Storage. When ready it returns a fresh
     15-minute, read-only SAS URL for the private blob — the container is
     never public and the SAS is generated per request, never stored.

Configuration (Function App settings / local.settings.json, never in Git):
  AzureWebJobsStorage  storage connection string (queue + blob + table)
  INVOICE_QUEUE        default "invoice-requests"
  INVOICE_CONTAINER    default "invoices" (private)
  INVOICE_TABLE        default "InvoiceJobs"
  SAS_EXPIRY_MINUTES   default 15

Logs go to Application Insights automatically (logging.info below shows up
as traces; request/dependency telemetry is collected by the runtime).
"""

from __future__ import annotations

import base64
import json
import logging
import os
import time
from datetime import datetime, timedelta, timezone

import azure.functions as func
from azure.core import MatchConditions
from azure.core.exceptions import ResourceExistsError, ResourceNotFoundError
from azure.data.tables import TableServiceClient, UpdateMode
from azure.storage.blob import BlobSasPermissions, BlobServiceClient, generate_blob_sas
from azure.storage.queue import QueueServiceClient

from shared.pdf import generate_invoice_pdf
from shared.validation import validate_invoice

app = func.FunctionApp(http_auth_level=func.AuthLevel.ANONYMOUS)

QUEUE_NAME = os.environ.get("INVOICE_QUEUE", "invoice-requests")
CONTAINER_NAME = os.environ.get("INVOICE_CONTAINER", "invoices")
TABLE_NAME = os.environ.get("INVOICE_TABLE", "InvoiceJobs")
SAS_EXPIRY_MINUTES = int(os.environ.get("SAS_EXPIRY_MINUTES", "15"))
MAX_BODY_BYTES = 64 * 1024  # queue message limit; reject before validating


# ---------------------------------------------------------------------------
# Storage clients (created lazily so importing this module stays cheap and
# the shared validation/PDF modules remain testable without Azure).
# ---------------------------------------------------------------------------

def _connection_string():
    conn = os.environ.get("AzureWebJobsStorage", "")
    if not conn:
        raise RuntimeError("AzureWebJobsStorage app setting is not configured.")
    return conn


def _table_client():
    client = TableServiceClient.from_connection_string(_connection_string())
    table = client.get_table_client(TABLE_NAME)
    table.create_table_if_not_exists()
    return table


def _queue_client():
    client = QueueServiceClient.from_connection_string(_connection_string())
    queue = client.get_queue_client(QUEUE_NAME)
    try:
        queue.create_queue()
    except ResourceExistsError:
        pass
    return queue


def _blob_service():
    return BlobServiceClient.from_connection_string(_connection_string())


def _container_client():
    container = _blob_service().get_container_client(CONTAINER_NAME)
    try:
        container.create_container()  # private by default — never public
    except ResourceExistsError:
        pass
    return container


def _now_iso():
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _partition_key(invoice_id):
    """INV-20261212-0001 -> '2026-12-12' (the invoice date partition)."""
    try:
        stamp = invoice_id.split("-")[1]
        return f"{stamp[0:4]}-{stamp[4:6]}-{stamp[6:8]}"
    except (IndexError, AttributeError):
        return datetime.now(timezone.utc).date().isoformat()


def _blob_name(invoice_id):
    """Blob name inside the private `invoices` container: YYYY/MM/<id>.pdf,
    so the full path reads invoices/YYYY/MM/<id>.pdf."""
    partition = _partition_key(invoice_id)  # YYYY-MM-DD
    return f"{partition[0:4]}/{partition[5:7]}/{invoice_id}.pdf"


def _set_status(invoice_id, status, **fields):
    entity = {
        "PartitionKey": _partition_key(invoice_id),
        "RowKey": invoice_id,
        "status": status,
        **fields,
    }
    _table_client().upsert_entity(entity, mode=UpdateMode.MERGE)


def _next_invoice_id(table):
    """INV-YYYYMMDD-NNNN with a per-day counter row in Table Storage.

    Optimistic concurrency (etag) with retries so two simultaneous submits
    cannot mint the same id.
    """
    today = datetime.now(timezone.utc).date()
    partition = today.isoformat()
    stamp = today.strftime("%Y%m%d")
    for _ in range(10):
        try:
            counter = table.get_entity(partition_key=partition, row_key="__counter__")
            seq = int(counter.get("seq", 0)) + 1
            table.update_entity(
                {
                    "PartitionKey": partition,
                    "RowKey": "__counter__",
                    "seq": seq,
                    "etag": counter["etag"],
                },
                mode=UpdateMode.REPLACE,
                etag=counter["etag"],
                match_condition=MatchConditions.IfNotModified,
            )
        except ResourceNotFoundError:
            seq = 1
            try:
                table.create_entity(
                    {"PartitionKey": partition, "RowKey": "__counter__", "seq": seq}
                )
            except ResourceExistsError:
                continue  # someone else created it first; retry as an update
        except Exception:  # etag conflict under contention: re-read and retry
            continue
        return f"INV-{stamp}-{seq:04d}"
    raise RuntimeError("Could not allocate an invoice id.")


def _json_response(payload, status_code=200):
    return func.HttpResponse(
        json.dumps(payload), status_code=status_code, mimetype="application/json"
    )


# ---------------------------------------------------------------------------
# 1. SubmitInvoice — HTTP trigger
# ---------------------------------------------------------------------------

@app.route(route="invoices", methods=["POST"])
def submit_invoice(req: func.HttpRequest) -> func.HttpResponse:
    body = req.get_body() or b""
    if len(body) > MAX_BODY_BYTES:
        return _json_response(
            {"error": "validation_failed", "fields": {"body": "Request is too large."}}, 400
        )
    try:
        data = json.loads(body.decode("utf-8")) if body else {}
    except (ValueError, UnicodeDecodeError):
        return _json_response(
            {"error": "validation_failed", "fields": {"body": "Body must be valid JSON."}}, 400
        )

    cleaned, errors = validate_invoice(data)
    if errors:
        return _json_response({"error": "validation_failed", "fields": errors}, 400)

    try:
        table = _table_client()
        invoice_id = _next_invoice_id(table)
        cleaned["invoiceId"] = invoice_id
        # Record the job first, then enqueue: the status endpoint can answer
        # "queued" even before the worker picks the message up.
        table.create_entity(
            {
                "PartitionKey": _partition_key(invoice_id),
                "RowKey": invoice_id,
                "status": "queued",
                "createdAt": _now_iso(),
                "blobPath": f"{CONTAINER_NAME}/{_blob_name(invoice_id)}",
            }
        )
        # Queue Storage + the Functions queue trigger use base64 messages
        # (see host.json messageEncoding). One message = one invoice.
        message = base64.b64encode(json.dumps(cleaned).encode("utf-8")).decode("ascii")
        _queue_client().send_message(message)
    except Exception:
        logging.exception("SubmitInvoice failed")
        return _json_response(
            {
                "error": "submit_failed",
                "message": "Could not queue the invoice. Please try again.",
            },
            500,
        )

    logging.info("InvoiceSubmitted invoiceId=%s", invoice_id)
    return _json_response(
        {
            "invoiceId": invoice_id,
            "status": "queued",
            "statusUrl": f"/api/invoices/{invoice_id}/status",
        },
        202,
    )


# ---------------------------------------------------------------------------
# 2. GeneratePdf — Queue trigger (the background worker)
# ---------------------------------------------------------------------------

@app.queue_trigger(arg_name="msg", queue_name=QUEUE_NAME, connection="AzureWebJobsStorage")
def generate_pdf(msg: func.QueueMessage) -> None:
    started = time.monotonic()
    raw = msg.get_body().decode("utf-8")
    try:
        invoice = json.loads(raw)
    except ValueError:
        # Tolerate a producer that base64-encoded twice / not at all.
        invoice = json.loads(base64.b64decode(raw).decode("utf-8"))
    invoice_id = invoice["invoiceId"]
    blob_name = _blob_name(invoice_id)
    logging.info("PdfGenerationStarted invoiceId=%s", invoice_id)

    try:
        _set_status(invoice_id, "processing", processingStartedAt=_now_iso())
        container = _container_client()
        blob = container.get_blob_client(blob_name)
        if blob.exists():
            # Queue redelivery / retry after a successful upload: idempotent.
            logging.info("PdfAlreadyExists invoiceId=%s blob=%s", invoice_id, blob_name)
        else:
            pdf_bytes = generate_invoice_pdf(invoice)
            blob.upload_blob(pdf_bytes, overwrite=False, content_type="application/pdf")
        _set_status(
            invoice_id,
            "ready",
            finishedAt=_now_iso(),
            blobPath=f"{CONTAINER_NAME}/{blob_name}",
            error="",
        )
        elapsed_ms = int((time.monotonic() - started) * 1000)
        logging.info(
            "PdfGenerated invoiceId=%s PdfGenerationTimeMs=%d", invoice_id, elapsed_ms
        )
    except Exception:
        logging.exception("GeneratePdf failed invoiceId=%s", invoice_id)
        try:
            _set_status(
                invoice_id,
                "failed",
                finishedAt=_now_iso(),
                error="PDF generation failed. Please resubmit.",
            )
        except Exception:
            logging.exception("Could not record failed status invoiceId=%s", invoice_id)
        raise  # let the queue runtime retry, then poison-queue the message


# ---------------------------------------------------------------------------
# 3. GetStatus — HTTP trigger
# ---------------------------------------------------------------------------

def _download_url(blob_name, invoice_id):
    """Fresh read-only SAS for one blob. Generated per request, 15 minutes."""
    service = _blob_service()
    blob = service.get_blob_client(CONTAINER_NAME, blob_name)
    account_name = service.account_name
    account_key = service.credential.account_key
    sas = generate_blob_sas(
        account_name=account_name,
        container_name=CONTAINER_NAME,
        blob_name=blob_name,
        account_key=account_key,
        permission=BlobSasPermissions(read=True),
        expiry=datetime.now(timezone.utc) + timedelta(minutes=SAS_EXPIRY_MINUTES),
        content_disposition=f'attachment; filename="{invoice_id}.pdf"',
    )
    return f"{blob.url}?{sas}"


@app.route(route="invoices/{invoiceId}/status", methods=["GET"])
def get_status(req: func.HttpRequest) -> func.HttpResponse:
    invoice_id = req.route_params.get("invoiceId", "")
    try:
        entity = _table_client().get_entity(
            partition_key=_partition_key(invoice_id), row_key=invoice_id
        )
    except ResourceNotFoundError:
        return _json_response(
            {"error": "not_found", "message": "No invoice with this ID."}, 404
        )
    except Exception:
        logging.exception("GetStatus failed invoiceId=%s", invoice_id)
        return _json_response(
            {"error": "status_failed", "message": "Could not check the invoice status."}, 500
        )

    status = entity.get("status", "queued")
    payload = {"invoiceId": invoice_id, "status": status}
    if entity.get("createdAt"):
        payload["createdAt"] = entity["createdAt"]
    if status == "failed":
        payload["error"] = entity.get("error") or "PDF generation failed. Please resubmit."
    if status == "ready":
        try:
            payload["downloadUrl"] = _download_url(_blob_name(invoice_id), invoice_id)
            payload["expiresInMinutes"] = SAS_EXPIRY_MINUTES
            logging.info("DownloadLinkIssued invoiceId=%s", invoice_id)
        except Exception:
            logging.exception("SAS generation failed invoiceId=%s", invoice_id)
            return _json_response(
                {"error": "status_failed", "message": "Could not create the download link."},
                500,
            )
    return _json_response(payload, 200)
