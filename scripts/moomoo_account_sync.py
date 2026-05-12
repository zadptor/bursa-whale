import json
import os
import sys

from futu import (
    Currency,
    OpenSecTradeContext,
    RET_OK,
    SecurityFirm,
    TrdEnv,
    TrdMarket,
)


HOST = os.environ.get("MOOMOO_API_HOST", "127.0.0.1")
PORT = int(os.environ.get("MOOMOO_API_PORT", "11111"))
PREFERRED_ACC_ID = os.environ.get("MOOMOO_API_ACC_ID")
PREFERRED_SECURITY_FIRM = os.environ.get("MOOMOO_API_SECURITY_FIRM")


def enum_name(value):
    text = str(value)
    return text.split(".")[-1] if "." in text else text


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


def open_trade_context(security_firm):
    return OpenSecTradeContext(
        host=HOST,
        port=PORT,
        filter_trdmarket=TrdMarket.NONE,
        security_firm=security_firm,
    )


def security_firms():
    if PREFERRED_SECURITY_FIRM and hasattr(SecurityFirm, PREFERRED_SECURITY_FIRM):
        return [getattr(SecurityFirm, PREFERRED_SECURITY_FIRM)]
    return [
        SecurityFirm.NONE,
        SecurityFirm.FUTUSECURITIES,
        SecurityFirm.FUTUINC,
        SecurityFirm.FUTUSG,
        SecurityFirm.FUTUAU,
        SecurityFirm.FUTUCA,
        SecurityFirm.FUTUJP,
        SecurityFirm.FUTUMY,
    ]


def account_from_row(row):
    raw_auth = get_value(row, "trdmarket_auth", [])
    auth = []
    if isinstance(raw_auth, str):
        auth = [item.strip() for item in raw_auth.strip("[]").split(",") if item.strip()]
    elif isinstance(raw_auth, list):
        auth = [enum_name(item) for item in raw_auth]

    return {
        "acc_id": str(get_value(row, "acc_id", "")),
        "acc_type": enum_name(get_value(row, "acc_type", "")),
        "acc_role": enum_name(get_value(row, "acc_role", "")),
        "trd_env": enum_name(get_value(row, "trd_env", "")),
        "security_firm": enum_name(get_value(row, "security_firm", "")),
        "trdmarket_auth": auth,
        "acc_status": enum_name(get_value(row, "acc_status", "")),
    }


def list_accounts():
    accounts = []
    seen = set()
    for firm in security_firms():
        ctx = None
        try:
            ctx = open_trade_context(firm)
            ret, data = ctx.get_acc_list()
            if ret != RET_OK or data is None or len(data) == 0:
                continue
            for index in range(len(data)):
                account = account_from_row(data.iloc[index])
                if not account["acc_id"] or account["acc_id"] in seen:
                    continue
                if account["acc_status"] == "DISABLED":
                    continue
                seen.add(account["acc_id"])
                accounts.append(account)
        finally:
            if ctx:
                ctx.close()
    return accounts


def choose_account(accounts):
    if PREFERRED_ACC_ID:
        for account in accounts:
            if account["acc_id"] == PREFERRED_ACC_ID:
                return account

    candidates = [
        account
        for account in accounts
        if account["trd_env"] == "REAL"
        and "MY" in account["trdmarket_auth"]
        and account["acc_role"] != "MASTER"
    ]
    if candidates:
        return candidates[0]

    candidates = [
        account
        for account in accounts
        if "MY" in account["trdmarket_auth"] and account["acc_role"] != "MASTER"
    ]
    return candidates[0] if candidates else (accounts[0] if accounts else None)


def sync_portfolio(account):
    firm_name = account["security_firm"]
    firm = getattr(SecurityFirm, firm_name) if hasattr(SecurityFirm, firm_name) else SecurityFirm.NONE
    trd_env = TrdEnv.REAL if account["trd_env"] == "REAL" else TrdEnv.SIMULATE
    acc_id = int(account["acc_id"])

    ctx = open_trade_context(firm)
    try:
        ret, acc_data = ctx.accinfo_query(
            trd_env=trd_env,
            acc_id=acc_id,
            refresh_cache=True,
            currency=Currency.MYR,
        )
        if ret != RET_OK:
            raise RuntimeError(str(acc_data))

        funds = {}
        if acc_data is not None and len(acc_data) > 0:
            row = acc_data.iloc[0]
            funds = {
                "cash": to_float(get_value(row, "cash", 0)),
                "total_assets": to_float(get_value(row, "total_assets", 0)),
                "market_val": to_float(get_value(row, "market_val", 0)),
                "currency": str(get_value(row, "currency", "MYR")),
            }

        ret, pos_data = ctx.position_list_query(
            trd_env=trd_env,
            acc_id=acc_id,
            refresh_cache=True,
        )
        if ret != RET_OK:
            raise RuntimeError(str(pos_data))

        positions = []
        if pos_data is not None and len(pos_data) > 0:
            for index in range(len(pos_data)):
                row = pos_data.iloc[index]
                positions.append({
                    "code": str(get_value(row, "code", "")),
                    "name": str(get_value(row, "stock_name", "")),
                    "qty": to_int(get_value(row, "qty", 0)),
                    "current_price": to_float(get_value(row, "nominal_price", 0)),
                    "market_value": to_float(get_value(row, "market_val", 0)),
                })

        return {"funds": funds, "positions": positions}
    finally:
        ctx.close()


def main():
    accounts = list_accounts()
    account = choose_account(accounts)
    if not account:
        raise RuntimeError("MooMoo API returned no active trading accounts")

    portfolio = sync_portfolio(account)
    print(json.dumps({
        "account": account,
        "funds": portfolio["funds"],
        "positions": portfolio["positions"],
    }))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"error": str(exc)}))
        sys.exit(1)
