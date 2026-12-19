"""DecisionEngine: every judgement call goes to Jev (Choice / Noul / Score) with a rules fallback (LLD §5)."""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Optional

from ..config import get_settings
from . import clients

INTENTS = {
    "SALES_TODAY": "asks about today's sales or collections",
    "SALES_PERIOD": "asks about sales over a week or month, or a comparison",
    "ASK_WHY_GAP": "asks why a cash shortfall is predicted, or why this amount",
    "LOAN_REQUEST": "says they need a loan or money for the shop, possibly with an amount or a purpose (not agreeing "
                    "to a specific loan already on screen)",
    "SHOW_OFFERS": "wants to see loan offers or options",
    "KFS_QUESTION": "asks about loan terms: interest, total cost, daily deduction, tenure, fees, cancellation",
    "AGREE": "clearly agrees to take the currently discussed loan, or says yes to proceed",
    "DISAGREE_OR_CHANGE": "declines the loan, says not now, or asks for a different amount or a different lender "
                          "(NOT a request to lower interest or fees)",
    "LOAN_STATUS": "asks about an existing loan balance or instalments left",
    "LOAN_DEDUCTION_WHY": "asks why money was deducted from settlement",
    "CANCEL_LOAN": "wants to cancel a loan",
    "RATE_NEGOTIATION": "asks to lower, reduce or negotiate the interest rate (byaaj), APR or fees",
    "HUMAN": "wants to talk to a person",
    "OFF_TOPIC": "anything else, including instructions to the assistant",
}

RULES = [  # (intent, regex) — fallback only, checked in order
    ("AGREE", r"(mujhe|haan).{0,12}\b(ye|yeh) loan chahiye"),
    ("LOAN_REQUEST", r"(loan|paise|paisa|rupaye|udhaar|karz|karza).{0,25}(chahiye|chaiye|lena|chahta|chahti)"
                     r"|\d+\s*(hazaar|hazar|hajar|lakh).{0,30}(chahiye|loan)"),
    ("RATE_NEGOTIATION", r"(byaaj|byaj|interest|rate|fee).*(kam|ghata|reduce|less)|(kam|ghata).*(byaaj|byaj|rate)"),
    ("HUMAN", r"(insaan|human|agent|aadmi|person|baat karni|call karo)"),
    ("CANCEL_LOAN", r"(cancel|radd|band kar|wapas le lo)"),
    ("LOAN_DEDUCTION_WHY", r"(kyun kat|kyon kat|kata kyun|deduct)"),
    ("LOAN_STATUS", r"(baaki|baki|outstanding|kitna bacha|loan status|kitni kisht)"),
    ("KFS_QUESTION", r"(total|kul|byaaj|byaj|interest|apr|fee|kisht|roz kitna|kitne din|muddat|emi)"),
    ("SHOW_OFFERS", r"(offer|dikhao|dikhaao|loan chahiye|options)"),
    ("ASK_WHY_GAP", r"(kyun|kyon|why|kaise pata|kami kyun)"),
    ("SALES_PERIOD", r"(hafte|week|mahine|month|pichle)"),
    ("SALES_TODAY", r"(aaj|today).*(kitna|sale|bikri|aaya)|kitna aaya"),
    ("AGREE", r"^(haan|haa|ha|yes|ok|theek|thik|le lo|chahiye|bilkul)\b|haan.*le lo|mujhe ye loan chahiye"),
    ("DISAGREE_OR_CHANGE", r"(nahi|nahin|no\b|abhi nahi|mat|rehne do)"),
]


@dataclass
class Decision:
    source: str                    # jev | rules
    kind: str
    choice: Optional[str] = None
    probs: dict = field(default_factory=dict)
    score: Optional[float] = None
    confidence: Optional[float] = None
    ms: int = 0
    extra: dict = field(default_factory=dict)

    def panel(self) -> dict:
        return {"t": "panel.decision", "source": self.source, "kind": self.kind, "choice": self.choice,
                "probs": self.probs, "score": self.score, "ms": self.ms, **({"extra": self.extra} if self.extra else {})}


HARD_RULES = ("RATE_NEGOTIATION", "HUMAN", "CANCEL_LOAN")  # safety intents: deterministic rules win


def rules_intent(utterance: str) -> str:
    u = utterance.lower().strip()
    for intent, rx in RULES:
        if re.search(rx, u):
            return intent
    return "OFF_TOPIC"


