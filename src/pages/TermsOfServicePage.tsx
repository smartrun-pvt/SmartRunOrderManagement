import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';

export const TermsOfServicePage: React.FC = () => {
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
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/profile');
    }
  };

  return (
    <div className="min-h-screen bg-white text-[#111111] font-sans">
      {/* Fixed Grey Navbar with Android status bar safe-area padding */}
      <header
        id="terms-navbar"
        className="fixed top-0 inset-x-0 z-30 bg-slate-200 border-b border-slate-300 shadow-2xs pt-safe"
      >
        <div className="max-w-3xl mx-auto px-4 sm:px-8 h-[56px] sm:h-[60px] flex items-center gap-2.5">
          <button
            id="terms-back-btn"
            type="button"
            onClick={handleBack}
            aria-label="Back"
            className="w-9 h-9 -ml-2 flex items-center justify-center text-[#111111] active:opacity-60 transition cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-6 h-6 stroke-[2]" />
          </button>

          <h1 className="text-[17px] sm:text-lg font-semibold text-[#111111] tracking-tight leading-none truncate">
            Terms of Service
          </h1>
        </div>
      </header>

      {/* Main Content (Unboxed, responsive across phone, tablet, and desktop) */}
      <main className="pt-safe">
        <article className="max-w-3xl mx-auto px-5 sm:px-8 pt-[76px] sm:pt-[88px] pb-16 space-y-8 text-sm sm:text-[15px] text-slate-700 leading-relaxed">
          {/* Intro */}
          <header className="space-y-3 border-b border-slate-200 pb-6">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#111111] tracking-tight">
              Terms of Service
            </h2>
            <p className="text-slate-600">
              These Terms of Service govern your access to and use of SmartRun: Order Management,
              operated by{' '}
              <strong className="font-semibold text-[#111111]">
                SmartRun Material Pvt. Ltd.
              </strong>
              . By signing in or operating within the application, you agree to comply with these
              terms and all applicable laws and internal operational policies.
            </p>
          </header>

          {/* Section 1 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              1. Acceptance &amp; Authorized Access
            </h3>
            <p>
              SmartRun: Order Management is an internal operations application intended solely for authorized
              administrators, warehouse staff, packing operators, dispatch coordinators, and
              approved delivery personnel. Access is restricted to verified accounts provisioned
              and approved by SmartRun Material Pvt. Ltd. administration.
            </p>
          </section>

          {/* Section 2 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              2. Account Security &amp; Responsibilities
            </h3>
            <p>
              You are responsible for maintaining the confidentiality of your sign-in
              credentials, linked Google account, and any device used to access SmartRun: Order Management.
              Accounts may not be shared, transferred, or delegated to unauthorized individuals.
              Any suspected unauthorized access or security incident must be reported immediately
              to your administrator so active sessions can be revoked.
            </p>
          </section>

          {/* Section 3 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              3. Order Fulfillment, Packing &amp; Inventory Accuracy
            </h3>
            <p>
              Operators agree to process incoming orders promptly and accurately in accordance
              with verified product listings, quantities, SKU or barcode checklists, and pricing
              records. Marking an order as packed, ready, dispatched, or delivered confirms that
              the corresponding physical verification steps have been completed in good faith.
            </p>
          </section>

          {/* Section 4 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              4. Customer Data Confidentiality &amp; Privacy
            </h3>
            <p>
              In the course of order fulfillment and delivery, authorized users receive access to
              personal customer information, including names, phone numbers, email addresses,
              delivery addresses, and drop-off instructions. Such information must be used
              exclusively for fulfilling, dispatching, or supporting the associated order.
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
              <li>
                Do not copy, export, screenshot, store locally, or share customer contact
                details outside the SmartRun: Order Management application.
              </li>
              <li>
                Do not contact customers for any purpose unrelated to active order fulfillment
                or delivery confirmation.
              </li>
              <li>
                All handling of personal data is additionally governed by our Privacy Policy.
              </li>
            </ul>
          </section>

          {/* Section 5 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              5. Delivery Partners &amp; Proof of Delivery
            </h3>
            <p>
              Dispatch assignments, rider contact details, and delivery confirmation records
              must be kept accurate and updated in real time. Delivery partners must follow all
              applicable road safety laws, protect parcels against damage or loss, and record
              truthful delivery timestamps, recipient details, or proof of delivery when
              applicable.
            </p>
          </section>

          {/* Section 6 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              6. Cancellations, Refunds &amp; Record Retention
            </h3>
            <p>
              Order cancellations, returns, restocking checks, and payment reversals are
              governed by our Refund Policy. Certain completed order records, invoices, and
              transaction logs may be retained in restricted archives as required for tax,
              accounting, auditing, or statutory compliance even after an operator account is
              deactivated or deleted.
            </p>
          </section>

          {/* Section 7 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              7. Notifications, Camera &amp; Device Permissions
            </h3>
            <p>
              SmartRun: Order Management may request optional device permissions—such as push notifications, audio
              alerts, and camera access for SKU or barcode scanning—strictly to support live
              order alerts and warehouse verification workflows. You may manage or revoke these
              permissions at any time through your device or in-app settings.
            </p>
          </section>

          {/* Section 8 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              8. Prohibited Conduct &amp; Account Termination
            </h3>
            <p>
              Any misuse of the platform—including falsifying order statuses, tampering with
              pricing or inventory data, bypassing authentication controls, introducing
              malicious code, or breaching customer confidentiality—may result in immediate
              suspension or permanent revocation of access, as well as further legal action
              where appropriate. Users may request permanent deletion of their account at any
              time via the Account Delete page inside the application.
            </p>
          </section>

          {/* Section 9 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              9. Service Availability, Updates &amp; Liability
            </h3>
            <p>
              We work to keep SmartRun: Order Management reliable and available, but uninterrupted access cannot
              be guaranteed during scheduled maintenance, software updates, or network outages.
              SmartRun Material Pvt. Ltd. may modify, improve, or discontinue features as operational needs evolve.
              To the maximum extent permitted by applicable law, the platform is provided on an
              &ldquo;as is&rdquo; basis without warranties of any kind beyond those expressly
              required by law.
            </p>
          </section>

          {/* Section 10 */}
          <section className="space-y-2.5 border-t border-slate-200 pt-6">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              10. Changes to Terms &amp; Contact
            </h3>
            <p className="text-slate-600">
              We may revise these Terms of Service periodically to reflect operational, legal,
              or security updates. Continued use of the application after updated terms are
              published constitutes acceptance of those changes. For legal inquiries or terms
              clarification, please contact{' '}
              <strong className="font-semibold text-[#111111]">
                SmartRun Material Pvt. Ltd.
              </strong>{' '}
              at{' '}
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
              </a>
              .
            </p>
          </section>
        </article>
      </main>
    </div>
  );
};
