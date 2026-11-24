#!/usr/bin/env python3
"""Prepare a private CRM review payload from validated pilot workbooks."""

import argparse
from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal, ROUND_HALF_UP
import hashlib
import json
import os
from pathlib import Path
import unicodedata

from openpyxl import load_workbook


CONCORDANT_INVOICE = "Date, TTC et libellé client concordants"


def label(value):
    return "" if value is None else str(value).strip()


def folded(value):
    source = unicodedata.normalize("NFKD", label(value).casefold())
    return " ".join(
        "".join(char if char.isalnum() else " " for char in source if not unicodedata.combining(char))
        .split()
    )


def stable_key(*parts):
    encoded = json.dumps(parts, ensure_ascii=False, separators=(",", ":")).encode()
    return hashlib.sha256(encoded).hexdigest()[:32]


def read_rows(path, sheet, required, header_line=1):
    workbook = load_workbook(path, read_only=True, data_only=True, keep_links=False)
    try:
        rows = workbook[sheet].iter_rows(min_row=header_line, values_only=True)
        headers = next(rows)
        columns = {name: headers.index(name) for name in required if name in headers}
        if len(columns) != len(required) or any(headers.count(name) != 1 for name in required):
            raise ValueError("En-têtes absents ou ambigus.")
        for row in rows:
            if any(value is not None for value in row):
                yield {name: row[index] for name, index in columns.items()}
    finally:
        workbook.close()


def iso_day(value):
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    raise ValueError("Date Excel manquante ou non valide.")


def scaled_amount(value, scale):
    if not isinstance(value, (float, int)) or isinstance(value, bool):
        raise ValueError("Nombre Excel manquant ou non valide.")
    amount = Decimal(str(value)) * scale
    if not amount.is_finite() or amount < 0:
        raise ValueError("Nombre Excel hors plage.")
    return int(amount.to_integral_value(rounding=ROUND_HALF_UP))


def prepare(pilot):
    delivery_headers = (
        "DATE", "CLIENT", "CHANTIER", "M3", "TYPE", "BL", "CODE CLIENT CENTRALE",
        "CODE CHANTIER CENTRALE", "CLIENT RÉFÉRENCE", "CHANTIER RÉFÉRENCE",
    )
    clients = {}
    aliases = defaultdict(set)
    seen_bls = set()
    months = set()
    for path in sorted((pilot / "Livraisons").glob("*/livraisons.xlsx")):
        mapping = json.loads((pilot / "Correspondances" / f"{path.parent.name}.json").read_text())
        plant = label(mapping["plantCode"])
        if not plant:
            raise ValueError("Code centrale manquant.")
        for row in read_rows(path, mapping["sheet"], delivery_headers, mapping["headerRow"]):
            client_code = label(row["CODE CLIENT CENTRALE"])
            client_source = label(row["CLIENT"])
            client_name = label(row["CLIENT RÉFÉRENCE"]) or client_source
            site_code = label(row["CODE CHANTIER CENTRALE"])
            site_name = label(row["CHANTIER RÉFÉRENCE"]) or label(row["CHANTIER"])
            bl = label(row["BL"])
            day = iso_day(row["DATE"])
            volume = scaled_amount(row["M3"], 1000)
            if not (folded(client_name) and folded(site_name) and bl and volume > 0):
                raise ValueError("Client, chantier, BL ou volume inutilisable.")
            if (plant, bl) in seen_bls:
                raise ValueError("Numéro de BL dupliqué dans une centrale.")
            seen_bls.add((plant, bl))
            months.add(day[:7])

            if client_code:
                client_key = stable_key(plant, "code", client_code)
            else:
                client_key = stable_key(plant, "name", folded(client_name))
            client = clients.setdefault(client_key, {
                "key": client_key,
                "plant": plant,
                "code": client_code or None,
                "name": client_name,
                "provisional": not client_code,
                "sites": {},
                "deliveries": [],
                "invoices": [],
            })
            if folded(client["name"]) != folded(client_name):
                raise ValueError("Un même code client comporte des libellés de référence divergents.")
            for name in (client_name, client_source):
                if folded(name):
                    aliases[folded(name)].add(client_key)
            site_key = stable_key(client_key, site_code, folded(site_name))
            client["sites"].setdefault(site_key, {"key": site_key, "code": site_code or None, "name": site_name})
            client["deliveries"].append({
                "bl": bl,
                "date": day,
                "siteKey": site_key,
                "volumeL": volume,
                "concreteType": label(row["TYPE"]) or None,
            })

    if not clients or len(months) != 1:
        raise ValueError("Le lot doit contenir des BL d’un seul mois.")
    reviews = list(pilot.glob("Revue-pilote-*.xlsx"))
    if len(reviews) != 1:
        raise ValueError("Un seul classeur de revue est attendu.")
    invoices_seen = set()
    invoice_headers = ("N° facture", "Date de facture", "Client du récapitulatif", "TTC (MAD)", "Rapprochement")
    for row in read_rows(reviews[0], "Factures", invoice_headers):
        number = label(row["N° facture"])
        if not number or folded(number) in invoices_seen:
            raise ValueError("Numéro de facture manquant ou dupliqué.")
        invoices_seen.add(folded(number))
        matches = aliases[folded(row["Client du récapitulatif"])]
        if row["Rapprochement"] != CONCORDANT_INVOICE or len(matches) != 1:
            continue
        day = iso_day(row["Date de facture"])
        if day[:7] not in months:
            raise ValueError("Facture hors du mois du pilote.")
        clients[next(iter(matches))]["invoices"].append({
            "number": number, "date": day, "amountCentimes": scaled_amount(row["TTC (MAD)"], 100),
        })

    result = sorted(clients.values(), key=lambda client: (folded(client["name"]), client["plant"], client["key"]))
    for client in result:
        client["sites"] = sorted(client["sites"].values(), key=lambda site: (folded(site["name"]), site["key"]))
        client["deliveries"].sort(key=lambda delivery: (delivery["date"], delivery["bl"]), reverse=True)
        client["invoices"].sort(key=lambda invoice: (invoice["date"], invoice["number"]), reverse=True)
    attached = sum(len(client["invoices"]) for client in result)
    return {
        "clients": result,
        "stats": {
            "month": next(iter(months)),
            "clients": len(result),
            "sites": sum(len(client["sites"]) for client in result),
            "deliveries": len(seen_bls),
            "invoices": attached,
            "unresolvedInvoices": len(invoices_seen) - attached,
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pilot", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.output.parent.stat().st_mode & 0o077:
        parser.error("Le dossier de sortie doit être privé (droits 0700).")
    try:
        payload = prepare(args.pilot)
        with os.fdopen(os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as stream:
            json.dump(payload, stream, ensure_ascii=False, separators=(",", ":"))
            stream.write("\n")
    except (ValueError, OSError, KeyError, StopIteration) as error:
        # Inputs may contain personal data. Report controlled failures without rendering cell values.
        parser.exit(1, f"Préparation du lot interrompue ({type(error).__name__}).\n")
    print(json.dumps(payload["stats"], ensure_ascii=False))


if __name__ == "__main__":
    main()