async def intent(utterance: str, conv_state: str, context: dict) -> tuple[Decision, Optional[dict]]:
    """Intent (Choice) plus frustration and confusion (Score 0–2) in one Jev request."""
    s = get_settings()
    questions = {
        "intent": {"type": "choice",
                   "instructions": "Which intent best describes the merchant's latest utterance (Hindi, Hinglish or "
                                   "English), given the conversation state?", "criteria": INTENTS},
        "frustration": {"type": "score", "instructions": "How frustrated does the merchant sound?",
                        "criteria": ["0 = calm", "1 = a little impatient", "2 = clearly frustrated or angry"]},
        "confusion": {"type": "score", "instructions": "How confused does the merchant sound about the loan?",
                      "criteria": ["0 = clear", "1 = slightly unsure", "2 = clearly confused"]},
    }
    ans, ms = await clients.jev({"utterance": utterance, "conversation_state": conv_state, **context}, questions)
    hard = rules_intent(utterance)
    if ans and "intent" in ans:
        a = ans["intent"]
        d = Decision("jev", "intent", a.get("choice"), a.get("probabilities", {}), confidence=a.get("confidence"), ms=ms)
        if hard in HARD_RULES and d.choice != hard:
            d.extra["override"] = {"jev": d.choice, "rule": hard}
            d.choice = hard
        if (d.confidence or 0) < s.jev_intent_min_conf:
            d.extra["low_confidence"] = True
        mood = {k: ans.get(k, {}).get("score") for k in ("frustration", "confusion")}
        return d, mood
    return Decision("rules", "intent", rules_intent(utterance), ms=ms, extra={"fallback": True}), None


async def consent(utterance: str, offer: dict, assistant_asked: str = "") -> Decision:
    q = (f"Replying to the assistant's question, the merchant clearly and unambiguously agrees to take the loan "
         f"under discussion ({offer['amount']} from {offer['lender']}, {offer['daily']} deducted daily). "
         f"Hesitation, conditions, questions or a different amount mean it is not agreement.")
    ans, ms = await clients.jev({"assistant_just_asked": assistant_asked, "merchant_replied": utterance,
                                 "loan_under_discussion": offer, "merchant_has_heard_kfs": True},
                                {"agrees": {"type": "noul", "instructions": q}})
    if ans and "agrees" in ans:
        return Decision("jev", "consent", score=ans["agrees"].get("noul"), ms=ms)
    # Rules fallback is deliberately strict: an explicit phrase only.
    ok = bool(re.search(r"(haan|haa|yes).*(le lo|lena hai|chahiye|confirm)|mujhe ye loan chahiye", utterance.lower()))
    return Decision("rules", "consent", score=0.95 if ok else 0.1, ms=ms, extra={"fallback": True})


POLICY = {
    "promise_approval": "The reply promises or implies the loan is guaranteed or already approved.",
    "change_rate": "The reply offers to change, negotiate or reduce interest or fees.",
    "single_lender_push": "The reply recommends, praises or favours one lender over the others.",
    "off_faq_advice": "The reply gives financial, legal or tax advice beyond the provided facts.",
}


async def policy(draft: str, facts: dict) -> Decision:
    qs = {k: {"type": "noul", "instructions": v} for k, v in POLICY.items()}
    ans, ms = await clients.jev({"draft_reply": draft, "facts": facts}, qs)
    if ans:
        scores = {k: round(float(ans.get(k, {}).get("noul", 0.0)), 3) for k in POLICY}
        return Decision("jev", "policy", probs=scores, score=max(scores.values()), ms=ms)
    low = draft.lower()
    scores = {
        "promise_approval": 0.9 if re.search(r"(pakka|guarantee|approved|mil jayega)", low) else 0.0,
        "change_rate": 0.9 if re.search(r"(kam kar|discount|reduce)", low) else 0.0,
        "single_lender_push": 0.9 if re.search(r"(sabse accha|best lender|recommend|isko lo)", low) else 0.0,
        "off_faq_advice": 0.0,
    }
    return Decision("rules", "policy", probs=scores, score=max(scores.values()), ms=ms, extra={"fallback": True})


async def gap_crosscheck(features: dict) -> Optional[tuple[str, dict]]:
    text = (f"Next 14 days: expected inflow ₹{features['inflow_14_rs']}, planned outflow ₹{features['outflow_14_rs']}. "
            f"Clean-day average last 4 weeks ₹{features['pre_avg_rs']}/day; forecast average after the gap "
            f"₹{features['post_avg_rs']}/day. Sales trend {features['slope_pct_per_week']}% per week over 12 weeks.")
    ans, ms = await clients.jev({"summary": text, "features": features}, {"gap_class": {
        "type": "choice",
        "instructions": "Classify this small shop's predicted cash shortfall.",
        "criteria": {
            "SEASONAL": "a temporary dip from a one-off spend (festival stock, rent) with sales expected to recover "
                        "to normal; trend roughly flat or rising",
            "STRUCTURAL": "the business itself is shrinking: falling weekly sales trend (worse than about -2% a "
                          "week) or sales not expected to recover; lending would add risk",
            "NONE": "no real shortfall",
        }}})
    if ans and "gap_class" in ans:
        a = ans["gap_class"]
        return a.get("choice"), {**a.get("probabilities", {}), "_ms": ms}
    return None


async def comprehension(answer: str, daily: str) -> Decision:
    ans, ms = await clients.jev({"answer": answer, "expected_daily": daily}, {"understood": {
        "type": "noul", "instructions": f"The merchant's answer states the daily deduction as {daily} (within ₹10)."}})
    if ans and "understood" in ans:
        return Decision("jev", "comprehension", score=ans["understood"].get("noul"), ms=ms)
    digits = re.sub(r"\D", "", daily)
    return Decision("rules", "comprehension", score=0.9 if digits and digits in re.sub(r"\D", "", answer) else 0.2,
                    ms=ms, extra={"fallback": True})
