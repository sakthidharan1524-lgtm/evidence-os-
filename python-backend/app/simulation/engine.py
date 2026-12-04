from datetime import datetime, timezone
import uuid
from app.credit.engine import calculate_principal_from_emi, compute_credit_assessment
from app.schemas.contracts import (
    CreditInputsSchema,
    SimulationRequestSchema,
    SimulationResponseSchema,
)


DEFAULT_KAVERI_BASELINE = CreditInputsSchema(
    monthlyRevenue=485000,
    fixedOperatingExpenses=145000,
    variableOperatingExpenses=228000,
    outstandingReceivables=162000,
    existingMonthlyObligations=38500,
)


def run_stress_simulation(req: SimulationRequestSchema) -> SimulationResponseSchema:
    base = req.baseline or DEFAULT_KAVERI_BASELINE
    shock_ratio = req.shockPercent / 100.0
    baseline_expenses = base.fixedOperatingExpenses + base.variableOperatingExpenses
    baseline_surplus = base.monthlyRevenue - baseline_expenses
    baseline_credit = compute_credit_assessment(base)
    baseline_loan = float(baseline_credit.get("indicativeLoanAmount") or 0)

    assumptions = []
    if req.scenarioType == "revenue_shock":
        sim_rev = round(base.monthlyRevenue * (1.0 - shock_ratio), 2)
        sim_var = (
            round(base.variableOperatingExpenses * (1.0 - shock_ratio), 2)
            if req.scaleVariableCostsWithRevenue
            else base.variableOperatingExpenses
        )
        sim_exp = base.fixedOperatingExpenses + sim_var
        assumptions.append("Fixed operating expenses remain constant.")
        assumptions.append(
            "Variable costs scale proportionally with revenue."
            if req.scaleVariableCostsWithRevenue
            else "Variable costs held constant."
        )
    elif req.scenarioType == "collection_shock":
        delayed_cash = round(base.outstandingReceivables * shock_ratio, 2)
        sim_rev = max(0.0, base.monthlyRevenue - delayed_cash)
        sim_exp = baseline_expenses
        assumptions.append(f"{req.shockPercent}% of open receivables delayed beyond 30-day cycle.")
    else:
        sim_rev = base.monthlyRevenue
        sim_exp = round(
            baseline_expenses
            + base.variableOperatingExpenses * shock_ratio
            + base.fixedOperatingExpenses * (shock_ratio * 0.35),
            2,
        )
        assumptions.append(f"Variable operating expenses increased by {req.shockPercent}%.")

    sim_surplus = round(sim_rev - sim_exp, 2)
    sim_net_post_emi = sim_surplus - base.existingMonthlyObligations
    sim_affordable_emi = max(0.0, sim_net_post_emi * base.affordabilityRatio)
    sim_loan_raw = calculate_principal_from_emi(
        sim_affordable_emi, base.interestRateAnnualPct, base.repaymentTermMonths
    )
    sim_loan = float(round(sim_loan_raw / 5000) * 5000) if sim_loan_raw > 0 else 0.0

    return SimulationResponseSchema(
        simulationId=f"SIM-{uuid.uuid4().hex[:8].upper()}",
        scenarioType=req.scenarioType,
        shockPercent=req.shockPercent,
        simulated=True,
        createdAt=datetime.now(timezone.utc),
        baselineRevenue=base.monthlyRevenue,
        simulatedRevenue=sim_rev,
        baselineExpenses=baseline_expenses,
        simulatedExpenses=sim_exp,
        baselineSurplus=baseline_surplus,
        simulatedSurplus=sim_surplus,
        cashFlowImpact=round(sim_surplus - baseline_surplus, 2),
        baselineLoanCapacity=baseline_loan,
        simulatedLoanCapacity=sim_loan,
        loanCapacityDelta=round(sim_loan - baseline_loan, 2),
        assumptionsUsed=assumptions,
    )
