#!/usr/bin/env python3
"""Read 2026 KAYAS commercial sources for the local CRM history import."""

import argparse
from collections import Counter, defaultdict
from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import json
import os
from pathlib import Path
import re
import unicodedata

from openpyxl import load_workbook


def label(value):
    return " ".join(str(value if value is not None else "").split())


def folded(value):
    normalized = unicodedata.normalize("NFKD", label(value).casefold())
    return " ".join(
        "".join(c if c.isalnum() else " " for c in normalized if not unicodedata.combining(c)).split()
    )


def source_date(value):
    if isinstance(value, (date, datetime)):
        return value.isoformat()[:10]
    text = label(value)
    for pattern in ("%Y-%m-%d", "%d/%m/%Y", "%d.%m.%Y", "%d-%m-%Y"):
        try:
            return datetime.strptime(text, pattern).date().isoformat()
        except ValueError:
            continue
    return None


def centimes(value):
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        return None
    try:
        return int((Decimal(str(value)) * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    except (ValueError, InvalidOperation, OverflowError):
        return None


def workbook_paths(folder):
    return sorted(
        path for path in folder.glob("*.xlsx")
        if not path.name.startswith(("~$", "."))
    )


def provenance(root, path, sheet, line):
    return f"{path.relative_to(root).as_posix()} · {sheet} · ligne {line}"


def document(kind, source, **fields):
    result = {
        "kind": kind, "source": source, "number": None, "date": None, "client": None,
        "clientCode": None, "plant": None, "site": None, "amountCentimes": None,
        "confirmed": False,
    }
    result.update(fields)
    return result


def invoice_key(number):
    compact = re.sub(r"[^a-z0-9]", "", folded(number))
    m = re.fullmatch(r"ka0?26(\d+)(bis|ter)?", compact)
    return f"ka26:{int(m[1])}:{m[2] or ''}" if m else None


def next_nonempty(row, index):
    return label(row[index + 1]) if index + 1 < len(row) else ""


def form_documents(root, folder, kind, issues):
    marker = {"invoice": "facture", "quote": "devis", "order": "bon de commande"}[kind]
    for path in workbook_paths(folder):
        if kind == "invoice" and "recap" in folded(path.name):
            continue
        try:
            workbook = load_workbook(path, read_only=True, data_only=True, keep_links=False)
        except (OSError, ValueError):
            issues[f"{kind}FilesUnreadable"] += 1
            continue
        any_form = False
        try:
            for sheet in workbook:
                if sheet.max_row and sheet.max_row < 8:
                    continue
                rows = list(sheet.iter_rows(max_row=min(sheet.max_row or 160, 160), max_col=30, values_only=True))
                normalized = [tuple(folded(cell) for cell in row) for row in rows]
                if not any(marker in row for row in normalized):
                    continue
                any_form = True
                fields = {}
                source_line = 1
                ttc = set()
                for line, (row, words) in enumerate(zip(rows, normalized), 1):
                    if "numero" in words and "date" in words and line < len(rows):
                        fields["number"] = label(rows[line][words.index("numero")]) or None
                        fields["date"] = source_date(rows[line][words.index("date")])
                        source_line = line + 1
                    for pos, word in enumerate(words):
                        if word in ("tier", "tiers", "client", "chantier", "ice"):
                            target = {"tier": "client", "tiers": "client", "chantier": "site", "ice": "fiscalId"}.get(word, word)
                            if value := next_nonempty(row, pos):
                                fields[target] = value
                        if word.startswith("fournisseur"):
                            supplier = re.match(r"\s*fournisseur\s*:?\s*(.*?)\s*$", label(row[pos]), flags=re.I)
                            if supplier and (value := supplier[1] or next_nonempty(row, pos)):
                                fields["supplier"] = value
                        if word.replace(" ", "") in ("totalttc", "netttc", "netapayer"):
                            candidates = [centimes(value) for value in row[pos + 1:]]
                            candidates = [value for value in candidates if value is not None]
                            if len(candidates) == 1:
                                ttc.add(candidates[0])
                if fields.get("date") and not fields["date"].startswith("2026-"):
                    issues[f"{kind}Outside2026"] += 1
                    continue
                number = fields.get("number")
                if not number or (kind == "invoice" and not invoice_key(number)):
                    issues[f"{kind}FormsWithoutReference"] += 1
                    continue
                if kind == "order" and fields.get("supplier"):
                    fields["client"] = None
                fields["amountCentimes"] = next(iter(ttc)) if len(ttc) == 1 else None
                if kind in ("order", "quote") and fields["amountCentimes"] == 0:
                    fields["amountCentimes"] = None
                    issues[f"{kind}ZeroTtc"] += 1
                fields["confirmed"] = all(fields.get(key) for key in ("number", "date")) and (
                    bool(fields.get("client") or fields.get("supplier")) and fields["amountCentimes"] is not None
                )
                yield document(kind, provenance(root, path, sheet.title, source_line), **fields)
        finally:
            workbook.close()
        if not any_form:
            issues[f"{kind}FilesWithoutForm"] += 1


def recap_rows(root, folder, issues):
    for path in workbook_paths(folder):
        if "recap" not in folded(path.name):
            continue
        workbook = load_workbook(path, read_only=True, data_only=True, keep_links=False)
        try:
            for sheet in workbook:
                for line, row in enumerate(sheet.iter_rows(max_col=10, values_only=True), 1):
                    number = label(row[1])
                    if not invoice_key(number):
                        if source_date(row[2]) and label(row[3]):
                            issues["invoiceRecapUnrecognizedReference"] += 1
                        continue
                    day = source_date(row[2])
                    if day and not day.startswith("2026-"):
                        issues["invoiceOutside2026"] += 1
                        continue
                    client = label(row[3]) or None
                    source = provenance(root, path, sheet.title, line)
                    yield document(
                        "invoice", source, number=number, date=day, client=client,
                        amountCentimes=centimes(row[4]), fiscalId=label(row[5]) or None,
                    )
                    # Payment and due-date mentions in the recap are documentary. An invoice amount
                    # cannot establish how much was paid or whether a presented instrument cleared.
                    receipt_date = source_date(row[8])
                    if (receipt_date and receipt_date.startswith("2026-")) or label(row[6]):
                        if receipt_date and not receipt_date.startswith("2026-"):
                            continue
                        yield document(
                            "payment", source, invoiceNumber=number, date=receipt_date, client=client,
                            amountCentimes=centimes(row[6]), basis="invoice-recap",
                        )
        finally:
            workbook.close()


def reconcile_invoices(recap, forms, issues):
    indexed = defaultdict(list)
    for doc in recap:
        indexed[invoice_key(doc["number"])].append(doc)
    forms_by_key = defaultdict(list)
    for doc in forms:
        forms_by_key[invoice_key(doc["number"])].append(doc)
    for key in sorted(indexed.keys() | forms_by_key.keys()):
        registrations = indexed[key]
        originals = forms_by_key[key]
        alternatives = registrations + originals
        selected = dict(alternatives[0])
        for field in ("date", "amountCentimes"):
            values = {doc[field] for doc in alternatives if doc[field] is not None}
            if len(values) > 1:
                issues[f"invoiceConflicting{field[0].upper()}{field[1:]}"] += 1
                selected[field] = None
            elif values:
                selected[field] = next(iter(values))
        # Identify the named party from the issued document. The recap often uses a short
        # label for the same reference, and does not override the invoice's named party.
        issued_clients = {folded(doc["client"]): doc for doc in originals if doc.get("client")}
        recap_clients = {folded(doc["client"]): doc for doc in registrations if doc.get("client")}
        naming = issued_clients or recap_clients
        if len(naming) == 1:
            source_client = next(iter(naming.values()))
            selected["client"] = source_client["client"]
            selected["fiscalId"] = source_client.get("fiscalId")
            if issued_clients and recap_clients and set(issued_clients) != set(recap_clients):
                issues["invoiceDifferentRecapClientLabels"] += 1
        else:
            selected["client"] = None
            selected["fiscalId"] = None
            issues["invoiceClientMissingOrAmbiguous"] += 1
        evidence_fields = ("client", "date", "amountCentimes")
        selected["confirmed"] = all(selected[field] is not None for field in evidence_fields) and any(
            all(doc[field] == selected[field] for field in evidence_fields) for doc in originals
        )
        site_names = {folded(doc["site"]): doc["site"] for doc in originals if doc.get("site")}
        if selected["confirmed"] and len(site_names) == 1:
            selected["site"] = next(iter(site_names.values()))
        if originals:
            selected["source"] = " | ".join(dict.fromkeys((selected["source"], originals[0]["source"])))
        yield selected


def receipts_from_tax(root, folder):
    for path in workbook_paths(folder):
        if not folded(path.name).startswith("tva mois "):
            continue
        workbook = load_workbook(path, read_only=True, data_only=True, keep_links=False)
        try:
            for sheet in workbook:
                if "collect" not in folded(sheet.title):
                    continue
                header = None
                for line, row in enumerate(sheet.iter_rows(max_col=14, values_only=True), 1):
                    words = tuple(folded(value) for value in row)
                    if any("encaissement" in word and "date" in word for word in words):
                        if words[4] == "ttc" and words[6] == "facture":
                            header = line
                        continue
                    if header is None:
                        continue
                    ref = label(row[6])
                    day = source_date(row[5])
                    amount = centimes(row[4])
                    if not invoice_key(ref) or not day or not day.startswith("2026-") or not amount or amount < 0 or not label(row[1]):
                        continue
                    yield document(
                        "payment", provenance(root, path, sheet.title, line),
                        invoiceNumber=ref, date=day, client=label(row[1]), amountCentimes=amount,
                        basis="tax-receipt",
                    )
        finally:
            workbook.close()


def receipts_from_situations(root, folder, issues):
    paths = sorted(path for path in folder.rglob("*.xlsx") if not path.name.startswith(("~$", ".")))
    for path in paths:
        inside = path.relative_to(folder).parts
        if len(inside) < 3 or not folded(inside[1]).startswith("situation client"):
            continue
        if re.search(r"enregistre automatiquement|repare", folded(path.stem)):
            issues["clientSituationAlternativeFiles"] += 1
            continue
        plant = "CHEFCHN" if "chaoun" in folded(inside[0]) else "TETOUAN"
        workbook = load_workbook(path, read_only=True, data_only=True, keep_links=False)
        try:
            for sheet in workbook:
                indices = None
                client = None
                for line, row in enumerate(sheet.iter_rows(max_col=28, values_only=True), 1):
                    words = tuple(folded(value) for value in row)
                    for value in row:
                        match = re.match(r"\s*(?:RECAP\s+)?CLIENT\s*:\s*(\S.*?)\s*$", label(value), re.I)
                        if match:
                            client = match[1]
                    if "avance" in words:
                        payment_day = next((i for i, word in enumerate(words) if word in ("date paiement", "date de paiement")), None)
                        if payment_day is not None:
                            indices = (words.index("avance"), payment_day)
                            continue
                    if indices is None or client is None:
                        continue
                    amount = centimes(row[indices[0]])
                    day = source_date(row[indices[1]])
                    if amount and amount > 0 and day and day.startswith("2026-"):
                        yield document(
                            "payment", provenance(root, path, sheet.title, line),
                            client=client, date=day, amountCentimes=amount, plant=plant, basis="client-situation",
                        )
        finally:
            workbook.close()


def unique_documents(documents, issues):
    seen = set()
    for item in documents:
        key = (
            item["kind"], folded(item["number"]), folded(item["client"]), folded(item.get("supplier")),
            invoice_key(item.get("invoiceNumber")), item["date"], item["amountCentimes"], item["plant"],
        )
        if key in seen:
            issues[f'{item["kind"]}DuplicateRows'] += 1
            continue
        seen.add(key)
        yield item


def prepare(root):
    year = root / "2026"
    expected = ("factures26", "DEVIS", "BON DE COMMANDE 26", "COMPTABLE26", "LA LIVRAISON CENTRAL")
    if any(not (year / name).is_dir() for name in expected):
        raise ValueError("Dossiers de vente 2026 incomplets.")
    issues = Counter()
    invoices_folder = year / "factures26"
    recap = list(recap_rows(root, invoices_folder, issues))
    invoice_list = reconcile_invoices(
        [doc for doc in recap if doc["kind"] == "invoice"],
        form_documents(root, invoices_folder, "invoice", issues),
        issues,
    )
    all_docs = [
        *form_documents(root, year / "DEVIS", "quote", issues),
        *form_documents(root, year / "BON DE COMMANDE 26", "order", issues),
        *invoice_list,
        *receipts_from_tax(root, year / "COMPTABLE26"),
        *receipts_from_situations(root, year / "LA LIVRAISON CENTRAL", issues),
        *(doc for doc in recap if doc["kind"] == "payment"),
    ]
    docs = list(unique_documents(all_docs, issues))
    return {
        "documents": docs,
        "stats": {
            "documents": dict(Counter(doc["kind"] for doc in docs)),
            "confirmed": dict(Counter(doc["kind"] for doc in docs if doc["confirmed"])),
            "paymentEvidence": dict(Counter(doc["basis"] for doc in docs if doc["kind"] == "payment")),
            "issues": dict(issues),
        },
    }


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--root", required=True, type=Path)
    args.add_argument("--output", required=True, type=Path)
    parsed = args.parse_args()
    data = prepare(parsed.root.resolve())
    with os.fdopen(os.open(parsed.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as output:
        json.dump(data, output, ensure_ascii=False, indent=2)
        output.write("\n")
    print(json.dumps(data["stats"], ensure_ascii=False))


if __name__ == "__main__":
    main()
