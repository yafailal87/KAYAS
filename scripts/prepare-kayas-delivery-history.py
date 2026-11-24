#!/usr/bin/env python3
"""Extract the 2026 central BL reports and reference exports into a private JSON file."""

import argparse
from collections import Counter, defaultdict
from datetime import date, datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import json
import os
from pathlib import Path
import re
import unicodedata
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import xlrd


CENTRALS = {
    "TETOUAN": ("KAYAS Docs - Tétouan", "Consommation bordereaux (2).xls", "Bordereau (9).xlsx"),
    "CHEFCHN": ("KAYAS Docs - Chaouen", "Consommation bordereaux.xls", "Bordereau (10).xlsx"),
}
MONTHS = dict(zip("janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre".split(), range(1, 13)))


def clean(value):
    return None if value is None else (" ".join(str(value).split()) or None)


def fold(value):
    decomposed = unicodedata.normalize("NFKD", (clean(value) or "").casefold())
    return "".join(char for char in decomposed if not unicodedata.combining(char))


def code(value):
    value = clean(value)
    if value and re.fullmatch(r"[0-9]+(?:[.,]0+)?", value):
        return str(int(Decimal(value.replace(",", "."))))
    return value


def split_label(value):
    value = clean(value)
    if not value:
        return None, None
    match = re.fullmatch(r"([0-9]+)\s*-\s*(.*)", value)
    if not match:
        return None, value
    return code(match[1]), clean(match[2])


def litres(value):
    value = clean(value)
    if value is None:
        return None
    try:
        quantity = Decimal(value.replace(" ", "").replace(",", "."))
    except InvalidOperation:
        return None
    if not quantity.is_finite() or quantity < 0:
        return None
    return int((quantity * 1000).to_integral_value(rounding=ROUND_HALF_UP))


def provenance(root, path, sheet, row):
    return f"{path.relative_to(root)}#{sheet}:{row}"


def xml_flat_rows(path, required):
    # Central exports contain usable values but invalid numFmtId="undefined" styles.
    with ZipFile(path) as archive:
        sheet_info = ET.fromstring(archive.read("xl/workbook.xml")).find("./{*}sheets/{*}sheet")
        sheet_name = sheet_info.attrib["name"]
        text_path = "xl/sharedStrings.xml"
        texts = []
        if text_path in archive.namelist():
            texts = [
                "".join(node.text or "" for node in item.iterfind(".//{*}t"))
                for item in ET.fromstring(archive.read(text_path))
            ]
        sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
        headings = None
        for row in sheet.iterfind("./{*}sheetData/{*}row"):
            values = {}
            for cell in row.iterfind("{*}c"):
                column = re.match(r"[A-Z]+", cell.attrib["r"])[0]
                value = cell.findtext("{*}v")
                if cell.get("t") == "s" and value:
                    value = texts[int(value)]
                if cell.get("t") == "inlineStr":
                    value = "".join(text.text or "" for text in cell.iterfind(".//{*}t"))
                values[column] = clean(value)
            if headings is None:
                headings = {name: column for column, name in values.items() if name}
                if not all(field in headings for field in required):
                    raise ValueError("En-têtes des exports centraux incomplets.")
                continue
            normalized = {field: values.get(column) for field, column in headings.items()}
            if any(normalized.get(field) for field in required):
                yield sheet_name, int(row.attrib["r"]), normalized


def reference_rows(root, directory, plant):
    clients, sites = [], []
    path = directory / "Client.xlsx"
    for sheet, line, row in xml_flat_rows(path, ("Code", "Nom")):
        client_code, name = code(row["Code"]), row["Nom"]
        if not client_code or not name:
            raise ValueError("Référence client incomplète.")
        fiscal = clean(row.get("Nº Fiscal"))
        clients.append({
            "plant": plant, "code": client_code, "name": name,
            "ice": fiscal if fiscal and re.fullmatch(r"[0-9]{15}", fiscal) else None,
            "address": row.get("Adresse 1"), "phone": row.get("Téléphone"),
            "source": provenance(root, path, sheet, line),
        })

    path = directory / "Chantier.xlsx"
    for sheet, line, row in xml_flat_rows(path, ("Code", "Nom", "Client")):
        site_code, name = code(row["Code"]), row["Nom"]
        if not site_code or not name:
            raise ValueError("Référence chantier incomplète.")
        owner_code, owner_name = split_label(row["Client"])
        sites.append({
            "plant": plant, "code": site_code, "name": name, "clientCode": owner_code,
            "client": owner_name, "town": row.get("Ville"), "phone": row.get("Téléphone"),
            "source": provenance(root, path, sheet, line),
        })
    return clients, sites


