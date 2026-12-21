import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';

export const RefundPolicyPage: React.FC = () => {
  const navigate = useNavigate();

  // Match mobile browser / Android status bar tint to grey navbar
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const meta = document.querySelector('meta[name="theme-color"]');
    const previousColor = meta?.getAttribute('content') || '#0f172a';
    if (meta) {
      meta.setAttribute('content', '#e2e8f0');
    }
    return () => {
      if (meta) {
        meta.setAttribute('content', previousColor);
      }
    };
  }, []);

  const handleBack = () => {
    if (window.history.state && window.history.state.idx > 0) {
      navigate(-1);
    } else {
      navigate('/profile');
    }
  };

  return (
    <div className="min-h-screen bg-white text-[#111111] font-sans">
      {/* Fixed Grey Navbar with Android status bar safe-area padding */}
      <header
        id="refund-policy-navbar"
        className="fixed top-0 inset-x-0 z-30 bg-slate-200 border-b border-slate-300 shadow-2xs pt-safe"
      >
        <div className="max-w-3xl mx-auto px-4 sm:px-8 h-[56px] sm:h-[60px] flex items-center gap-2.5">
          <button
            id="refund-policy-back-btn"
            type="button"
            onClick={handleBack}
            aria-label="Back"
            className="w-9 h-9 -ml-2 flex items-center justify-center text-[#111111] active:opacity-60 transition cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-6 h-6 stroke-[2]" />
          </button>

          <h1 className="text-[17px] sm:text-lg font-semibold text-[#111111] tracking-tight leading-none truncate">
            Refund Policy
          </h1>
        </div>
      </header>

      {/* Main Content (Unboxed, responsive across phone, tablet, and desktop) */}
      <main className="pt-safe">
        <article className="max-w-3xl mx-auto px-5 sm:px-8 pt-[76px] sm:pt-[88px] pb-16 space-y-8 text-sm sm:text-[15px] text-slate-700 leading-relaxed">
          {/* Intro */}
          <header className="space-y-3 border-b border-slate-200 pb-6">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#111111] tracking-tight">
              Refund Policy
            </h2>
            <p className="text-slate-600">
              This policy outlines the conditions, procedures, and timelines governing order
              cancellations, product returns, inventory restocking, and payment refunds managed
              through SmartRun: Order Management, operated by{' '}
              <strong className="font-semibold text-[#111111]">
                SmartRun Material Pvt. Ltd.
              </strong>
              .
            </p>
          </header>

          {/* Section 1 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              1. Order Cancellation Eligibility
            </h3>
            <p>
              Orders may be cancelled prior to warehouse picking completion or rider dispatch
              without any cancellation fee. Once an order has been marked as dispatched or out for
              delivery, cancellation is subject to route recall confirmation by the fulfillment
              team. If a shipment cannot be intercepted prior to delivery, the order must follow
              the standard return inspection process upon refusal or return.
            </p>
          </section>

          {/* Section 2 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              2. Return Acceptance &amp; Quality Inspection
            </h3>
            <p>
              All returned items must pass physical inspection and barcode or SKU verification at
              the warehouse before a refund or inventory restock is approved. Products that are
              unused, unopened, and returned in original factory packaging with intact labels are
              eligible for full restocking, typically within 24 hours of check-in.
            </p>
            <p>
              Items exhibiting physical damage, missing components, tampering, or improper
              handling unrelated to transit may be rejected or eligible only for partial credit
              following supervisor review.
            </p>
          </section>

          {/* Section 3 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              3. Refund Processing &amp; Settlement Timelines
            </h3>
            <p>
              Once a cancellation or return check-in is verified, refunds are initiated solely to
              the original payment method or registered business ledger account. Standard
              settlement takes <strong>3 to 5 business days</strong>, though final posting times
              may vary depending on your bank, card issuer, or payment gateway.
            </p>
            <p>
              For cash-on-delivery orders that have already been collected, approved refunds are
              reconciled through verified bank transfer or account credit after confirmation.
            </p>
          </section>

          {/* Section 4 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              4. Damaged, Missing, or Incorrect Shipments
            </h3>
            <p>
              If an order arrives damaged, incomplete, or containing incorrect items, it must be
              reported promptly with order reference details and supporting inspection records.
              Verified fulfillment errors qualify for priority replacement or a full refund,
              including any applicable delivery fees originally charged.
            </p>
          </section>

          {/* Section 5 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              5. Exceptions &amp; Non-Refundable Charges
            </h3>
            <p>
              Special-order, custom-cut, or clearance items explicitly marked as final sale are
              not eligible for return or refund unless delivered damaged or defective. Service or
              recall charges incurred after dispatch confirmation may be deducted where permitted
              by applicable law.
            </p>
          </section>

          {/* Section 6 */}
          <section className="space-y-2.5 border-t border-slate-200 pt-6">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              6. Questions &amp; Escalations
            </h3>
            <p className="text-slate-600">
              For refund status inquiries, reconciliation discrepancies, or escalation of a
              rejected return, please contact{' '}
              <strong className="font-semibold text-[#111111]">
                SmartRun Material Pvt. Ltd.
              </strong>{' '}
              support with your order ID at{' '}
              <a
                href="mailto:support@smartrun.in"
                className="font-medium text-[#111111] underline underline-offset-2 hover:opacity-75 transition"
              >
                support@smartrun.in
              </a>{' '}
              or call{' '}
              <a
                href="tel:+918777400280"
                className="font-medium text-[#111111] underline underline-offset-2 hover:opacity-75 transition"
              >
                +91 87774 00280
              </a>{' '}
              so our team can review the audit trail and assist promptly.
            </p>
          </section>
        </article>
      </main>
    </div>
  );
};
