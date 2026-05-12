import argparse
from datetime import date
from datetime import datetime
import json
import os
import sys

os.environ["appdata"] = os.environ.get(
    "MOOMOO_API_PY_LOG_APPDATA",
    os.path.join(os.getcwd(), ".moomoo-api-py-appdata", str(os.getpid())),
)

from futu import (
    AuType,
    KLType,
    OpenQuoteContext,
    RET_OK,
)


HOST = os.environ.get("MOOMOO_API_HOST", "127.0.0.1")
PORT = int(os.environ.get("MOOMOO_API_PORT", "11111"))

KTYPE_MAP = {
    "1m": KLType.K_1M,
    "5m": KLType.K_5M,
    "15m": KLType.K_15M,
    "1h": KLType.K_60M,
    "D": KLType.K_DAY,
    "W": KLType.K_WEEK,
    "M": KLType.K_MON,
    "Y": KLType.K_YEAR,
}

DAILY_TIMEFRAMES = {"D", "W", "M", "Y"}


def get_value(row, key, default=None):
    try:
        value = row[key]
    except Exception:
        value = default
    return default if value is None else value


def to_float(value, default=0):
    try:
        if value in (None, "", "N/A"):
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def to_int(value, default=0):
    try:
        if value in (None, "", "N/A"):
            return default
        return int(value)
    except (TypeError, ValueError):
        return default


def open_quote_context():
    return OpenQuoteContext(host=HOST, port=PORT)


def normalize_code(code):
    value = str(code).strip().upper()
    if not value:
        raise ValueError("Missing stock code")
    while value.startswith("MY.MY."):
        value = value[3:]
    if value.startswith("MY."):
        return value
    if value.endswith(".MY"):
        return f"MY.{value[:-3]}"
    if "." not in value:
        return f"MY.{value}"
    return value


def snapshot(codes):
    normalized = [normalize_code(code) for code in codes]
    ctx = open_quote_context()
    try:
        records = []
        for start in range(0, len(normalized), 400):
            batch = normalized[start:start + 400]
            ret, data = ctx.get_market_snapshot(batch)
            if ret != RET_OK:
                raise RuntimeError(str(data))
            if data is None or len(data) == 0:
                continue
            for index in range(len(data)):
                row = data.iloc[index]
                records.append({
                    "moomooApiCode": str(get_value(row, "code", "")),
                    "code": str(get_value(row, "code", "")).split(".")[-1],
                    "name": str(get_value(row, "name", "")),
                    "currentPrice": to_float(get_value(row, "last_price", 0)),
                    "open": to_float(get_value(row, "open_price", 0)),
                    "high": to_float(get_value(row, "high_price", 0)),
                    "low": to_float(get_value(row, "low_price", 0)),
                    "prevClose": to_float(get_value(row, "prev_close_price", 0)),
                    "volume": to_int(get_value(row, "volume", 0)),
                    "turnover": to_float(get_value(row, "turnover", 0)),
                    "lotSize": to_int(get_value(row, "lot_size", 0), 100),
                })
        return {"data": records}
    finally:
        ctx.close()


def history(code, timeframe):
    moomoo_api_code = normalize_code(code)
    ktype = KTYPE_MAP.get(timeframe, KLType.K_DAY)
    ctx = open_quote_context()
    try:
        records = []
        page_req_key = None
        history_range = (
            {"start": "1900-01-01", "end": date.today().isoformat()}
            if timeframe in DAILY_TIMEFRAMES
            else {}
        )
        while True:
            ret, data, page_req_key = ctx.request_history_kline(
                moomoo_api_code,
                **history_range,
                ktype=ktype,
                autype=AuType.QFQ,
                max_count=1000,
                page_req_key=page_req_key,
            )
            if ret != RET_OK:
                raise RuntimeError(str(data))
            if data is not None and len(data) > 0:
                for index in range(len(data)):
                    row = data.iloc[index]
                    time_key = str(get_value(row, "time_key", ""))
                    time_value = (
                        time_key[:10]
                        if timeframe in DAILY_TIMEFRAMES
                        else int(datetime.strptime(time_key, "%Y-%m-%d %H:%M:%S").timestamp())
                    )
                    records.append({
                        "time": time_value,
                        "open": to_float(get_value(row, "open", 0)),
                        "high": to_float(get_value(row, "high", 0)),
                        "low": to_float(get_value(row, "low", 0)),
                        "close": to_float(get_value(row, "close", 0)),
                        "volume": to_int(get_value(row, "volume", 0)),
                    })
            if page_req_key is None:
                break
        return {"code": moomoo_api_code, "timeframe": timeframe, "data": records}
    finally:
        ctx.close()


def main():
    parser = argparse.ArgumentParser()
    subparsers = parser.add_subparsers(dest="command", required=True)

    snapshot_parser = subparsers.add_parser("snapshot")
    snapshot_parser.add_argument("codes", nargs="+")

    history_parser = subparsers.add_parser("history")
    history_parser.add_argument("code")
    history_parser.add_argument("--timeframe", default="D")

    args = parser.parse_args()
    if args.command == "snapshot":
        payload = snapshot(args.codes)
    else:
        payload = history(args.code, args.timeframe)
    print(json.dumps(payload))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"error": str(exc)}))
        sys.exit(1)