def read_flat_deliveries(root, path, plant):
    fields = ("Code", "Date", "Etat", "Client", "Chantier", "Formule", "m³", "m³ jai vérifié")
    for sheet, line, row in xml_flat_rows(path, fields):
        delivery_day = datetime.strptime(row["Date"].split()[0], "%d/%m/%Y").date().isoformat()
        client_code, client = split_label(row["Client"])
        site_code, site = split_label(row["Chantier"])
        _, concrete = split_label(row["Formule"])
        yield {
            "plant": plant, "bl": code(row["Code"]), "date": delivery_day,
            "client": client, "clientCode": client_code, "site": site, "siteCode": site_code,
            "volumeL": litres(row["m³"]), "verifiedVolumeL": litres(row["m³ jai vérifié"]),
            "concreteType": concrete, "sourceStatus": row["Etat"],
            "source": provenance(root, path, sheet, line),
        }


def read_report(root, path, plant):
    workbook = xlrd.open_workbook(path, on_demand=True)
    sheet = workbook.sheet_by_index(0)
    current = None
    delivery_day = None
    try:
        for line, row in enumerate(sheet.get_rows(), 1):
            def value(column):
                return clean(row[column - 1].value)

            marker = fold(value(3))
            section = fold(value(5))
            french_day = re.fullmatch(r"([0-9]{1,2}) ([a-z]+) ([0-9]{4})", marker)
            if french_day and french_day[2] in MONTHS:
                delivery_day = date(int(french_day[3]), MONTHS[french_day[2]], int(french_day[1])).isoformat()
            if section == "bordereau:":
                if current:
                    yield current
                current = {
                    "plant": plant, "bl": code(value(11)), "date": delivery_day,
                    "client": None, "clientCode": None, "site": None, "siteCode": None,
                    "volumeL": litres(value(41)), "verifiedVolumeL": None,
                    "concreteType": None, "sourceStatus": value(43),
                    "source": provenance(root, path, sheet.name, line),
                }
            elif current and section == "heure:":
                current["verifiedVolumeL"] = litres(value(41))
            elif current and marker == "client:":
                current["clientCode"], current["client"] = code(value(8)), value(16)
                current["siteCode"], current["site"] = code(value(31)), value(39)
            elif current and marker == "formule:":
                current["concreteType"] = value(16)
        if current:
            yield current
    finally:
        workbook.release_resources()


def index_deliveries(rows):
    indexed = {}
    for row in rows:
        if not row["date"] or not row["bl"] or not row["date"].startswith("2026-"):
            raise ValueError("Date ou numéro de BL invalide.")
        key = (row["date"], row["bl"])
        if key in indexed:
            raise ValueError("BL dupliqué dans un registre central.")
        indexed[key] = row
    return indexed


