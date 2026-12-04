from typing import Any, Dict
from app.schemas.contracts import CreditInputsSchema

MODEL_VERSION = "EvidenceOS-Deterministic-v1.4.0"


def calculate_principal_from_emi(
    monthly_emi: float, annual_interest_pct: float, term_months: int
) -> int:
    if monthly_emi <= 0 or term_months <= 0:
        return 0
    r = (annual_interest_pct / 100.0) / 12.0
    if r <= 0:
        return int(round(monthly_emi * term_months))
    pv_factor = (1.0 - (1.0 + r) ** (-term_months)) / r
    return max(0, int(round(monthly_emi * pv_factor)))


def compute_credit_assessment(
    inputs: CreditInputsSchema, unresolved_critical_count: int = 2, is_demo: bool = True
) -> Dict[str, Any]:
    operating_expenses = inputs.fixedOperatingExpenses + inputs.variableOperatingExpenses
    monthly_fcf = inputs.monthlyRevenue - operating_expenses
    net_post_emi = monthly_fcf - inputs.existingMonthlyObligations

    if not inputs.dataSufficient or inputs.monthlyRevenue <= 0 or inputs.evidenceCompletenessPct < 35:
        return {
            "modelVersion": MODEL_VERSION,
            "dataSufficient": False,
            "overallScore": None,
            "indicativeLoanAmount": None,
            "message": "Insufficient verified financial data to calculate a reliable assessment.",
            "disclaimer": (
                "EvidenceOS provides an indicative financial readiness and affordability assessment. "
                "It does not provide an official credit bureau score, credit sanction or guaranteed lending decision."
            ),
            "isDemo": is_demo,
        }

    revenue_score = max(20, min(96, round(98 - inputs.revenueVariancePct * 1.45)))
    margin_pct = (monthly_fcf / max(1.0, inputs.monthlyRevenue)) * 100.0
    cashflow_score = max(15, min(95, round(margin_pct * 3.55)))
    dscr = monthly_fcf / inputs.existingMonthlyObligations if inputs.existingMonthlyObligations > 0 else 3.5
    repayment_score = max(15, min(95, round(min(dscr, 3.2) * 28.5)))
    debt_ratio = (inputs.existingMonthlyObligations / monthly_fcf * 100.0) if monthly_fcf > 0 else 100.0
    obligation_score = max(15, min(95, round(100 - debt_ratio * 0.78)))
    receivable_score = max(20, min(96, round(inputs.receivableCollectionRatePct * 0.94)))
    evidence_score = max(25, min(98, round(inputs.evidenceCompletenessPct - unresolved_critical_count * 8)))

    overall_score = round(
        revenue_score * 0.18
        + cashflow_score * 0.20
        + repayment_score * 0.22
        + obligation_score * 0.12
        + receivable_score * 0.13
        + evidence_score * 0.15
    )

    affordable_emi = max(0, round(net_post_emi * inputs.affordabilityRatio))
    principal_raw = calculate_principal_from_emi(
        affordable_emi, inputs.interestRateAnnualPct, inputs.repaymentTermMonths
    )
    indicative_loan = round(principal_raw / 5000) * 5000 if principal_raw > 0 else 0

    return {
        "modelVersion": MODEL_VERSION,
        "dataSufficient": True,
        "overallScore": overall_score,
        "verifiedMonthlyRevenue": inputs.monthlyRevenue,
        "verifiedOperatingExpenses": operating_expenses,
        "monthlyFreeCashFlow": monthly_fcf,
        "existingObligations": inputs.existingMonthlyObligations,
        "availableRepaymentCapacity": affordable_emi,
        "indicativeLoanAmount": indicative_loan,
        "disclaimer": (
            "EvidenceOS provides an indicative financial readiness and affordability assessment. "
            "It does not provide an official credit bureau score, credit sanction or guaranteed lending decision."
        ),
        "isDemo": is_demo,
    }
