import React, { useEffect, useRef } from 'react';
import { PMI_LOGO_DATA_URL } from '@/assets/pmiLogo';
import type { SlipFields } from '@/utils/payslipMath';

interface PayslipSheetProps {
  fields: SlipFields;
  companyAddress?: string;
  footerText?: string;
  autoScale?: boolean;
}

export const PayslipSheet: React.FC<PayslipSheetProps> = ({
  fields,
  companyAddress = '6th floor, S 11, Solitaire Corporate Park, Chakala, Andheri (East), Mumbai 400093.',
  footerText = 'This is a system-generated payslip and does not require a signature.',
  autoScale = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!autoScale) return;
    const scale = () => {
      if (containerRef.current && sheetRef.current) {
        const w = containerRef.current.clientWidth;
        if (w > 0) {
          (sheetRef.current.style as unknown as { zoom: string }).zoom = String(w / 612);
        }
      }
    };
    scale();
    const ro = new ResizeObserver(scale);
    if (containerRef.current) ro.observe(containerRef.current);
    window.addEventListener('resize', scale);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', scale);
    };
  }, [autoScale, fields]);

  return (
    <div ref={containerRef} style={{ background: '#fff', overflow: 'hidden' }}>
      <article id="sheet" ref={sheetRef} aria-label="Salary slip preview">
        <div className="letterhead">
          <img src={PMI_LOGO_DATA_URL} alt="PMI Solutions" />
          <div>
            <span className="brand">
              <b>PMI</b> Solutions
            </span>
            <strong className="doc-heading">
              Salary <em>Slip</em> <span>- <i>{fields.period}</i></span>
            </strong>
          </div>
        </div>
        <p className="address">{companyAddress}</p>
        <p className="brand repeat-brand">
          <b>PMI</b> Solutions
        </p>
        <p className="slip-title">
          SALARY SLIP – <i>{fields.period}</i>
        </p>
        <table className="info-table">
          <colgroup>
            <col style={{ width: '29.06%' }} />
            <col style={{ width: '28.88%' }} />
            <col style={{ width: '18.27%' }} />
            <col />
          </colgroup>
          <tbody>
            <tr>
              <th>Employee Information</th>
              <th></th>
              <th>Payroll Information</th>
              <th></th>
            </tr>
            <tr>
              <td>Employee Name</td>
              <td>{fields.employee}</td>
              <td>Employee ID</td>
              <td>{fields.employeeId}</td>
            </tr>
            <tr>
              <td>Monthly CTC/ Base Salary</td>
              <td>{fields.salary}</td>
              <td>Pay Date</td>
              <td>{fields.payDate}</td>
            </tr>
            <tr>
              <td>Date of Joining</td>
              <td>{fields.joining}</td>
              <td>Pay Period</td>
              <td>{fields.period}</td>
            </tr>
            <tr>
              <td>Paid Days</td>
              <td>{fields.paidDays}</td>
              <td>Loss of Paydays</td>
              <td>{fields.unpaidDays}</td>
            </tr>
          </tbody>
        </table>
        <h3>
          Earnings &amp; <em>Deductions</em>
        </h3>
        <table className="pay-table">
          <colgroup>
            <col style={{ width: '30.7%' }} />
            <col style={{ width: '19%' }} />
            <col style={{ width: '19%' }} />
            <col />
          </colgroup>
          <tbody>
            <tr>
              <th>Earnings</th>
              <th>Amount (₹)</th>
              <th>Deductions</th>
              <th>Amount (₹)</th>
            </tr>
            <tr>
              <td>Basic Salary (for <i>{fields.paidDays}</i> Days)</td>
              <td>{fields.basic}</td>
              <td>CRGC Deduction</td>
              <td>{fields.crgc}</td>
            </tr>
            <tr>
              <td>HRA</td>
              <td>{fields.hra}</td>
              <td>TDS</td>
              <td>{fields.tds}</td>
            </tr>
            <tr>
              <td>Incentive</td>
              <td>{fields.incentive}</td>
              <td>Leave Penalty</td>
              <td>{fields.leave}</td>
            </tr>
            <tr>
              <td>Special Allowance</td>
              <td>{fields.special}</td>
              <td>Auditor Penalty</td>
              <td>{fields.auditor}</td>
            </tr>
            {fields.attendanceBonus && (
              <tr>
                <td>Attendence Bonus</td>
                <td>{fields.attendanceBonus}</td>
                <td></td>
                <td></td>
              </tr>
            )}
            {fields.spotIncentive && (
              <tr>
                <td>Spot Incentive</td>
                <td>{fields.spotIncentive}</td>
                <td></td>
                <td></td>
              </tr>
            )}
            {fields.performancePay && (
              <tr>
                <td>Performance Pay</td>
                <td>{fields.performancePay}</td>
                <td></td>
                <td></td>
              </tr>
            )}
            {fields.salaryDisputeDisbursement && (
              <tr>
                <td>Salary Dispute Disbursement</td>
                <td>{fields.salaryDisputeDisbursement}</td>
                <td></td>
                <td></td>
              </tr>
            )}
            {(fields.ppQualityDeduction || fields.anyAdvance) && (
              <tr>
                <td></td>
                <td></td>
                <td>
                  {fields.ppQualityDeduction ? 'Pp/Quality Deduction' : 'Any Advance'}
                </td>
                <td>{fields.ppQualityDeduction || fields.anyAdvance}</td>
              </tr>
            )}
            {fields.ppQualityDeduction && fields.anyAdvance && (
              <tr>
                <td></td>
                <td></td>
                <td>Any Advance</td>
                <td>{fields.anyAdvance}</td>
              </tr>
            )}
            <tr>
              <td>Gross Earnings</td>
              <td>{fields.gross}</td>
              <td>Total Deductions</td>
              <td>{fields.deductions}</td>
            </tr>
          </tbody>
        </table>
        <h3>
          Salary <em>Summary</em>
        </h3>
        <p className="summary">
          <span>Gross Salary: <i>{fields.gross}</i></span>
          <span>Total Deductions: <i>{fields.deductions}</i></span>
          <span>Net Payable: <i>{fields.net}</i></span>
        </p>
        <p className="words">
          Amount in Words: <i>{fields.words}</i>
        </p>
        <p className="doc-footer">{footerText}</p>
      </article>
    </div>
  );
};