def monthly_supplement(root, records, clients, sites):
    """Keep dated, numbered monthly BLs missing from the official central ledgers."""
    parents = {
        "TETOUAN": ("beton TETOUAN", "BELGO"),
        "CHEFCHN": ("BETON CHAOUN", "CHAOUN"),
    }
    monthly_root = root / "2026" / "LA LIVRAISON CENTRAL"
    if not monthly_root.is_dir():
        raise ValueError("Les archives mensuelles 2026 sont introuvables.")
    known = {(row["plant"], row["bl"]): row for row in records}
    client_names = defaultdict(list)
    site_names = defaultdict(list)
    for row in clients:
        client_names[(row["plant"], fold(row["name"]))].append(row["code"])
    for row in sites:
        site_names[(row["plant"], row["clientCode"], fold(row["name"]))].append(row["code"])
    found = {}
    no_reference = 0
    for plant, (directory, marker) in parents.items():
        directory = monthly_root / directory
        files = [path for path in directory.glob("*.xls") if re.fullmatch(rf"BETON {marker} [0-9]{{2}}\.2026(?: -)?\.xls", path.name, re.IGNORECASE)]
        for path in sorted(files):
            workbook = xlrd.open_workbook(path, on_demand=True)
            try:
                for sheet in workbook.sheets():
                    for line, row in enumerate(sheet.get_rows(), 1):
                        if len(row) < 7 or row[1].ctype != xlrd.XL_CELL_DATE or row[4].ctype != xlrd.XL_CELL_NUMBER:
                            continue
                        day = xlrd.xldate_as_datetime(row[1].value, workbook.datemode).date()
                        if day.year != 2026:
                            continue
                        bl, client, site = code(row[6].value), clean(row[2].value), clean(row[3].value)
                        if not bl or not re.fullmatch(r"[0-9]+", bl):
                            no_reference += 1
                            continue
                        key = (plant, bl)
                        if key in known:
                            continue
                        codes = client_names[(plant, fold(client))]
                        client_code = codes[0] if len(codes) == 1 else None
                        site_codes = site_names[(plant, client_code, fold(site))]
                        site_code = site_codes[0] if client_code and len(site_codes) == 1 else None
                        data = {
                            "plant": plant, "bl": bl, "date": day.isoformat(),
                            "client": client, "clientCode": client_code, "site": site, "siteCode": site_code,
                            "volumeL": litres(row[4].value), "verifiedVolumeL": None,
                            "concreteType": clean(row[5].value), "sourceStatus": None, "status": "unverified",
                        }
                        source = provenance(root, path, sheet.name, line)
                        if key in found:
                            previous, sources = found[key]
                            if previous != data:
                                raise ValueError("Registres mensuels en désaccord pour un BL hors centrale.")
                            sources.append(source)
                        else:
                            found[key] = (data, [source])
            finally:
                workbook.release_resources()
    supplement = [
        {**data, "source": sources[0], "otherSources": sources[1:]}
        for data, sources in found.values()
    ]
    return supplement, no_reference


def prepare(root):
    directories = {
        unicodedata.normalize("NFC", path.name): path
        for path in (root / "Kayas Docs Centrales").iterdir() if path.is_dir()
    }
    clients, sites, deliveries = [], [], []
    coverage = {}
    for plant, (directory_name, report_name, flat_name) in CENTRALS.items():
        directory = directories[directory_name]
        registry_clients, registry_sites = reference_rows(root, directory, plant)
        clients.extend(registry_clients)
        sites.extend(registry_sites)
        report = index_deliveries(read_report(root, directory / report_name, plant))
        flat = index_deliveries(read_flat_deliveries(root, directory / flat_name, plant))
        if not flat or not report or not flat.keys() <= report.keys():
            raise ValueError("L'export des BL ne correspond pas au registre central.")

        for key, report_row in report.items():
            selected = flat.get(key, report_row).copy()
            if key in flat:
                selected["reportSource"] = report_row["source"]
                selected["reportStatus"] = report_row["sourceStatus"]
                selected["reportVolumeL"] = report_row["volumeL"]
            value, checked = selected["volumeL"], selected["verifiedVolumeL"]
            state = fold(selected["sourceStatus"])
            if state.startswith(("annul", "anul")):
                status = "cancelled"
            elif value is None or value <= 0 or (checked is not None and checked != value):
                status = "unverified"
            else:
                status = "delivered"
            deliveries.append({**selected, "status": status})
        coverage[plant] = {
            "reportRows": len(report), "flatRows": len(flat),
            "from": min(key[0] for key in report), "to": max(key[0] for key in report),
        }

    supplemental, missing_reference = monthly_supplement(root, deliveries, clients, sites)
    deliveries.extend(supplemental)
    deliveries.sort(key=lambda row: (row["plant"], row["date"], int(row["bl"])))
    return {
        "deliveries": deliveries,
        "clients": clients,
        "sites": sites,
        "stats": {
            "deliveries": len(deliveries), "clients": len(clients), "sites": len(sites),
            "byStatus": dict(Counter(row["status"] for row in deliveries)),
            "byMonth": dict(sorted(Counter(row["date"][:7] for row in deliveries).items())),
            "monthlySupplement": len(supplemental),
            "monthlyMissingBlReferenceRows": missing_reference,
            "coverage": coverage,
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.output.parent.stat().st_mode & 0o077:
        parser.error("Le dossier de sortie doit être privé (droits 0700).")
    try:
        payload = prepare(args.root)
        with os.fdopen(os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as stream:
            json.dump(payload, stream, ensure_ascii=False, separators=(",", ":"))
            stream.write("\n")
    except (ValueError, OSError, KeyError, StopIteration) as error:
        parser.exit(1, f"Extraction des BL interrompue ({type(error).__name__}).\n")
    print(json.dumps(payload["stats"], ensure_ascii=False))


if __name__ == "__main__":
    main()
