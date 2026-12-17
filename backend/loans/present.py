"""Turns loans into JSON, showing each person only their own side of the slip."""
from accounts.serializers import distributor_json, shop_json
from credit.models import Policy

from .balance import position
from .upi import upi_link


def repayment_json(r):
    return {"id": r.pk, "amount": r.amount, "paid_on": r.paid_on, "utr": r.utr, "status": r.status, "note": r.note,
            "at": r.created_at}


def brief(loan, viewer):
    out = {"id": loan.pk, "ref": loan.ref, "status": loan.status, "principal": loan.principal,
           "shop": loan.shop.name, "distributor": loan.distributor.name, "requested_at": loan.requested_at,
           "due_on": loan.due_on, "closed_on": loan.closed_on, "disbursed_on": loan.disbursed_on,
           "bill_no": loan.bill_no}
    if viewer != "shop":
        out.update(distributor_fee=loan.distributor_fee, payout_amount=loan.payout_amount)
    if viewer != "distributor":
        pos = position(loan) if loan.status in loan.OPEN_PAID else None
        out["left"] = pos["total_left"] if pos else 0
        out["overdue_days"] = pos["overdue_days"] if pos else 0
    if viewer == "lender":
        out["risk"] = loan.risk
    return out


def full(loan, viewer):
    out = brief(loan, viewer)
    events = loan.events.all() if viewer == "lender" else loan.events.filter(private=False)
    if viewer == "distributor":
        events = [e for e in events if e.kind not in ("repayment_sent", "repayment_confirmed", "repayment_rejected",
                                                       "closed", "approved")]
    out.update(
        has_photo=bool(loan.bill_photo), decline_reason=loan.decline_reason, received_at=loan.received_at,
        payout_utr=loan.payout_utr,
        events=[{"kind": e.kind, "note": e.note if viewer == "lender" or e.kind == "repayment_rejected" else "",
                 "params": e.params if viewer == "lender" else {k: v for k, v in e.params.items()
                                                                  if k in ("amount", "utr", "reason")},
                 "at": e.created_at, "private": e.private} for e in events])
    if viewer == "distributor":
        out["shop_city"], out["shop_phone"] = loan.shop.city, loan.shop.user.phone
        out["fee_bps"] = loan.distributor_fee * 10_000 // loan.principal
        return out
    out.update(key_facts=loan.key_facts, accepted_at=loan.accepted_at, position=position(loan),
               repayments=[repayment_json(r) for r in loan.repayments.all()], share_bps=loan.share_bps,
               rate_bps=loan.rate_bps, tenor_days=loan.tenor_days, distributor_phone=loan.distributor.user.phone)
    if viewer == "lender":
        out.update(shop_info=shop_json(loan.shop), distributor_info=distributor_json(loan.distributor),
                   assessment=loan.assessment, key_facts_hash=loan.key_facts_hash,
                   payout_link=upi_link(loan.distributor.vpa, loan.distributor.name, loan.payout_amount,
                                        f"Stock Pay {loan.ref}") if loan.status in ("approved", "payout_issue") else None)
    return out


def repay_link(loan, amount):
    policy = Policy.current()
    return {"link": upi_link(policy.lender_vpa, policy.lender_name, amount, f"Repay {loan.ref}"),
            "vpa": policy.lender_vpa, "name": policy.lender_name, "amount": amount}
